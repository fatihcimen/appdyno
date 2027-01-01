import {
  must,
  CdpSession,
  devToolsTargets,
  onEndpoint,
  type DartVmReach,
  type WebInspector,
  type WebPage,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { type Adb } from './adb.js';
import { androidDartVm } from './dart-vm.js';

const SOCKET = /@(webview_devtools_remote_(\d+))\s*$/gm;

/**
 * From here a process is cached, by its `oom_score_adj`: Android may have frozen it, and a frozen one takes the connection
 * and never answers, as Google's own apps with a web view's socket do on most devices. One that runs answers in moments.
 */
const CACHED_ADJ = 900;
const CACHED_MS = 1_000;

/** Web views of debuggable apps, by the abstract socket each opens, through a port `adb` forwards. */
export class AndroidWeb implements WebInspector {
  readonly dartVm: DartVmReach;

  constructor(
    private readonly adb: Adb,
    private readonly serial: string,
  ) {
    this.dartVm = androidDartVm(adb, serial);
  }

  /** `f` with a local port to the socket; each call has its own, so nothing stays behind. */
  private async through<T>(socket: string, f: (base: string) => Promise<T>): Promise<T> {
    const port = (
      await this.adb.run(['-s', this.serial, 'forward', 'tcp:0', `localabstract:${socket}`], 15_000)
    ).trim();
    try {
      return await f(`http://127.0.0.1:${port}`);
    } finally {
      await this.adb
        .run(['-s', this.serial, 'forward', '--remove', `tcp:${port}`], 15_000)
        .catch(() => undefined);
    }
  }

  async pages(app: string | undefined): Promise<WebPage[]> {
    const unix = await this.adb.exec(this.serial, 'cat /proc/net/unix');
    // a socket is listed once listening and once more for each connection made to it: each is asked once
    const sockets = new Map(
      [...unix.matchAll(SOCKET)].map((m) => [must(m[1], 'a socket'), must(m[2], 'a pid')]),
    );
    const found = [...sockets].map(async ([socket, pid]): Promise<WebPage[]> => {
      const of = await this.adb.exec(
        this.serial,
        `cat /proc/${pid}/cmdline; echo; cat /proc/${pid}/oom_score_adj`,
      );
      const pkg = must(of.split('\0')[0], 'a name').trim();
      if (app && pkg !== app) return [];
      const cached = Number(of.trim().split('\n').at(-1)) >= CACHED_ADJ;
      const ask = (base: string) => devToolsTargets(base, cached ? CACHED_MS : undefined);
      const targets = await this.through(socket, ask).catch(() => []);
      return targets
        .filter((t) => t.type === 'page')
        .map((t) => ({
          id: `${socket}/${t.id}`,
          title: t.title ?? '',
          url: t.url ?? '',
          app: pkg,
          ...(t.description?.includes('"visible":true') && { visible: true }),
        }));
    });
    return (await Promise.all(found)).flat();
  }

  async evaluate(page: WebPage, script: string): Promise<unknown> {
    const at = page.id.indexOf('/');
    return this.through(page.id.slice(0, at), async (base) => {
      const target = (await devToolsTargets(base)).find((t) => t.id === page.id.slice(at + 1));
      if (!target?.webSocketDebuggerUrl)
        throw new DeviceError('NOT_FOUND', `the page ${page.title || page.id} has gone`);
      if (!onEndpoint(base, target.webSocketDebuggerUrl))
        throw new DeviceError(
          'POLICY_DENIED',
          `the app's DevTools named ${target.webSocketDebuggerUrl} for ${page.title || page.id}, off the port forwarded to it: it was not opened`,
        );
      // on the forward the list was read from: a name the app gives, `localhost` or `[::1]`, may reach another process
      // that holds the same port on this Mac's other loopback, where the forward is asked on 127.0.0.1
      const socket = new URL(target.webSocketDebuggerUrl);
      socket.host = new URL(base).host;
      const session = await CdpSession.open(socket.href);
      try {
        return await session.evaluate(script);
      } finally {
        session.close();
      }
    });
  }
}
