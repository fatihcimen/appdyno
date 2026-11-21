import { randomUUID } from 'node:crypto';
import { connect, type Socket } from 'node:net';
import { reportProgress, type DartVmReach, type WebInspector, type WebPage } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { simDartVm } from './sim-dart-vm.js';
import { assertBundle, assertUdid, type Simctl } from './simctl.js';

export * from './bplist.js';
import { type Plist, plistText, readBplist, writeBplist } from './bplist.js';

/**
 * A simulator's inspector serves a new connection some 10 s after the last one closed; one opened at once after a close
 * it closes, where the one after it is served.
 */
const LIST_MS = 15_000;
/** How often a wait for the app list says it still waits. */
const PROGRESS_MS = 3_000;
const ANSWER_MS = 15_000;
/** An app that holds no page says nothing at all to a request for its listing. */
const LISTING_MS = 1_500;
/** How long the connection outlives its last call, for the next call to find it open. */
const IDLE_MS = 60_000;
/** `WIRIsApplicationActiveKey`: 2 is in front. */
const IN_FRONT = 2;

const NOT_LISTED_HINT =
  "ask again: the simulator's inspector takes a new connection some 10 s after the last one closed, and now and then not at all";

type Rpc = { __selector: string; __argument: Record<string, unknown> };
type App = Record<string, Plist>;

const isList = (m: Rpc) => m.__selector === '_rpc_reportConnectedApplicationList:';

/** One conversation with a simulator's `webinspectord`: messages each way, and a wait for one. */
class Conversation {
  private readonly id = randomUUID().toUpperCase();
  private rest = Buffer.alloc(0);
  private readonly seen: Rpc[] = [];
  private wake: (() => void) | undefined;
  closed = false;

  private constructor(private readonly socket: Socket) {
    socket.on('data', (d) => this.onData(d));
    socket.on('close', () => {
      this.closed = true;
      this.wake?.();
    });
    socket.on('error', () => undefined);
  }

  static async open(path: string) {
    const socket = connect(path);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('error', (e) =>
        reject(new DeviceError('AGENT_UNAVAILABLE', `the Safari inspector: ${e.message}`)),
      );
    });
    // kept between calls: a wait for an answer holds the process, an open connection does not
    socket.unref();
    const c = new Conversation(socket);
    c.send('_rpc_reportIdentifier:', {});
    return c;
  }

  private onData(d: Buffer) {
    this.rest = Buffer.concat([this.rest, d]);
    try {
      while (this.rest.length >= 4) {
        const n = this.rest.readUInt32BE(0);
        if (this.rest.length < 4 + n) break;
        this.seen.push(readBplist(this.rest.subarray(4, 4 + n)) as Rpc);
        this.rest = this.rest.subarray(4 + n);
      }
    } catch {
      // nothing is left to catch it past a socket's listener: the wait ends as on a socket that said no more
      this.socket.destroy();
    }
    this.wake?.();
  }

  send(selector: string, argument: Record<string, Plist>) {
    // what came before a request is not its answer, and a connection kept open would hold it for ever
    this.seen.length = 0;
    const body = writeBplist({
      __selector: selector,
      __argument: { WIRConnectionIdentifierKey: this.id, ...argument },
    });
    const head = Buffer.alloc(4);
    head.writeUInt32BE(body.length);
    this.socket.write(Buffer.concat([head, body]));
  }

  /** The first message since the last request that `met` takes, or undefined after `ms`. */
  async until(met: (m: Rpc) => boolean, ms: number): Promise<Rpc | undefined> {
    const end = Date.now() + ms;
    for (;;) {
      const at = this.seen.findIndex(met);
      if (at >= 0) return this.seen.splice(at, 1)[0];
      const left = end - Date.now();
      if (left <= 0 || this.closed) return undefined;
      await new Promise<void>((r) => {
        const t = setTimeout(r, left);
        this.wake = () => {
          clearTimeout(t);
          r();
        };
      });
    }
  }

  close() {
    this.socket.destroy();
  }
}

const bundleOf = (a: App) => a.WIRApplicationBundleIdentifierKey as string | undefined;

/** How the inspector names an app built with no signature, which gives it no bundle id: by its executable. */
const UNSIGNED = 'process-';
const appKeyOf = (a: App) => a.WIRApplicationIdentifierKey as string;

/**
 * Web views on a simulator, through the socket Safari's Web Inspector uses (`RWI_LISTEN_SOCKET`). From
 * iOS 16.4 a web view is listed only if its app set `isInspectable`.
 */
export class SimulatorWeb implements WebInspector {
  /** Kept between calls: a page's listing and its script would otherwise be two connections, 10 s apart. */
  private held: Conversation | undefined;
  /** The newest one opened: a close ends it too, as the waits of one not served yet hold the process until it is. */
  private opening: Conversation | undefined;
  private closes = 0;
  /** One call at a time on it, as each waits for the answer to what it sent. */
  private turn: Promise<unknown> = Promise.resolve();
  private idle: NodeJS.Timeout | undefined;

  readonly dartVm: DartVmReach;

  constructor(
    private readonly simctl: Simctl,
    private readonly udid: string,
  ) {
    this.dartVm = simDartVm(simctl, udid);
  }

  /** A connection the inspector has listed its apps on: one it leaves unserved is closed for another. */
  private async connect(): Promise<Conversation> {
    const closes = this.closes;
    // read again for each: a boot gives the socket a new path
    const path = (
      await this.simctl.exec(['getenv', assertUdid(this.udid), 'RWI_LISTEN_SOCKET'])
    ).trim();
    const started = Date.now();
    // a close on the way ends the attempt: no one waits for its answer
    for (let tries = 0; tries < 2 && this.closes === closes; tries++) {
      const c = (this.opening = await Conversation.open(path));
      for (let waited = PROGRESS_MS; this.closes === closes; waited += PROGRESS_MS) {
        if (await c.until(isList, PROGRESS_MS)) return c;
        if (c.closed || waited >= LIST_MS) break;
        reportProgress(
          `the Safari inspector has said nothing for ${Math.round((Date.now() - started) / 1000)} s: a simulator's takes a new connection some 10 s after the last one closed`,
        );
      }
      c.close();
    }
    throw new DeviceError('TIMEOUT', 'the Safari inspector said nothing', NOT_LISTED_HINT);
  }

  /** `f` on the kept connection, opened if there is none; a call that failed closes it, for the next to open another. */
  private talking<T>(f: (c: Conversation) => Promise<T>): Promise<T> {
    const call = this.turn.then(async () => {
      clearTimeout(this.idle);
      try {
        if (this.held?.closed) this.held = undefined;
        return await f((this.held ??= await this.connect()));
      } catch (e) {
        this.close();
        throw e;
      } finally {
        if (this.held) this.idle = setTimeout(() => this.close(), IDLE_MS).unref();
      }
    });
    this.turn = call.catch(() => undefined);
    return call;
  }

  /** Closes the kept connection, and one still being opened: the next call opens another. */
  close() {
    clearTimeout(this.idle);
    this.closes++;
    this.opening?.close();
    this.held?.close();
    this.held = undefined;
  }

  pages(app: string | undefined): Promise<WebPage[]> {
    return this.talking(async (c) => {
      // asked each time: an app may have come or gone since the connection opened
      c.send('_rpc_getConnectedApplications:', {});
      const list = await c.until(isList, ANSWER_MS);
      if (!list)
        throw new DeviceError('TIMEOUT', 'the Safari inspector said nothing', NOT_LISTED_HINT);
      const apps = Object.values(
        list.__argument.WIRApplicationDictionaryKey as Record<string, App>,
      );
      const mine = await this.ofApp(apps, app);
      const host = (a: App) => a.WIRHostApplicationIdentifierKey as string | undefined;
      // a page in another process may hang off the app as its proxy
      const asked = [
        ...mine,
        ...apps.filter((a) => !mine.includes(a) && mine.some((m) => appKeyOf(m) === host(a))),
      ];
      const pages: WebPage[] = [];
      for (const a of asked) {
        c.send('_rpc_forwardGetListing:', { WIRApplicationIdentifierKey: appKeyOf(a) });
        const m = await c.until(
          (x) =>
            x.__selector === '_rpc_applicationSentListing:' &&
            x.__argument.WIRApplicationIdentifierKey === appKeyOf(a),
          LISTING_MS,
        );
        const listing = (m?.__argument.WIRListingKey ?? {}) as Record<
          string,
          Record<string, unknown>
        >;
        const owner = app && mine.includes(a) ? app : bundleOf(a);
        for (const p of Object.values(listing))
          if (p.WIRTypeKey === 'WIRTypeWebPage' || p.WIRTypeKey === 'WIRTypeWeb')
            pages.push({
              id: `${appKeyOf(a)}/${String(p.WIRPageIdentifierKey)}`,
              title: plistText(p.WIRTitleKey),
              url: plistText(p.WIRURLKey),
              ...(owner && { app: owner }),
              ...(a.WIRIsApplicationActiveKey === IN_FRONT && { visible: true }),
            });
      }
      // an app's every tab is listed as in front, as Safari's are: a page's own document says whether it shows
      const front = pages.filter((p) => p.visible);
      for (const p of front.length > 1 ? front : []) {
        const seen = await this.run(c, p, 'document.visibilityState', LISTING_MS).catch(
          () => undefined,
        );
        if (seen?.result?.result?.value !== 'visible') delete p.visible;
      }
      return pages;
    });
  }

  /**
   * The listed apps that are `app`, all with none named: by its bundle id, else one built with no signature, as a build
   * with CODE_SIGNING_ALLOWED=NO is, by the executable its installed bundle names (`process-Fixture`).
   */
  private async ofApp(apps: App[], app: string | undefined) {
    if (!app) return apps;
    const named = apps.filter((a) => bundleOf(a) === app);
    if (named.length || !apps.some((a) => bundleOf(a)?.startsWith(UNSIGNED))) return named;
    // asked once: a stock simulator lists a service of its own so, and every look for a page would ask again
    if (!this.executables.has(app)) {
      // an id that is none is no app, with no page, as it was before
      const info = await Promise.resolve()
        .then(() => this.simctl.exec(['appinfo', assertUdid(this.udid), assertBundle(app)]))
        .catch(() => '');
      const exe = /\bCFBundleExecutable = "?([^";\n]+)"?;/.exec(info)?.[1];
      if (exe) this.executables.set(app, exe);
    }
    const exe = this.executables.get(app);
    return exe ? apps.filter((a) => bundleOf(a) === `${UNSIGNED}${exe}`) : [];
  }

  /** Each app's executable, as its installed bundle names it. */
  private readonly executables = new Map<string, string>();

  /** `script` on `page` over `c`, each answer waited for `ms`: the page's own answers, a refusal or a throw, leave it open. */
  private async run(c: Conversation, page: WebPage, script: string, ms = ANSWER_MS) {
    const at = page.id.lastIndexOf('/');
    const sender = randomUUID().toUpperCase();
    const toPage = {
      WIRApplicationIdentifierKey: page.id.slice(0, at),
      WIRPageIdentifierKey: Number(page.id.slice(at + 1)),
      WIRSenderKey: sender,
    };
    c.send('_rpc_forwardSocketSetup:', {
      ...toPage,
      WIRMessageDataTypeChunkSupportedKey: 0,
      WIRAutomaticallyPause: false,
    });
    const fromPage = async (
      met: (j: { method?: string; params?: Record<string, never> }) => boolean,
    ) => {
      const m = await c.until((x) => {
        // an earlier call's page may still be talking on the same connection
        if (x.__selector !== '_rpc_applicationSentData:') return false;
        if (x.__argument.WIRDestinationKey !== sender) return false;
        return met(JSON.parse(String(x.__argument.WIRMessageDataKey)) as never);
      }, ms);
      if (!m)
        throw new DeviceError(
          'TIMEOUT',
          `the page ${page.title || page.id} did not answer`,
          'a dialog or a long script may hold the page, or it is gone: list the pages and ask again',
        );
      return JSON.parse(String(m.__argument.WIRMessageDataKey)) as {
        params: { targetInfo: { targetId: string }; message: string };
      };
    };
    const created = await fromPage((j) => j.method === 'Target.targetCreated');
    const targetId = created.params.targetInfo.targetId;
    c.send('_rpc_forwardSocketData:', {
      ...toPage,
      WIRSocketDataKey: Buffer.from(
        JSON.stringify({
          id: 1,
          method: 'Target.sendMessageToTarget',
          params: {
            targetId,
            message: JSON.stringify({
              id: 2,
              method: 'Runtime.evaluate',
              params: { expression: script, returnByValue: true },
            }),
          },
        }),
      ),
    });
    const answer = await fromPage(
      (j) =>
        j.method === 'Target.dispatchMessageFromTarget' &&
        (JSON.parse((j.params as unknown as { message: string }).message) as { id?: number }).id ===
          2,
    );
    // the connection outlives the call, and the page's end of it would too; after a failure it goes with the connection
    c.send('_rpc_forwardDidClose:', toPage);
    return JSON.parse(answer.params.message) as {
      result?: { result?: { value?: unknown; description?: string }; wasThrown?: boolean };
      error?: { message?: string };
    };
  }

  async evaluate(page: WebPage, script: string): Promise<unknown> {
    const r = await this.talking((c) => this.run(c, page, script));
    if (r.error) throw new DeviceError('INTERNAL', `the page refused: ${String(r.error.message)}`);
    if (r.result?.wasThrown)
      throw new DeviceError(
        'INVALID_ARGUMENT',
        `the script threw: ${r.result.result?.description ?? 'an error'}`,
      );
    return r.result?.result?.value;
  }
}
