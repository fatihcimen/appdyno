import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterAll, assert, beforeAll, describe, expect, it } from 'vitest';
import { hubServices } from '../packages/appdyno/src/hub-services.js';
import { clientNamed, CLIENTS } from '../packages/cli/src/index.js';
import { viewerBinary, ViewerProcess, type ViewerMessage } from '../packages/core/src/index.js';
import { simulatorProvider } from '../packages/driver-apple/src/index.js';
import { DEFAULT_POLICY, ServerContext, tellAgent } from '../packages/ops/src/index.js';
import { runHub } from '../packages/hub/src/index.js';
import { untilWithin } from './until.js';

/**
 * A real MCP client through a real server, on a simulator we hold (APPDYNO_HUB_SIMULATOR; never a default), in the hub's real
 * window kept off every screen: its name on the device it drives, the device taken over from it and handed back, a word
 * left for it, the one real call that earns it Connected, and the sample app put beside it from the window. Its home is a
 * folder of its own, the fixture is installed there, and `node scripts/build-samples.mjs` has built the sample.
 * APPDYNO_SHOTS names a folder for pictures.
 */
const serial = process.env.APPDYNO_HUB_SIMULATOR ?? '';
const dist = join(import.meta.dirname, '../packages/appdyno/dist');
const shots = process.env.APPDYNO_SHOTS;
const look = process.env.APPDYNO_HUB_LOOK ?? 'dark';
const language = process.env.APPDYNO_HUB_LANGUAGE ?? 'en';
const tag = `${look}-${language}`;
const client = CLIENTS.find((c) => c.ownFile);
assert(client, 'a client with a file of its own');
/** As it names itself. */
const said = client.says.source;
/** As `simctl` has it, whatever the window says. */
const simulatorName = (udid: string) => {
  const all = execFileSync('xcrun', ['simctl', 'list', 'devices', '-j'], { encoding: 'utf8' });
  const { devices } = JSON.parse(all) as {
    devices: Record<string, { udid: string; name: string }[]>;
  };
  const found = Object.values(devices)
    .flat()
    .find((d) => d.udid === udid);
  assert(found, `no simulator ${udid}`);
  return found.name;
};

describe.runIf(serial)('a client driving a device in the hub', () => {
  const heard: ViewerMessage[] = [];
  const sent: Record<string, unknown>[] = [];
  let home: string;
  let link: ViewerProcess;
  let done: Promise<number>;
  let agent: Client;
  let front: string;
  /** As the sidebar and Help name it: a simulator's own name, which need not be its model's. */
  let shown: string;

  const quiet = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const until = untilWithin(60_000);
  const clickRow = async (title: string) => {
    heard.length = 0;
    link.send({ op: 'poke', clickRow: title });
    await until(`row ${title}`, () => heard.some((m) => m.op === 'clicked'));
    expect(heard.find((m) => m.op === 'clicked')).toMatchObject({ found: true, chosen: true });
  };
  /** A control of that device's window, or of the room's own with no `stage`. */
  const clickOn = async (name: string, stage: string | undefined = serial) => {
    heard.length = 0;
    link.send({ op: 'poke', ...(stage && { stage }), clickOn: name });
    await until(`a click on ${name}`, () => heard.some((m) => m.op === 'clicked'));
    expect(heard.find((m) => m.op === 'clicked')).toMatchObject({ found: true, isIt: 1 });
  };
  const called = async (name: string, args: Record<string, unknown> = {}) => {
    const { content, isError } = await agent.callTool({ name, arguments: args });
    const text = content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');
    return { text, error: isError === true };
  };
  const looked = async (name: string) => {
    await quiet(400);
    const file = join(shots ?? home, `${name}-${tag}.png`);
    heard.length = 0;
    link.send({ op: 'snapshot', file });
    await until('picture', () => heard.some((m) => m.op === 'snapped'));
    const { parts } = heard.find((m) => m.op === 'snapped') as unknown as {
      parts: { text: string }[];
    };
    if (shots) writeFileSync(file.replace('.png', '.json'), JSON.stringify(parts));
    return parts.map((p) => p.text).join('|');
  };

  beforeAll(async () => {
    home = mkdtempSync(join(tmpdir(), 'appdyno-hub-driving-'));
    process.env.APPDYNO_STATE_DIR = join(home, 'state');
    const [own] = client.files;
    assert(own);
    const file = join(home, own);
    mkdirSync(dirname(file), { recursive: true });
    const entry = { command: process.execPath, args: [join(dist, 'main.js'), 'mcp'] };
    writeFileSync(file, JSON.stringify({ [client.key]: { appdyno: entry } }));
    // before the window: what is in front is read as a stream opens
    const open = ['simctl', 'launch', '--terminate-running-process', serial];
    execFileSync('xcrun', [...open, 'dev.appdyno.fixture']);
    const binary = await viewerBinary();
    const policy = { ...DEFAULT_POLICY, devices: new RegExp(`^${serial}$`) };
    const ctx = new ServerContext(policy, [simulatorProvider()], { person: { clientNamed } });
    done = runHub(ctx, {
      focus: false,
      behind: true,
      log: () => undefined,
      services: hubServices({
        home,
        env: { ...process.env, HOME: home },
        mcpCommand: [process.execPath, join(dist, 'main.js'), 'mcp'],
        policy,
        doctor: () => Promise.resolve([]),
      }),
      viewer: () => {
        link = new ViewerProcess(binary, [
          '--hub',
          '--behind',
          '--appearance',
          look,
          '--not-key',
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
    await until('the device live', () => heard.some((m) => m.op === 'first' && m.stage === serial));
    await until(
      'the app in front named',
      () => sent.some((m) => m.op === 'results' && m.app),
      170_000,
    );
    const results = sent.find((m) => m.op === 'results' && m.app);
    assert(results);
    front = String(results.app);
    const { devices } = sent.find((m) => m.devices) as {
      devices: { serial: string; name: string }[];
    };
    const listed = devices.find((d) => d.serial === serial);
    assert(listed);
    shown = simulatorName(serial);
    // the list has its system after its name, which a row and Help set beside it
    expect(listed.name.replace(/ \([^()]*\)$/, '')).toBe(shown);
  }, 300_000);

  afterAll(async () => {
    execFileSync('xcrun', ['simctl', 'uninstall', serial, 'dev.appdyno.shop']);
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset where beforeAll failed
    await agent?.close();
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset where beforeAll failed
    link?.send({ op: 'quit' });
    await done;
    // the server's own runner build, begun ahead, writes for a moment after its end: gone is gone for a second
    for (let gone = 0; gone < 2; gone = existsSync(home) ? 0 : gone + 1) {
      rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
      await quiet(500);
    }
  }, 60_000);

  it('is named on the device it drives, in the capsule, as a person knows it', async () => {
    agent = new Client({ name: said, version: '1' });
    await agent.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [join(dist, 'main.js'), 'mcp', '--device', serial, '--allow-devices', `^${serial}$`],
        env: process.env as Record<string, string>,
      }),
    );
    // a call on the device: one that only lists devices drives none, and names nobody on it
    const driving = (async () => {
      for (let i = 0; i < 12; i++) {
        const read = await agent.callTool({ name: 'read_screen', arguments: {} });
        expect(read.isError, JSON.stringify(read.content).slice(0, 400)).toBeFalsy();
        await quiet(300);
      }
    })();
    await until('the client on the device', () => sent.some((m) => m.op === 'agent' && m.driving));
    const told = sent.find((m) => m.op === 'agent' && m.driving);
    assert(told);
    expect(told).toMatchObject({ client: client.name, tool: 'read_screen' });
    const words = await looked('driving');
    await driving;
    // the capsule says it is driving where the toolbar has the room, and its name alone where not
    expect(words.split('|').filter((w) => w.startsWith(client.name) && !w.includes('\n'))).toEqual([
      expect.stringMatching(new RegExp(`^${client.name}( driving| yönetiyor)?$`)),
    ]);
    // and at the device's foot what it did last, as a thing done
    expect(words).toContain(
      `${client.name}\n${language === 'tr' ? 'Ekran okundu' : 'Read the screen'}`,
    );
  });

  it('waits while a person has the device, and does nothing with what it saw before', async () => {
    const tap = () => called('tap_screen', { selector: { text: 'Form' } });
    await clickOn('agentTake');
    await until('the device taken', () => sent.some((m) => m.op === 'taken' && m.on === true));
    const had = language === 'tr' ? 'Cihaz sizde' : 'You have the device';
    expect(await looked('taken')).toContain(had);
    const read = await called('read_screen');
    expect(read.error, read.text).toBe(false);
    expect(read.text).toContain("a person took the device over in appdyno's window");
    const waiting = tap();
    const first = await Promise.race([waiting, quiet(4_000)]);
    expect(first, 'a tap went on while a person had the device').toBeUndefined();
    await clickOn('agentBack');
    const stale = await waiting;
    expect(stale.text).toMatch(/^STALE: a person had the device for \d+ s and handed it back/);
    // the screen the tap was meant for still stands: nothing was done on it
    expect((await called('read_screen')).text).toContain('Form');
    expect(await looked('handed-back')).not.toContain(had);
    const next = await tap();
    expect(next.error, next.text).toBe(false);
  });

  it('reads a word left for it with its next answer, and the window says it did', async () => {
    tellAgent(serial, 'Try it with no name');
    const { text } = await called('read_screen');
    expect(text).toContain(
      'the person at this device says, in appdyno\'s window: "Try it with no name"',
    );
    const readBy = (m: Record<string, unknown>) =>
      m.op === 'notes' && (m.notes as { by?: string }[]).some((n) => n.by === client.name);
    await until('the window told who read it', () => sent.some(readBy));
    const words = await looked('note-read');
    expect(words).toContain(client.name);
    expect(words).toContain(language === 'tr' ? 'Okudu: “Try it' : 'Read: “Try it');
    expect((await called('read_screen')).text).not.toContain('the person at');
  });

  it('has its row say Connected, by that call and no other', async () => {
    sent.length = 0;
    await clickRow('AI Clients');
    await until('rows', () => sent.some((m) => m.rows));
    const { rows } = sent.find((m) => m.rows) as { rows: { name: string; state: string }[] };
    expect(rows.find((r) => r.name === client.name)?.state).toBe('connected');
    await looked('connected');
  });

  it('fills what to ask with the device and the app last in front', async () => {
    const words = await looked('asks-filled');
    expect(words).toContain(
      language === 'tr'
        ? `${shown} cihazında ${front} uygulamasını aç, ana ekranlarını gez`
        : `On ${shown}, open the app ${front}, go through its main screens`,
    );
  });

  it('puts the sample app on that device, which the client holds, and gives what to paste', async () => {
    type Run = { name: string; started?: boolean; text?: string; code?: number; prompt?: string };
    const run = () =>
      sent.flatMap((m) => ((m.run as Run | undefined)?.name === 'demo' ? [m.run as Run] : []));
    sent.length = 0;
    await clickOn('sample:install', '');
    await until('the run', () => run().some((r) => r.started));
    expect(await looked('sample-going')).toContain(
      language === 'tr' ? 'Örnek yükleniyor' : 'Installing the sample',
    );
    await until('its end', () => run().some((r) => r.code !== undefined), 170_000);
    const words = run().map((r) => r.text ?? '');
    const last = run().at(-1);
    expect(last?.code, words.join('')).toBe(0);
    expect(last?.prompt).toContain('dev.appdyno.shop');
    expect(await looked('sample-there')).toContain(
      language === 'tr'
        ? "dev.appdyno.shop'u aç, üç paket"
        : 'open dev.appdyno.shop, buy three bags',
    );
    expect((await called('read_screen')).text).toContain('foreground: dev.appdyno.shop');
  });

  it('gives the room back to the device from Help', async () => {
    await clickRow('Help');
    await looked('help');
    await clickRow(shown);
    await until('the stream again', () => heard.some((m) => m.op === 'first'), 90_000);
    await looked('back');
  });
});
