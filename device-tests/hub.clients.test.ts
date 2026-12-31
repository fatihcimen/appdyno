import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, assert, beforeAll, describe, expect, it } from 'vitest';
import { hubServices } from '../packages/appdyno/src/hub-services.js';
import { CLIENTS, BROWSER_CLIENTS, type Client } from '../packages/cli/src/index.js';
import {
  noteClientCall,
  viewerBinary,
  ViewerProcess,
  type ViewerMessage,
} from '../packages/core/src/index.js';
import { DEFAULT_POLICY, ServerContext } from '../packages/ops/src/index.js';
import { runHub } from '../packages/hub/src/index.js';
import { untilWithin } from './until.js';

/**
 * AI Clients and Help in the hub's real window, kept off every screen, every control pressed by a real click, but what a
 * row keeps under its ⋯, which is chosen of its menu. Its home is a
 * folder of its own, so no client's real file is near it, and it may drive no device. APPDYNO_HUB_PLACES=1 runs it,
 * APPDYNO_HUB_LOOK and APPDYNO_HUB_LANGUAGE pick how, APPDYNO_HUB_KEY=1 draws it as the window in use, and APPDYNO_SHOTS
 * names a folder for pictures.
 */
const main = join(import.meta.dirname, '../packages/appdyno/dist/main.js');
const shots = process.env.APPDYNO_SHOTS;
const look = process.env.APPDYNO_HUB_LOOK ?? 'dark';
const language = process.env.APPDYNO_HUB_LANGUAGE ?? 'en';
const tag = `${look}-${language}${process.env.APPDYNO_HUB_KEY ? '-key' : ''}`;

const named = (name: string) => CLIENTS.find((c) => c.name === name);
/** The client of the table that `is` picks, which the table holds. */
const clientWhere = (is: (c: Client) => unknown) => {
  const client = CLIENTS.find(is);
  assert(client, 'a client');
  return client;
};
/** Each in a state of its own, so that a picture holds them all. */
const [connected, added, working, open, broken] = [
  clientWhere((c) => c.ownFile),
  clientWhere((c) => c.format === 'toml'),
  clientWhere((c) => c.format === 'jsonc' && c.key === 'mcpServers'),
  clientWhere((c) => c.format === 'json' && !c.ownFile),
  clientWhere((c) => c.key === 'context_servers'),
];
const fileIn = (home: string, client: Client) => {
  const [file] = client.files;
  assert(file, client.name);
  return join(home, file);
};
/** The address a message to the window shows the server at: none while it is off. */
const addressIn = (m: Record<string, unknown>) =>
  (m.server as { address?: string } | undefined)?.address;
const put = (file: string, text: string) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};

describe.runIf(process.env.APPDYNO_HUB_PLACES)('AI Clients and Help', () => {
  const heard: ViewerMessage[] = [];
  const sent: Record<string, unknown>[] = [];
  let home: string;
  let link: ViewerProcess;
  let done: Promise<number>;

  const quiet = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const until = untilWithin(30_000);
  /**
   * Clicks a control as a mouse does, once the window shows it: the window's own events, through its hit testing. One
   * not there yet took no click, and is sent again.
   */
  const click = async (name: string) => {
    const of = () => heard.find((m) => m.op === 'clicked' && m.name === name);
    await until(`click on ${name}`, async () => {
      heard.length = 0;
      link.send({ op: 'poke', clickOn: name });
      await untilWithin(10_000)('its answer', () => of() !== undefined);
      return (of() as { found?: boolean } | undefined)?.found === true;
    });
    expect(of()).toMatchObject({ isIt: 1 });
  };
  const clickRow = async (title: string) => {
    heard.length = 0;
    link.send({ op: 'poke', clickRow: title });
    await until(`row ${title}`, () => heard.some((m) => m.op === 'clicked'));
    expect(heard.find((m) => m.op === 'clicked')).toMatchObject({ found: true, chosen: true });
  };
  const answer = async (key: string, ms?: number) => {
    await until(`answer ${key}`, () => sent.some((m) => m[key] !== undefined), ms);
    const m = sent.find((x) => x[key] !== undefined);
    assert(m, key);
    return m[key] as Record<string, unknown>;
  };
  /** What a client's test came to: it says each step as it is found, and another's may still be on its way. */
  const testOf = async (name: string, ms = 30_000) => {
    const ended = () =>
      sent
        .map((m) => m.tested as Record<string, unknown> | undefined)
        .find((t) => t?.client === name && t.going !== true);
    await until(`the test of ${name}`, () => ended() !== undefined, ms);
    return ended();
  };
  const picture = async (name: string) => {
    if (!shots) return;
    await quiet(350);
    const file = join(shots, `${name}-${tag}.png`);
    heard.length = 0;
    link.send({ op: 'snapshot', file });
    await until('picture', () => heard.some((m) => m.op === 'snapped'));
    const snapped = heard.find((m) => m.op === 'snapped');
    assert(snapped, 'snapped');
    const { parts } = snapped;
    writeFileSync(file.replace('.png', '.json'), JSON.stringify(parts));
  };
  const board = async () => {
    heard.length = 0;
    link.send({ op: 'poke', board: true });
    await until('the pasteboard', () => heard.some((m) => m.op === 'board'));
    const said = heard.find((m) => m.op === 'board');
    assert(said, 'board');
    return said.text;
  };

  beforeAll(async () => {
    home = mkdtempSync(join(tmpdir(), 'appdyno-hub-services-'));
    process.env.APPDYNO_STATE_DIR = join(home, 'state');
    const entries = (client: Client, entry: object) =>
      client.format === 'toml'
        ? // a command at a path where nothing is, so its test fails on any Mac: npx finds appdyno on npm now
          `[${client.key}.appdyno]\ncommand = "${join(home, 'gone', 'appdyno')}"\nargs = ["mcp"]\n`
        : JSON.stringify({ [client.key]: { appdyno: entry } }, null, 2);
    put(
      fileIn(home, connected),
      entries(connected, { command: process.execPath, args: [main, 'mcp'] }),
    );
    noteClientCall({ name: connected.says.source }, 'stdio');
    put(fileIn(home, added), entries(added, {}));
    put(
      fileIn(home, working),
      entries(working, { command: process.execPath, args: [main, 'mcp'] }),
    );
    mkdirSync(dirname(fileIn(home, open)), { recursive: true });
    put(fileIn(home, broken), '{ "theirs": 1, ');
    const binary = await viewerBinary();
    const ctx = new ServerContext({ ...DEFAULT_POLICY, devices: /^none$/ }, []);
    done = runHub(ctx, {
      focus: false,
      behind: true,
      log: () => undefined,
      services: hubServices({
        home,
        env: { ...process.env, HOME: home },
        mcpCommand: [process.execPath, main, 'mcp'],
        policy: ctx.policy,
        doctor: () =>
          Promise.resolve([
            { name: 'node', ok: true, detail: process.versions.node },
            {
              name: 'adb',
              ok: false,
              detail: 'not found',
              fix: 'accept the USB debugging prompt on the phone',
            },
          ]),
      }),
      viewer: () => {
        link = new ViewerProcess(binary, [
          '--hub',
          '--behind',
          '--appearance',
          look,
          ...(process.env.APPDYNO_HUB_KEY ? [] : ['--not-key']),
          ...(language === 'tr' ? ['-AppleLanguages', '(tr)'] : []),
        ]);
        link.onMessage((m) => heard.push(m));
        const send = link.send.bind(link);
        link.send = (m) => {
          sent.push(m);
          send(m);
        };
        return link;
      },
    });
    await until('the hub', () => sent.some((m) => m.op === 'hub'));
  });

  afterAll(async () => {
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset where beforeAll failed
    link?.send({ op: 'quit' });
    await done;
    rmSync(home, { recursive: true, force: true });
  });

  it('shows every client as it truly stands, and leaves their files as they were', async () => {
    const before = readFileSync(fileIn(home, broken), 'utf8');
    await clickRow('AI Clients');
    const { rows } = (await until('rows', () => sent.some((m) => m.rows)),
    sent.find((m) => m.rows)) as {
      rows: { name: string; state: string }[];
    };
    const states = Object.fromEntries(rows.map((r) => [r.name, r.state]));
    expect(states[connected.name]).toBe('connected');
    expect(states[added.name]).toBe('added');
    expect(states[open.name]).toBe('open');
    expect(states[broken.name]).toBe('refused');
    const [browser] = BROWSER_CLIENTS;
    assert(browser);
    expect(states[browser.name]).toBe('browser');
    expect(Object.values(states)).toContain('absent');
    expect(readFileSync(fileIn(home, broken), 'utf8')).toBe(before);
    await picture('clients');
  });

  it('adds a client at one click, shows what it wrote, and takes it back', async () => {
    const file = fileIn(home, open);
    sent.length = 0;
    await click(`add:${open.name}`);
    const added = await answer('done');
    expect(added).toMatchObject({ client: open.name, did: 'added', file });
    expect(readFileSync(file, 'utf8')).toContain('appdyno');
    // what a person can open under it is what the file now holds
    const lines = (added.lines as string[]).filter((line) => line.startsWith('+'));
    expect(lines.length).toBeGreaterThan(0);
    // a long one is cut, with what it holds of a person's PATH
    for (const line of lines)
      expect(readFileSync(file, 'utf8')).toContain(
        line
          .slice(1)
          .replace(/\.\.\.$/, '')
          .trim(),
      );
    await quiet(200);
    await picture('clients-added');
    await click(`lines:${open.name}`);
    await picture('clients-lines');
    sent.length = 0;
    await click(`undo:${open.name}`);
    await answer('done');
    expect(readFileSync(file, 'utf8')).not.toContain('appdyno');
  });

  it('takes an entry out, and Undo puts it back as it was', async () => {
    const file = fileIn(home, working);
    const before = readFileSync(file, 'utf8');
    sent.length = 0;
    await click(`remove:${working.name}`);
    expect(await answer('done')).toMatchObject({ did: 'removed' });
    expect(readFileSync(file, 'utf8')).not.toContain(main);
    await quiet(200);
    sent.length = 0;
    await click(`undo:${working.name}`);
    await answer('done');
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(JSON.parse(before));
    await quiet(200);
  });

  it('tests what an entry runs, and says what to do when it fails', async () => {
    sent.length = 0;
    await click(`test:${working.name}`);
    expect(await testOf(working.name, 60_000)).toMatchObject({ ok: true });
    await picture('clients-tested');
    sent.length = 0;
    await click(`test:${added.name}`);
    const failed = await testOf(added.name, 90_000);
    expect(failed).toMatchObject({ ok: false });
    expect(failed?.next).toBeTruthy();
    await picture('clients-failed');
  });

  it('starts the server, keeps its token hidden until asked, and copies what it should', async () => {
    const [first] = BROWSER_CLIENTS;
    assert(first);
    const browser = first.name;
    await click('foldBrowser');
    await quiet(200);
    sent.length = 0;
    await click(`test:${browser}`);
    expect(await testOf(browser)).toMatchObject({ ok: false, said: 'The server is not running.' });
    sent.length = 0;
    await click('serverPower');
    await until('the address', () => sent.some(addressIn));
    const shown = sent.find(addressIn);
    assert(shown);
    expect(JSON.stringify(sent)).not.toMatch(/"token"/);
    const address = (shown.server as { address: string }).address;
    expect(await fetch(address, { method: 'POST' }).then((r) => r.status)).toBe(401);
    await picture('clients-server');
    await click('copyAddress');
    await quiet(200);
    expect(await board()).toBe(address);
    sent.length = 0;
    await click(`test:${browser}`);
    expect(await testOf(browser, 60_000)).toMatchObject({ ok: true });
    sent.length = 0;
    await click('showToken');
    const token = (await answer('token')) as unknown as string;
    expect(token).toMatch(/^[\w.~-]{32,}$/);
    expect(
      await fetch(address, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: '{}',
      }).then((r) => r.status),
    ).not.toBe(401);
    await picture('clients-token');
    await click('showToken');
    sent.length = 0;
    await click('copyToken');
    await answer('copy');
    await quiet(200);
    expect(await board()).toBe(token);
    sent.length = 0;
    await click('newToken');
    await until('a new token', () => sent.some((m) => m.rows && addressIn(m)));
    await click('showToken');
    await until('the token', () => sent.some((m) => m.token));
    const told = sent.find((m) => m.token);
    assert(told);
    expect(told.token).not.toBe(token);
    await click('showToken');
    await click('serverPower');
    await until('the server stopped', () => {
      const last = sent.at(-1);
      return last?.server !== undefined && !addressIn(last);
    });
    await expect(fetch(address, { method: 'POST' })).rejects.toThrow();
  });

  it('has requests to copy, each filled, and more of them a click away', async () => {
    const copied: string[] = [];
    const copy = async (at: number) => {
      await click(`copyPrompt:${at}`);
      await quiet(150);
      copied.push(await board());
    };
    for (const at of [0, 1, 2]) await copy(at);
    await click('foldMore');
    await quiet(200);
    for (const at of [3, 4, 5, 6, 7]) await copy(at);
    expect(new Set(copied).size).toBe(8);
    for (const one of copied) expect(one).toMatch(/^[^%“”]{31,}$/);
    await picture('clients-requests');
    await click('foldMore');
  });

  it('holds what Help says, and checks the connection', async () => {
    await clickRow('Help');
    await quiet(200);
    await picture('help');
    const topics = ['helpPhone', 'helpDrops', 'helpRequests', 'helpClient'];
    for (const topic of topics) await click(topic);
    await quiet(200);
    await picture('help-fails');
    for (const topic of topics) await click(topic);
    for (const topic of ['helpNumbers', 'helpKeys', 'helpApp']) await click(topic);
    await quiet(200);
    await picture('help-means');
    for (const topic of ['helpNumbers', 'helpKeys', 'helpApp']) await click(topic);
    await click('runDoctor');
    await until('what the check found', () => sent.some((m) => m.doctor));
    await quiet(300);
    await picture('help-doctor');
  });

  it('comes to AI Clients and back by the sidebar, as often as a person does', async () => {
    await clickRow('AI Clients');
    await quiet(200);
    await clickRow('Help');
    await quiet(200);
    await clickRow('AI Clients');
    await picture('clients-again');
    expect(named(connected.name)).toBeDefined();
  });
});
