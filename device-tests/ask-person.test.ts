import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, type ElicitResult } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { REVISIONS } from '@appdyno/testing/calls.js';
import { viewerBinary, ViewerProcess, type ViewerMessage } from '../packages/core/src/index.js';
import { simulatorProvider } from '../packages/driver-apple/src/index.js';
import { runHub } from '../packages/hub/src/index.js';
import { DEFAULT_POLICY, liveMirror, ServerContext } from '../packages/ops/src/index.js';
import { toolCaller } from './helpers.js';
import { untilWithin } from './until.js';

/**
 * The built MCP server over stdio, as a client starts it, asks the person before `manage_app clear`: a client that shows the
 * question and says yes, one that says no, and one that cannot ask, whose person the Mac app's window asks in a hub kept
 * off every screen, on the simulator APPDYNO_IOS_UDID names with the
 * fixture installed. A file the fixture keeps says whether its data went.
 */
const SIMULATOR = process.env.APPDYNO_IOS_UDID ?? '';
const APP = 'dev.appdyno.fixture';
const MAIN = fileURLToPath(new URL('../packages/appdyno/dist/main.js', import.meta.url));

const kept = () =>
  join(
    execFileSync('xcrun', ['simctl', 'get_app_container', SIMULATOR, APP, 'data'], {
      encoding: 'utf8',
    }).trim(),
    'Documents/kept-by-a-person.txt',
  );

describe.skipIf(!SIMULATOR).each(REVISIONS)('what loses data, over stdio, on %s', (revision) => {
  const clients: Client[] = [];
  const asked: string[] = [];

  /** A server for one client: `answer` is the person's, shown by a client that declares it can ask. */
  async function connect(answer?: ElicitResult['action'], flags: string[] = []) {
    const client = new Client(
      { name: 'ask-person-test', version: '0' },
      {
        ...(answer && { capabilities: { elicitation: {} } }),
        ...(revision === '2026-07-28' && { versionNegotiation: { mode: { pin: revision } } }),
      },
    );
    if (answer)
      client.setRequestHandler('elicitation/create', (r) => {
        asked.push(r.params.message);
        return { action: answer };
      });
    const args = [MAIN, 'mcp', '--device', SIMULATOR, '--allow-devices', `^${SIMULATOR}$`];
    // the flag is what the test gives, never the shell's
    const { APPDYNO_ALLOW_DATA_LOSS: _, ...env } = process.env as Record<string, string>;
    await client.connect(
      new StdioClientTransport({ command: process.execPath, args: [...args, ...flags], env }),
    );
    clients.push(client);
    return toolCaller(() => client);
  }

  beforeEach(() => {
    asked.length = 0;
    mkdirSync(dirname(kept()), { recursive: true });
    writeFileSync(kept(), 'mine');
  });
  afterEach(async () => {
    await Promise.all(clients.splice(0).map((c) => c.close()));
  });

  it('leaves the data on a no, never says a person declined, and says how a person allows it ahead', async () => {
    const r = await (await connect('decline'))('manage_app', { action: 'clear', app: APP });
    expect(r.error).toBe(true);
    expect(r.text).toMatch(
      new RegExp(
        `^PERMISSION_REQUIRED: manage_app clear on .*${SIMULATOR}.* was not allowed: its question got no yes, and nothing was done\\nhint: a client may answer no by itself, with no person shown the question; a person allows it ahead in this server's own command line: --allow-data-loss virtual`,
      ),
    );
    expect(asked).toEqual([
      expect.stringMatching(
        new RegExp(
          `^Clear the data of ${APP} on .*${SIMULATOR}.*\\? All it keeps there is lost for good\\.$`,
        ),
      ),
    ]);
    expect(existsSync(kept())).toBe(true);
  }, 120_000);

  it('clears it on the yes of the person the client asked', async () => {
    const r = await (await connect('accept'))('manage_app', { action: 'clear', app: APP });
    expect(r.error ? r.text : '').toBe('');
    expect(r.text).toBe(`cleared the data of ${APP}`);
    expect(asked).toHaveLength(1);
    expect(existsSync(kept())).toBe(false);
  }, 120_000);

  it('clears it with nothing asked on a server a person started with --allow-data-loss virtual', async () => {
    const r = await (
      await connect('decline', ['--allow-data-loss', 'virtual'])
    )('manage_app', { action: 'clear', app: APP });
    expect(r.error ? r.text : '').toBe('');
    expect(asked).toEqual([]);
    expect(existsSync(kept())).toBe(false);
  }, 120_000);
});

/**
 * A client that cannot ask, over stdio: the Mac app's window asks in its place. The hub stands here, kept off every screen,
 * with the simulator in its room, so the server finds a window and opens none; a click on the sheet's own button answers.
 */
describe.skipIf(!SIMULATOR)("where the client cannot ask, the app's window", () => {
  const LIVE_MS = 180_000;
  const until = untilWithin(30_000);
  const sent: Record<string, unknown>[] = [];
  const told: ViewerMessage[] = [];
  let link: ViewerProcess;
  let done: Promise<number>;
  let client: Client;

  beforeAll(async () => {
    const binary = await viewerBinary();
    const policy = { ...DEFAULT_POLICY, devices: new RegExp(`^${SIMULATOR}$`) };
    done = runHub(new ServerContext(policy, [simulatorProvider()]), {
      focus: false,
      behind: true,
      log: () => undefined,
      viewer: () => {
        link = new ViewerProcess(binary, ['--hub', '--behind', '--not-key']);
        link.onMessage((m) => told.push(m));
        const send = link.send.bind(link);
        link.send = (m) => {
          sent.push(m);
          send(m);
        };
        return link;
      },
    });
    await until('the hub', () => sent.some((m) => m.op === 'hub'));
    link.send({ op: 'poke', id: SIMULATOR });
    await until(
      'the simulator live',
      () => told.some((m) => m.op === 'first' && m.stage === SIMULATOR),
      LIVE_MS,
    );
    client = new Client({ name: 'ask-person-test', version: '0' });
    const args = [MAIN, 'mcp', '--device', SIMULATOR, '--allow-devices', `^${SIMULATOR}$`];
    const { APPDYNO_ALLOW_DATA_LOSS: _, ...env } = process.env as Record<string, string>;
    await client.connect(new StdioClientTransport({ command: process.execPath, args, env }));
    // its first call opens the session and starts the runner, which a question's wait is not for
    const read = await toolCaller(() => client)('read_screen', {});
    expect(read.error ? read.text : '').toBe('');
  }, LIVE_MS + 420_000);

  afterAll(async () => {
    await client.close();
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- unset where beforeAll failed
    link?.send({ op: 'quit' });
    await done;
  }, 60_000);

  beforeEach(() => {
    mkdirSync(dirname(kept()), { recursive: true });
    writeFileSync(kept(), 'mine');
  });

  /** `manage_app clear`, answered by a click on the sheet's `button` once it stands, with what the sheet was told. */
  async function answered(button: 'approvalAllow' | 'approvalDeny') {
    // the hub's room is the window the server finds: with none it would open one in front
    expect(liveMirror(SIMULATOR)?.pid).toBe(process.pid);
    const from = sent.length;
    const call = toolCaller(() => client)('manage_app', { action: 'clear', app: APP });
    await until('the question', () => sent.slice(from).some((m) => m.op === 'approval' && m.id));
    const question = sent.slice(from).find((m) => m.op === 'approval' && m.id);
    // the sheet comes on the heels of its order: a click is sent until one lands on its button
    await until('a click on the sheet', async () => {
      const heard = told.length;
      link.send({ op: 'poke', stage: SIMULATOR, clickOn: button });
      await new Promise((r) => setTimeout(r, 500));
      return told.slice(heard).some((m) => m.op === 'clicked' && m.name === button && m.found);
    });
    // what the sheet said back, which the hub's room takes to the server
    await until('the answer', () =>
      told.some((m) => m.op === 'done' && m.id === question?.id && typeof m.allow === 'boolean'),
    );
    return { r: await call, question };
  }

  it('asks with the client, what, on which device and what is lost, and Deny leaves the data', async () => {
    const { r, question } = await answered('approvalDeny');
    expect(question).toMatchObject({
      stage: SIMULATOR,
      client: 'ask-person-test',
      name: 'manage_app clear',
      doing: `Clear the data of ${APP}`,
      lost: 'All it keeps there is lost for good',
      device: expect.stringContaining(SIMULATOR) as string,
      sound: false,
    });
    expect(r.text).toMatch(
      new RegExp(
        `^PERMISSION_REQUIRED: manage_app clear on .*${SIMULATOR}.* was not allowed: its question got no yes, and nothing was done`,
      ),
    );
    expect(existsSync(kept())).toBe(true);
  }, 120_000);

  it('clears it on Allow Once', async () => {
    const { r } = await answered('approvalAllow');
    expect(r.error ? r.text : '').toBe('');
    expect(r.text).toBe(`cleared the data of ${APP}`);
    expect(existsSync(kept())).toBe(false);
  }, 120_000);
});
