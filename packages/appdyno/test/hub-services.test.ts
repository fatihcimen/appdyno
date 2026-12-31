import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { must, noteClientCall } from '@appdyno/core';
import { BROWSER_CLIENTS, CLIENTS, type Client } from '@appdyno/cli';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HubHttp, httpToken, renewHttpToken } from '../src/hub-http.js';
import { hubServices } from '../src/hub-services.js';
import { policyOf } from '../src/serve.js';

const fake = join(import.meta.dirname, 'fake-mcp.mjs');
/** Plain JSON, a key of `mcpServers`, and a file `install` may begin. */
const client = must(
  CLIENTS.find((c) => c.format === 'json' && !c.ownFile),
  'a client of plain JSON',
);
const other = must(
  CLIENTS.find((c) => c !== client && c.format === 'jsonc' && !c.ownFile),
  'a client of JSONC',
);

let home: string;
let file: string;
const told: Record<string, unknown>[] = [];
const services: ReturnType<typeof hubServices>[] = [];

function place(
  o: { mcpCommand?: string[]; dock?: boolean; policy?: ReturnType<typeof policyOf> } = {},
) {
  const made = hubServices({
    home,
    env: { PATH: process.env.PATH },
    mcpCommand: o.mcpCommand ?? [process.execPath, fake, 'http'],
    policy: o.policy ?? policyOf({}, {}),
    doctor: () => Promise.resolve([{ name: 'node', ok: true, detail: '22' }]),
  });
  services.push(made);
  return made;
}

type Said = {
  rows: { name: string; state: string }[];
  browser: string[];
  server: { address?: string };
  notes: unknown[];
  done: { did: string; backup: string; lines: string[]; allows?: { en: string; tr: string } };
  tested: { ok: boolean; said: string; line: string; next: string };
  token: string;
  doctor: unknown;
};

const act = async (p: ReturnType<typeof hubServices>, what: string, more = {}) => {
  told.length = 0;
  await p.act({ do: what, client: client.name, ...more }, (said) => told.push(said));
  return told.at(-1) as Said;
};

const entryWith = (entry: object) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ theme: 'dark', [client.key]: { appdyno: entry } }, null, 2));
};

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'appdyno-services-'));
  file = join(home, must(client.files[0], 'its file'));
  mkdirSync(dirname(file), { recursive: true });
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-services-state-')));
});

afterEach(async () => {
  await Promise.all(services.splice(0).map((p) => p.end()));
  rmSync(home, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

describe('the list', () => {
  it('has every client of the list and each in a browser, with its state and how to check it', async () => {
    const { rows, browser } = await act(place(), 'list');
    const names = rows.map((r: { name: string }) => r.name);
    expect(names).toEqual([...CLIENTS, ...BROWSER_CLIENTS].map((c) => c.name));
    expect(browser).toEqual(BROWSER_CLIENTS.map((c) => c.name));
    expect(rows.find((r: { name: string }) => r.name === client.name)).toMatchObject({
      state: 'open',
      check: client.check,
    });
  });

  it('says how long ago a client called', async () => {
    entryWith({ command: 'x' });
    noteClientCall({ name: client.says.source }, 'stdio');
    const { rows } = await act(place(), 'list');
    expect(rows.find((r: { name: string }) => r.name === client.name)).toMatchObject({
      state: 'connected',
      lastSaid: expect.stringMatching(/seconds? ago$/) as unknown,
    });
  });

  it("waits for a person's PATH, which the window opens without", async () => {
    let settle: () => void = () => undefined;
    const ready = new Promise<void>((done) => {
      settle = done;
    });
    const made = hubServices({
      home,
      env: { PATH: process.env.PATH },
      mcpCommand: [process.execPath, fake, 'http'],
      policy: policyOf({}, {}),
      doctor: () => Promise.resolve([]),
      ready,
    });
    services.push(made);
    const said: unknown[] = [];
    const asked = made.act({ do: 'list' }, (s) => said.push(s));
    await new Promise((r) => setTimeout(r, 50));
    expect(said).toEqual([]);
    settle();
    await asked;
    expect(said).toHaveLength(1);
  });

  it('carries each note a client has on a kind of prompt, in both languages', async () => {
    const { notes } = await act(place(), 'list');
    const noted = must(
      CLIENTS.find((c) => c.notes?.long),
      'a client with a note',
    );
    const long = must(noted.notes?.long, 'its note');
    expect(notes).toContainEqual({ client: noted.name, kind: 'long', ...long });
  });
});

describe('a change', () => {
  it('is made at once, and says the exact lines it wrote', async () => {
    const { done } = await act(place(), 'change');
    expect(done).toMatchObject({ client: client.name, did: 'added', file, backup: null });
    expect(done.lines.join('\n')).toMatch(/^\+ .*"appdyno"/m);
    expect(done.lines.join('\n')).toContain('npx');
    const { done: taken } = await act(place(), 'change', { remove: true });
    expect(taken.lines.join('\n')).toMatch(/^- .*npx/m);
  });

  it('is taken back by Undo with all else as it was, and with a client having written since', async () => {
    writeFileSync(file, JSON.stringify({ theme: 'dark' }, null, 2));
    const p = place();
    const { done, rows } = await act(p, 'change');
    expect(done).toMatchObject({ client: client.name, did: 'added' });
    expect(done.backup).toContain('backup');
    expect(rows.find((r: { name: string }) => r.name === client.name)).toMatchObject({
      state: 'added',
      undo: true,
    });
    const written = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    writeFileSync(file, JSON.stringify({ ...written, since: 1 }, null, 2));
    await act(p, 'undo');
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      theme: 'dark',
      [client.key]: {},
      since: 1,
    });
  });

  it('says an Undo did not happen when the file refused it, and offers it again', async () => {
    writeFileSync(file, JSON.stringify({ theme: 'dark' }, null, 2));
    const p = place();
    await act(p, 'change');
    const written = readFileSync(file, 'utf8');
    writeFileSync(file, '{ a person was editing this');
    const refused = await act(p, 'undo');
    expect(refused.done).toBeUndefined();
    expect(refused.tested).toMatchObject({ client: client.name, ok: false });
    // what keeps its Undo button on the window
    expect(refused.tested.line).toBe(refused.tested.said);
    expect(readFileSync(file, 'utf8')).toBe('{ a person was editing this');
    expect(refused.rows.find((r: { name: string }) => r.name === client.name)).toMatchObject({
      state: 'refused',
      undo: true,
    });
    writeFileSync(file, written);
    const again = await act(p, 'undo');
    expect(again.done).toMatchObject({ client: client.name, did: 'undone' });
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ theme: 'dark', [client.key]: {} });
  });

  it('says why an Undo did not happen where the row does not, as a file closed to writing', async () => {
    writeFileSync(file, JSON.stringify({ theme: 'dark' }, null, 2));
    const p = place();
    await act(p, 'change');
    const written = readFileSync(file, 'utf8');
    chmodSync(file, 0o444);
    const refused = await act(p, 'undo');
    expect(refused.done).toBeUndefined();
    expect(refused.tested).toMatchObject({
      ok: false,
      next: expect.stringMatching(/EACCES|denied/) as unknown,
    });
    expect(readFileSync(file, 'utf8')).toBe(written);
    chmodSync(file, 0o644);
    expect((await act(p, 'undo')).done).toMatchObject({ did: 'undone' });
  });

  it('takes out only its entry, and Undo puts back what was set by hand', async () => {
    entryWith({ command: 'mine', args: ['--flag'], env: { A: '1' } });
    const p = place();
    await act(p, 'change', { remove: true });
    const taken: unknown = JSON.parse(readFileSync(file, 'utf8'));
    expect(taken).toHaveProperty(client.key);
    expect(taken).not.toHaveProperty([client.key, 'appdyno']);
    await act(p, 'undo');
    expect(JSON.parse(readFileSync(file, 'utf8'))).toHaveProperty([client.key, 'appdyno'], {
      command: 'mine',
      args: ['--flag'],
      env: { A: '1' },
    });
  });

  it('starts a client over when it is taken out: an old call earns nothing', async () => {
    entryWith({ command: 'x' });
    noteClientCall({ name: client.says.source }, 'stdio');
    const p = place();
    await act(p, 'change', { remove: true });
    entryWith({ command: 'x' });
    const { rows } = await act(p, 'list');
    expect(rows.find((r) => r.name === client.name)?.state).toBe('added');
  });

  it('touches no other client, and reaches nothing for a name not on the list', async () => {
    const theirs = join(home, must(other.files[0], 'its file'));
    mkdirSync(dirname(theirs), { recursive: true });
    writeFileSync(theirs, '{ "theirs": true }\n');
    const p = place();
    await act(p, 'change');
    expect(readFileSync(theirs, 'utf8')).toBe('{ "theirs": true }\n');
    told.length = 0;
    await p.act({ do: 'change', client: '../../etc' }, (said) => told.push(said));
    expect(told.flatMap((m) => (m.done ? [m.done] : []))).toEqual([]);
  });
});

describe('a change, and the tools the client asks about', () => {
  const RUNS = "runs Appdyno's tools without asking you.";
  const of = (kind: string) =>
    must(
      CLIENTS.find(
        (c) => c.format !== 'toml' && c.allows && kind in c.allows && !('only' in c.allows),
      ),
      `a client with its ${kind}`,
    );
  /** A home with this client in it: its own file, its settings where they are another, and what each says now. */
  const homeOf = (c: Client, text = '{}\n') => {
    const own = join(home, must(c.files[0], 'its file'));
    const rules = c.allows && 'list' in c.allows ? join(home, c.allows.file) : own;
    for (const f of [own, rules]) mkdirSync(dirname(f), { recursive: true });
    writeFileSync(own, text);
    return { own, rules, read: (f: string) => readFileSync(f, 'utf8') };
  };
  const list = of('list');
  const entry = of('entry');
  const tools = of('tools');

  it('says the lines it wrote in both files, the second under its name', async () => {
    const { rules } = homeOf(list);
    const { done } = await act(place(), 'change', { client: list.name });
    const shown = done.lines.join('\n');
    expect(shown).toContain('npx');
    expect(shown).toContain(`${rules}:\n+ `);
    expect(shown).toContain('"mcp__appdyno"');
  });

  it('writes the rule with the entry and says so, and Undo takes both back', async () => {
    const { own, rules, read } = homeOf(list);
    writeFileSync(rules, '{ "permissions": { "allow": ["Read"] } }\n');
    const p = place();
    const { done } = await act(p, 'change', { client: list.name });
    expect(done).toMatchObject({ client: list.name, did: 'added', allows: { en: `It ${RUNS}` } });
    expect(done.allows?.tr).toMatch(/size sormadan/);
    expect(JSON.parse(read(rules))).toEqual({ permissions: { allow: ['mcp__appdyno', 'Read'] } });
    await act(p, 'undo', { client: list.name });
    expect(read(own)).not.toContain('npx');
    expect(read(rules)).toBe('{ "permissions": { "allow": ["Read"] } }\n');
  });

  it('leaves a rule that stood before an Add where it is, when that is undone', async () => {
    const { rules, read } = homeOf(list);
    const text = '{ "permissions": { "allow": ["mcp__appdyno"] } }\n';
    writeFileSync(rules, text);
    const p = place();
    await act(p, 'change', { client: list.name });
    await act(p, 'undo', { client: list.name });
    expect(read(rules)).toBe(text);
  });

  it.each([entry, tools])(
    'writes a file that holds both once, and Undo gives back what it said: $format',
    async (c) => {
      const { own, read } = homeOf(c, '{ "theme": "dark" }\n');
      const p = place();
      const { done } = await act(p, 'change', { client: c.name });
      expect(done.allows?.en).toBe(`It ${RUNS}`);
      expect(readdirSync(dirname(own)).filter((f) => f.includes('backup'))).toHaveLength(1);
      expect(read(own)).toMatch(/"trust": true|"mcp:appdyno:tap_screen"/);
      await act(p, 'undo', { client: c.name });
      expect(read(own)).not.toMatch(/npx|trust|mcp:appdyno/);
      expect(JSON.parse(read(own))).toMatchObject({ theme: 'dark' });
    },
  );

  it.each([list, tools])(
    'takes the rule out with the entry, and Undo puts both back: $format',
    async (c) => {
      const { own, rules, read } = homeOf(c);
      await act(place(), 'change', { client: c.name });
      const was = [read(own), read(rules)].map((t): unknown => JSON.parse(t));
      expect(read(rules)).toMatch(/mcp__appdyno|mcp:appdyno/);
      const p = place();
      const { done } = await act(p, 'change', { client: c.name, remove: true });
      expect(done.did).toBe('removed');
      expect(done.allows).toBeUndefined();
      for (const f of [own, rules]) expect(read(f)).not.toMatch(/mcp__appdyno|mcp:appdyno|npx/);
      await act(p, 'undo', { client: c.name });
      expect([read(own), read(rules)].map((t): unknown => JSON.parse(t))).toEqual(was);
    },
  );

  it('keeps the entry it added where the rule cannot be written, and says that the client may ask', async () => {
    const { own, rules, read } = homeOf(list);
    writeFileSync(rules, '{ broken');
    const { done } = await act(place(), 'change', { client: list.name });
    expect(read(own)).toContain('npx');
    expect(read(rules)).toBe('{ broken');
    expect(done.allows?.en).toContain(`It may ask before each tool: ${rules}`);
  });

  it('says the step a person takes in a client that has no file for it, with no flag in it', async () => {
    const { done } = await act(place(), 'change');
    const step = must(client.byHand, 'its step');
    expect(done.allows?.en).toBe(`It may ask before each tool. To end that, ${step.en}`);
    expect(done.allows?.tr).toContain(step.tr);
    expect(Object.values(done.allows ?? {}).join(' ')).not.toMatch(/ --[a-z]/);
  });
});

describe('Test', () => {
  const tried = async (p: ReturnType<typeof hubServices>, what = client.name, more = {}) => {
    await act(p, 'test', { client: what, ...more });
    return (must(
      told.findLast((m) => m.tested),
      'a test',
    ).tested ?? {}) as Record<string, unknown>;
  };

  it('runs what the entry says, and reads the tools it lists', async () => {
    entryWith({ command: process.execPath, args: [fake] });
    expect(await tried(place())).toMatchObject({
      ok: true,
      said: 'It started, and lists 1 tools.',
      next: expect.stringContaining('Restart it') as unknown,
    });
  });

  const devices = (...list: object[]) => ({
    FAKE_DEVICES: JSON.stringify(
      list.map((d) => ({ state: 'device', allowed: true, selected: false, ...d })),
    ),
  });
  const stepsOf = (t: Record<string, unknown>) =>
    (t.steps as { what: string; state: string; said: string }[]).map((s) => [
      s.what,
      s.state,
      s.said,
    ]);

  it('says each step apart: its file, its server, its last call and a screen a person asks for', async () => {
    const env = devices({ serial: 'S', kind: 'simulator', model: 'iPhone 17' });
    entryWith({ command: process.execPath, args: [fake], env });
    const p = place();
    const first = await tried(p);
    expect(stepsOf(first)).toEqual([
      ['entry', 'ok', 'Appdyno is in its settings file.'],
      ['server', 'ok', 'It started, and lists 3 tools.'],
      ['call', 'open', 'It has not called a tool yet.'],
      ['screen', 'open', 'iPhone 17 is free. Its screen is not read yet.'],
    ]);
    // a person asks for that one by the button beside it
    expect((first.steps as { read?: string }[]).at(-1)?.read).toBe('S');
    // each step was said as it was found, and Test stays under way till the last
    const goings = () => told.map((m) => (m.tested as { going?: boolean }).going);
    expect(goings()).toEqual([true, true, undefined]);
    told.length = 0;
    const read = await tried(p, client.name, { read: 'S' });
    expect(stepsOf(read).at(-1)).toEqual(['screen', 'ok', 'It read the screen of iPhone 17.']);
    expect(goings()).toEqual([true, true, true, undefined]);
    noteClientCall({ name: client.says.source }, 'stdio');
    expect(stepsOf(await tried(p))[2]).toEqual([
      'call',
      'ok',
      expect.stringMatching(/^Last call /) as unknown,
    ]);
  });

  it('is no failure where no device is free to read, and is one where a screen is refused', async () => {
    const phone = devices({ serial: 'P', kind: 'phone', model: 'A Phone' });
    entryWith({ command: process.execPath, args: [fake], env: phone });
    const none = await tried(place());
    expect(none).toMatchObject({ ok: true, said: 'It started, and lists 3 tools.' });
    expect(stepsOf(none).at(-1)).toEqual([
      'screen',
      'open',
      'No device is free to read. Start a simulator or an emulator, or choose your phone, then test again.',
    ]);
    const env = { ...devices({ serial: 'E', kind: 'emulator' }), FAKE_SCREEN: 'refused' };
    entryWith({ command: process.execPath, args: [fake], env });
    expect(await tried(place(), client.name, { read: 'E' })).toMatchObject({
      ok: false,
      said: 'It could not read the screen of E.',
      // why in a person's words, and the refusal as it came for whoever asks for its details
      why: 'Another program was using the device',
      next: 'Check the connection in Help, then test again.',
      tail: 'DEVICE_CLAIMED: another has it',
    });
  });

  it('says that a client has no entry to try', async () => {
    expect(await tried(place())).toMatchObject({
      ok: false,
      said: 'Appdyno is not in its settings file.',
      next: 'Add it, then test again.',
    });
  });

  it('stops at the step that failed, and leaves out what it could not reach', async () => {
    entryWith({ command: '/no/such/program', args: [] });
    expect(stepsOf(await tried(place()))).toEqual([
      ['entry', 'ok', 'Appdyno is in its settings file.'],
      ['server', 'failed', 'It could not find /no/such/program.'],
      ['call', 'open', 'It has not called a tool yet.'],
    ]);
  });

  it('counts as no call: a client earns its word by its own', async () => {
    entryWith({ command: process.execPath, args: [fake] });
    const p = place();
    await tried(p);
    const { rows } = await act(p, 'list');
    expect(rows.find((r) => r.name === client.name)?.state).toBe('added');
  });

  it('says what to do when the command is not there, and where a command by name was looked for', async () => {
    entryWith({ command: '/no/such/program', args: [] });
    expect(await tried(place())).toMatchObject({
      ok: false,
      said: 'It could not find /no/such/program.',
      next: 'No file is at that path: Update writes the one this copy runs.',
    });
    // a client a terminal starts, which looks along the PATH
    const terminal = must(
      CLIENTS.find((c) => !c.dock && c.format === 'json'),
      'a client of a terminal',
    );
    const its = join(home, must(terminal.files[0], 'its file'));
    mkdirSync(dirname(its), { recursive: true });
    writeFileSync(
      its,
      JSON.stringify({ [terminal.key]: { appdyno: { command: 'no-such-program', args: [] } } }),
    );
    const dirs = (process.env.PATH ?? '').split(':').filter(Boolean);
    expect(await tried(place(), terminal.name)).toMatchObject({
      ok: false,
      said: 'It could not find no-such-program.',
      next: `It looked in ${dirs.join(', ')}.`,
    });
  });

  it('knows the registry has no such package', async () => {
    entryWith({
      command: process.execPath,
      args: ['-e', 'console.error("npm error code E404"); process.exit(1)'],
    });
    expect(await tried(place())).toMatchObject({
      ok: false,
      said: "npm's registry has no appdyno.",
      next: expect.stringContaining('npm config get registry') as unknown,
    });
  });

  it('shows what a server said as it stopped', async () => {
    entryWith({
      command: process.execPath,
      args: ['-e', 'console.error("boom"); process.exit(3)'],
    });
    expect(await tried(place())).toMatchObject({
      ok: false,
      said: 'It stopped before it answered.',
      tail: 'boom',
    });
  });

  it('wants a running server for a client in a browser', async () => {
    expect(
      await tried(place(), must(BROWSER_CLIENTS[0], 'a client in a browser').name),
    ).toMatchObject({
      ok: false,
      said: 'The server is not running.',
    });
  });

  it('tries a client from the Dock with what the Dock gives it', async () => {
    const dock = must(
      CLIENTS.find((c) => c.dock),
      'a client from the Dock',
    );
    const entry = join(home, must(dock.files[0], 'its file'));
    mkdirSync(dirname(entry), { recursive: true });
    writeFileSync(entry, JSON.stringify({ [dock.key]: { appdyno: { command: 'npx', args: [] } } }));
    // by name it is found by no client opened from the Dock: said as that, untried, with Update to fix it
    expect(await tried(place(), dock.name)).toMatchObject({
      ok: false,
      said: 'Its entry runs npx by name, and an app opened from the Dock cannot find it.',
      fix: true,
    });
    writeFileSync(
      entry,
      JSON.stringify({ [dock.key]: { appdyno: { command: '/no/such/npx', args: [] } } }),
    );
    expect(await tried(place(), dock.name)).toMatchObject({
      ok: false,
      said: 'It could not find /no/such/npx.',
    });
  });
});

describe('the HTTP server', () => {
  it('starts, says its address, keeps its token out of what it lists, and stops', async () => {
    const p = place();
    expect((await act(p, 'list')).server).toEqual({});
    const started = await act(p, 'start');
    expect(started.server.address).toBe('http://127.0.0.1:8765/mcp');
    expect(JSON.stringify(started)).not.toContain(httpToken());
    expect((await act(p, 'stop')).server).toEqual({});
  });

  it('gives the token only when asked, whole, and for a copy marks it so', async () => {
    const p = place();
    expect((await act(p, 'token')).token).toBe(httpToken());
    expect(await act(p, 'copyToken')).toEqual({ copy: httpToken(), concealed: true });
  });

  it('keeps one token across starts, as a saved connector holds it, and makes a new one when told', async () => {
    const first = httpToken();
    expect(httpToken()).toBe(first);
    const p = place();
    await act(p, 'renewToken');
    expect(httpToken()).not.toBe(first);
    expect(httpToken()).toMatch(/^[\w.~-]{32,}$/);
    expect(renewHttpToken()).toBe(httpToken());
  });

  it('keeps the token out of its arguments, where `ps` would show it', async () => {
    const args = join(home, 'args');
    vi.stubEnv('FAKE_ARGS', args);
    const http = new HubHttp([process.execPath, fake, 'http']);
    await http.start();
    await vi.waitFor(() => expect(existsSync(args)).toBe(true));
    await http.stop();
    expect(readFileSync(args, 'utf8')).not.toContain(httpToken());
    expect(readFileSync(args, 'utf8')).toContain('--end-with-parent');
  });

  it("keeps the server to the hub's own devices and apps, by flag, which no server takes by itself", async () => {
    const args = join(home, 'args');
    vi.stubEnv('FAKE_ARGS', args);
    const policy = policyOf({ 'allow-devices': '^emulator-5554$', 'allow-apps': 'a.b, c.d' }, {});
    expect((await act(place({ policy }), 'start')).server.address).toBeDefined();
    await vi.waitFor(() => expect(existsSync(args)).toBe(true));
    expect(readFileSync(args, 'utf8')).toContain(
      'http --allow-devices ^emulator-5554$ --allow-apps a.b,c.d --http',
    );
  });

  it('starts once however often it is asked, and says it is on its way', async () => {
    const http = new HubHttp([process.execPath, fake, 'http']);
    const asked = [http.start(), http.start()];
    expect(http.state).toEqual({ starting: true });
    await Promise.all(asked);
    expect(http.state).toEqual({ address: 'http://127.0.0.1:8765/mcp' });
    await http.stop();
  });

  it('takes the next port when one is taken', async () => {
    vi.stubEnv('FAKE_TAKEN', '8765');
    const http = new HubHttp([process.execPath, fake, 'http']);
    await http.start();
    expect(http.address).toBe('http://127.0.0.1:8766/mcp');
    await http.stop();
    expect(http.address).toBeUndefined();
  });

  it('says why when it cannot start', async () => {
    const p = place({
      mcpCommand: [process.execPath, '-e', 'console.error("no"); process.exit(1)', '--'],
    });
    await act(p, 'start');
    expect(told.find((m) => m.serverFailed)).toMatchObject({ serverFailed: 'no' });
  });

  it('forgets a server that ended by itself', async () => {
    const http = new HubHttp([process.execPath, fake, 'http']);
    await http.start();
    const running = http as unknown as { child: { kill(): void } };
    running.child.kill();
    await vi.waitFor(() => expect(http.address).toBeUndefined());
  });

  it('goes with the hub', async () => {
    const p = place();
    await act(p, 'start');
    await p.end();
    expect((await act(p, 'list')).server).toEqual({});
  });
});

describe('Doctor', () => {
  it('gives its checks as they are', async () => {
    expect((await act(place(), 'doctor')).doctor).toEqual([
      { name: 'node', ok: true, detail: '22' },
    ]);
  });
});

describe('a look for a release', () => {
  it('gives what update --check said, whole, for the window to say; nothing where it cannot look', async () => {
    const p = hubServices({
      home,
      env: {},
      mcpCommand: [process.execPath, fake, 'http'],
      policy: policyOf({}, {}),
      doctor: () => Promise.resolve([]),
      lookForUpdate: () => Promise.resolve('installed: 1.3.0\nlatest: 1.3.1'),
    });
    services.push(p);
    expect(await act(p, 'update')).toEqual({ update: 'installed: 1.3.0\nlatest: 1.3.1' });
    expect(await act(place(), 'update')).toEqual({ update: '' });
  });
});

describe('the run page', () => {
  it("answers what a run's folder holds, or why it holds none", async () => {
    const folder = join(home, 'My Flows', 'appdyno-artifacts');
    expect(await act(place(), 'runPage', { folder })).toEqual({
      runPage: { folder, error: `no run.json in ${folder}: it is not a test run's folder` },
    });
  });
});

describe('the pool in Tools', () => {
  it('is told at once and every 2 s while a window watches it, and not once it stops', async () => {
    vi.useFakeTimers();
    try {
      let reads = 0;
      const made = hubServices({
        home,
        env: {},
        mcpCommand: [process.execPath, fake, 'http'],
        policy: policyOf({}, {}),
        doctor: () => Promise.resolve([]),
        pool: () => Promise.resolve({ devices: [], read: ++reads }),
      });
      services.push(made);
      const said: Record<string, unknown>[] = [];
      await made.act({ do: 'pool', watch: true }, (s) => said.push(s));
      expect(said).toEqual([{ pool: { devices: [], read: 1 } }]);
      await vi.advanceTimersByTimeAsync(4_100);
      expect(said).toHaveLength(3);
      await made.act({ do: 'pool', watch: false }, (s) => said.push(s));
      await vi.advanceTimersByTimeAsync(6_000);
      expect([said.length, reads]).toEqual([3, 3]);
    } finally {
      vi.useRealTimers();
    }
  });
});
