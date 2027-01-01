import { createServer, type ServerResponse } from 'node:http';
import { createServer as tcpServer, type AddressInfo } from 'node:net';
import { expect, it, vi } from 'vitest';
import { must } from '@appdyno/core';
import type { Adb } from '../src/adb.js';
import { AndroidWeb } from '../src/web.js';

const listening = async (s: ReturnType<typeof createServer>) => {
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  return (s.address() as AddressInfo).port;
};

it("opens no page socket the app's DevTools names off the port forwarded to it", async () => {
  // what the app's socket names is the app's to say: here a socket on this Mac's other port, as one on any host
  const upgrades: string[] = [];
  const elsewhere = createServer();
  elsewhere.on('upgrade', (req, socket) => {
    upgrades.push(String(req.url));
    socket.destroy();
  });
  const other = await listening(elsewhere);
  const devtools = createServer((_req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(
      JSON.stringify([
        {
          id: 'p1',
          type: 'page',
          webSocketDebuggerUrl: `ws://127.0.0.1:${other}/devtools/page/p1`,
        },
      ]),
    );
  });
  const forwarded = await listening(devtools);
  const adb = {
    run: (args: string[]) => Promise.resolve(args.includes('--remove') ? '' : String(forwarded)),
  } as unknown as Adb;
  try {
    const page = { id: 'webview_devtools_remote_1/p1', title: 'a', url: '', app: 'dev.app' };
    await expect(new AndroidWeb(adb, 'emulator-5554').evaluate(page, '1')).rejects.toMatchObject({
      code: 'POLICY_DENIED',
    });
    expect(upgrades).toEqual([]);
  } finally {
    elsewhere.close();
    devtools.close();
  }
});

it('opens a page socket on the forward its list came from, where the name the app gives leads elsewhere on this Mac', async (ctx) => {
  // the app's DevTools names its socket on `localhost`, which a Mac tries first on ::1, where another process holds the
  // same port alone
  let forwarded = 0;
  const upgrades: string[] = [];
  const devtools = createServer((_req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(
      JSON.stringify([
        {
          id: 'p1',
          type: 'page',
          webSocketDebuggerUrl: `ws://localhost:${forwarded}/devtools/page/p1`,
        },
      ]),
    );
  });
  // the socket ends at its upgrade: where it was asked is what counts
  devtools.on('upgrade', (req, socket) => {
    upgrades.push(String(req.url));
    socket.destroy();
  });
  forwarded = await listening(devtools);
  const reached: string[] = [];
  const other = tcpServer((s) => {
    reached.push('a socket');
    s.destroy();
  });
  try {
    const bound = await new Promise<boolean>((r) => {
      other.once('error', () => r(false));
      other.listen(forwarded, '::1', () => r(true));
    });
    if (!bound) return ctx.skip();
    const adb = {
      run: (args: string[]) => Promise.resolve(args.includes('--remove') ? '' : String(forwarded)),
    } as unknown as Adb;
    const page = { id: 'webview_devtools_remote_1/p1', title: 'a', url: '', app: 'dev.app' };
    await expect(new AndroidWeb(adb, 'emulator-5554').evaluate(page, '1')).rejects.toMatchObject({
      code: 'AGENT_UNAVAILABLE',
    });
    expect({ upgrades, reached }).toEqual({ upgrades: ['/devtools/page/p1'], reached: [] });
  } finally {
    other.close();
    devtools.close();
  }
});

/** `/proc/net/unix` with a web view's socket listening, and open once for each connection still made to it. */
const UNIX = `Num       RefCount Protocol Flags    Type St Inode Path
0000000000000000: 00000002 00000000 00010000 0001 01 381245 @webview_devtools_remote_4376
0000000000000000: 00000003 00000000 00000000 0001 03 383310 @webview_devtools_remote_4376
0000000000000000: 00000003 00000000 00000000 0001 03 383311
0000000000000000: 00000003 00000000 00000000 0001 03 383402 @webview_devtools_remote_4376
0000000000000000: 00000002 00000000 00010000 0001 01 12907 /dev/socket/zygote
`;

/** A device with that socket, whose forwards reach `devtools`; what it was told is kept. */
const webViewOf = async (devtools: ReturnType<typeof createServer>) => {
  const forwarded = await listening(devtools);
  const asked: string[] = [];
  const adb = {
    exec: (_: string, c: string) => {
      asked.push(c);
      return Promise.resolve(c === 'cat /proc/net/unix' ? UNIX : 'org.wikipedia.alpha\0');
    },
    run: (args: string[]) => {
      asked.push(args.join(' '));
      return Promise.resolve(args.includes('--remove') ? '' : String(forwarded));
    },
  } as unknown as Adb;
  return { asked, web: new AndroidWeb(adb, 'emulator-5560') };
};

const ISTANBUL = (_req: unknown, res: ServerResponse) => {
  res.setHeader('content-type', 'application/json');
  res.end(
    JSON.stringify([
      {
        id: 'DC9C',
        type: 'page',
        title: 'Istanbul',
        url: 'https://en.wikipedia.org/wiki/Istanbul',
      },
    ]),
  );
};

it('lists a page once, however many connections its socket holds', async () => {
  const devtools = createServer(ISTANBUL);
  const { asked, web } = await webViewOf(devtools);
  try {
    expect(await web.pages(undefined)).toEqual([
      {
        id: 'webview_devtools_remote_4376/DC9C',
        title: 'Istanbul',
        url: 'https://en.wikipedia.org/wiki/Istanbul',
        app: 'org.wikipedia.alpha',
      },
    ]);
    expect(asked.filter((c) => c.startsWith('cat /proc/4376/'))).toHaveLength(1);
    expect(asked.filter((c) => c.includes('forward tcp:0'))).toHaveLength(1);
  } finally {
    devtools.close();
  }
});

it('keeps no connection open to a socket once its forward is gone', async () => {
  // one kept for a next request outlived the forward, and the app listed its socket once more for it
  let open = 0;
  const devtools = createServer(ISTANBUL);
  devtools.on('connection', (c) => {
    open++;
    c.on('close', () => open--);
  });
  const { web } = await webViewOf(devtools);
  try {
    await web.pages(undefined);
    await vi.waitFor(() => expect(open).toBe(0));
  } finally {
    devtools.close();
  }
});

/** DevTools that list one page, or that take a connection and never answer, as a frozen process does. */
const devtoolsOf = async (title: string | undefined) => {
  const open: ServerResponse[] = [];
  const server = createServer((_req, res) => {
    if (title === undefined) return void open.push(res);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify([{ id: 'p1', type: 'page', title, url: 'https://a.test/' }]));
  });
  const port = await listening(server);
  const end = () => {
    for (const res of open) res.destroy();
    server.close();
  };
  return { port, end };
};

it('waits a moment for the processes behind, which Android may have frozen, and lists the pages of the rest', async () => {
  // Google's own apps keep a web view's socket open behind: each held the list for 5 s, one after the other
  const frozen = await devtoolsOf(undefined);
  const front = await devtoolsOf('front');
  const behind = await devtoolsOf('behind');
  const processes: Record<string, { name: string; adj: number; port: number }> = {
    '11': { name: 'com.a.search', adj: 950, port: frozen.port },
    '12': { name: 'com.a.services', adj: 940, port: frozen.port },
    '13': { name: 'dev.app', adj: 0, port: front.port },
    '14': { name: 'dev.behind', adj: 900, port: behind.port },
  };
  const adb = {
    exec: (_: string, command: string) => {
      if (command.includes('/proc/net/unix'))
        return Promise.resolve(
          Object.keys(processes)
            .map((pid) => `0: 2 0 10000 1 1 9 @webview_devtools_remote_${pid}\n`)
            .join(''),
        );
      const of = must(processes[must(/\/proc\/(\d+)\//.exec(command)?.[1], 'a pid')], 'a process');
      return Promise.resolve(`${of.name}\0\0\n${of.adj}\n`);
    },
    run: (args: string[]) => {
      const pid = /webview_devtools_remote_(\d+)/.exec(args.join(' '))?.[1];
      return Promise.resolve(pid ? String(processes[pid]?.port) : '');
    },
  } as unknown as Adb;
  try {
    const began = Date.now();
    const pages = await new AndroidWeb(adb, 'emulator-5554').pages(undefined);
    expect(pages.map((p) => `${String(p.app)} ${p.title}`)).toEqual([
      'dev.app front',
      'dev.behind behind',
    ]);
    expect(Date.now() - began).toBeLessThan(2_500);
  } finally {
    for (const d of [frozen, front, behind]) d.end();
  }
});
