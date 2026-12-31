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
import { grantAsInstalled, toolCaller } from './helpers.js';
import { untilWithin } from './until.js';

/**
 * The built MCP server over stdio, as a client starts it, does `manage_app clear` at once and says what it cost. Started
 * with `--ask` it asks the person first: a client that shows the question and says yes, one that says no, and one that
 * cannot ask, whose person the Mac app's window asks in a hub kept off every screen, on the simulator APPDYNO_IOS_UDID
 * names with the fixture installed. A file the fixture keeps says whether its data went. All but the window's run on the
 * Android device APPDYNO_ANDROID_SERIAL names too, where every other suite is allowed all a device can lose: the
 * fixture's data alone.
 */
const SIMULATOR = process.env.APPDYNO_IOS_UDID ?? '';
const ANDROID = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const APP = 'dev.appdyno.fixture';
const MAIN = fileURLToPath(new URL('../packages/appdyno/dist/main.js', import.meta.url));

const CLEAR = { action: 'clear', app: APP };

/** The flags are what a test gives, never the shell's. */
function ownFlags() {
  const { APPDYNO_ALLOW_DATA_LOSS: _, APPDYNO_ASK: __, ...env } = process.env;
  return env as Record<string, string>;
}

const kept = () =>
  join(
    execFileSync('xcrun', ['simctl', 'get_app_container', SIMULATOR, APP, 'data'], {
      encoding: 'utf8',
    }).trim(),
    'Documents/kept-by-a-person.txt',
  );

const inFixture = (script: string) =>
  execFileSync('adb', ['-s', ANDROID, 'shell', `run-as ${APP} sh -c '${script}'`], {
    encoding: 'utf8',
  });
/** Where the fixture's data is asked for: the file put there, and whether it still is. */
const TARGETS = [
  {
    on: '',
    device: SIMULATOR,
    virtual: true,
    keep: () => {
      mkdirSync(dirname(kept()), { recursive: true });
      writeFileSync(kept(), 'mine');
    },
    has: () => existsSync(kept()),
  },
  {
    on: ' on Android',
    device: ANDROID,
    virtual: ANDROID.startsWith('emulator-'),
    keep: () => inFixture('mkdir -p files && echo mine > files/kept-by-a-person.txt'),
    has: () => inFixture('ls files 2>/dev/null || true').includes('kept-by-a-person.txt'),
  },
];

for (const { on, device, virtual, keep, has } of TARGETS)
  describe.skipIf(!device).each(REVISIONS)(
    `what loses data${on}, over stdio, on %s`,
    (revision) => {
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
        const args = [MAIN, 'mcp', '--device', device, '--allow-devices', `^${device}$`];
        await client.connect(
          new StdioClientTransport({
            command: process.execPath,
            args: [...args, ...flags],
            env: ownFlags(),
          }),
        );
        clients.push(client);
        return toolCaller(() => client);
      }

      beforeEach(() => {
        asked.length = 0;
        keep();
      });
      afterEach(async () => {
        await Promise.all(clients.splice(0).map((c) => c.close()));
      });
      // a clear takes the fixture's permissions with its data: back as the sweep's install granted them
      afterAll(() => {
        if (device === ANDROID) grantAsInstalled(ANDROID);
      });

      it('clears it at once with nothing asked, and says that it cannot be undone', async () => {
        const r = await (await connect('decline'))('manage_app', CLEAR);
        expect(r.error ? r.text : '').toBe('');
        expect(r.text).toContain(`cleared the data of ${APP}`);
        expect(r.text).toContain(`clearing the data of ${APP} cannot be undone`);
        expect(asked).toEqual([]);
        expect(has()).toBe(false);
      }, 120_000);

      // a flag that names simulators and emulators alone keeps a phone's data, with no question
      it.runIf(!virtual)(
        'leaves it on a phone where the server was started with --allow-data-loss virtual',
        async () => {
          const r = await (
            await connect('accept', ['--allow-data-loss', 'virtual'])
          )('manage_app', CLEAR);
          expect(r.text).toMatch(/^POLICY_DENIED: manage_app clear is off on a real phone/);
          expect(asked).toEqual([]);
          expect(has()).toBe(true);
        },
        120_000,
      );

      it('leaves the data on a no, never says a person declined, and says how a person allows it ahead', async () => {
        const r = await (await connect('decline', ['--ask']))('manage_app', CLEAR);
        expect(r.error).toBe(true);
        expect(r.text).toMatch(
          new RegExp(
            `^PERMISSION_REQUIRED: manage_app clear on .*${device}.* was not allowed: its question got no yes, and nothing was done\\nhint: a client may answer no by itself, with no person shown the question; a person allows it ahead in this server's own command line: --allow-data-loss virtual`,
          ),
        );
        expect(asked).toEqual([
          expect.stringMatching(
            new RegExp(
              `^Clear the data of ${APP} on .*${device}.*\\? All it keeps there is lost for good\\.$`,
            ),
          ),
        ]);
        expect(has()).toBe(true);
      }, 120_000);

      it('clears it on the yes of the person the client asked', async () => {
        const r = await (await connect('accept', ['--ask']))('manage_app', CLEAR);
        expect(r.error ? r.text : '').toBe('');
        expect(r.text).toBe(`cleared the data of ${APP}`);
        expect(asked).toHaveLength(1);
        expect(has()).toBe(false);
      }, 120_000);

      // a phone is no virtual device, and its fixture's data is asked for under that flag as under none
      it.runIf(virtual)(
        'clears it with nothing asked on a server started with --ask --allow-data-loss virtual',
        async () => {
          const r = await (
            await connect('decline', ['--ask', '--allow-data-loss', 'virtual'])
          )('manage_app', CLEAR);
          expect(r.error ? r.text : '').toBe('');
          expect(asked).toEqual([]);
          expect(has()).toBe(false);
        },
        120_000,
      );
    },
  );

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
    const args = [MAIN, 'mcp', '--ask', '--device', SIMULATOR, '--allow-devices', `^${SIMULATOR}$`];
    await client.connect(
      new StdioClientTransport({ command: process.execPath, args, env: ownFlags() }),
    );
    // its first call opens the session and starts the runner, which a question's wait is not for
    const read = await toolCaller(() => client)('read_screen', {});
    expect(read.error ? read.text : '').toBe('');
  }, LIVE_MS + 420_000);

  afterAll(async () => {
    await client.close();
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset where beforeAll failed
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
    const call = toolCaller(() => client)('manage_app', CLEAR);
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
