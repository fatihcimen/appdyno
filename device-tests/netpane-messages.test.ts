import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { viewerTestBinary, ViewerProcess, type ViewerMessage } from '../packages/core/src/index.js';
import { DEFAULT_POLICY, ServerContext } from '../packages/ops/src/index.js';
import { runHub } from '../packages/hub/src/index.js';
import { checkedOps } from '@appdyno/testing/calls.js';
import { opCaller, SIM_FIXTURE, type Call } from './helpers.js';
import { screenNow, screenSays, talkServer } from './net-servers.js';
import { androidProvider, Simctl, simulatorProvider } from './workspace.js';
import { untilWithin } from './until.js';

/**
 * A WebSocket's messages in the Network pane and a CA trusted and taken back in the Device pane, in the hub's real
 * window kept off every screen, on the simulator or emulator APPDYNO_MESSAGES_DEVICE names: by the probe on a
 * simulator, by appdyno's own proxy on an emulator, whose own CA the pane then trusts. A picture of each state goes
 * into the folder APPDYNO_MESSAGES_SHOTS names, with every word it shows beside it. The certificate changes what the
 * device trusts, so it is put on only where APPDYNO_CERT_DEVICE names the same device. The window is the test build's,
 * which alone takes a file as a panel would give it.
 */
const device = process.env.APPDYNO_MESSAGES_DEVICE ?? '';
const shots = process.env.APPDYNO_MESSAGES_SHOTS ?? '';
const trusts = process.env.APPDYNO_CERT_DEVICE === device;
const android = device.startsWith('emulator-');
const APP = 'dev.appdyno.fixture';
const main = join(import.meta.dirname, '../packages/appdyno/dist/main.js');
const LIVE_MS = 180_000;
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-messages-pane-')));

const until = untilWithin(60_000);
const quiet = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Said = { list?: { dir: string; text?: string }[]; words?: string };

describe.runIf(device && shots)("a socket's messages and a CA, in the hub's window", () => {
  const told: ViewerMessage[] = [];
  const sent: Record<string, unknown>[] = [];
  let link: ViewerProcess;
  let done: Promise<number>;
  let ctx: ServerContext;
  let call: Call;
  let web: Awaited<ReturnType<typeof talkServer>>;
  const ok: Call = async (name, args = {}) => {
    const r = await call(name, args);
    expect(r.error ? r.text : '').toBe('');
    return r;
  };
  const poke = (m: Record<string, unknown>) => link.send({ op: 'poke', stage: device, ...m });
  /** A real click on a control of the window, or of a sheet on it, by its name. */
  const click = async (name: string) => {
    const from = told.length;
    poke({ clickOn: name });
    const answer = () => told.slice(from).find((m) => m.op === 'clicked' && m.name === name);
    await until(`a click on ${name}`, () => answer() !== undefined);
    expect(answer(), name).toMatchObject({ found: true });
    await quiet(500);
  };
  const toPane = (op: string, more: (m: Record<string, unknown>) => boolean) =>
    sent.filter((m) => m.op === op && m.stage === device && more(m));
  const messages = () => toPane('network', (m) => !!m.messages).map((m) => m.messages as Said);
  const answered = (more: (m: Record<string, unknown>) => boolean) =>
    toPane('answer', (m) => m.name === 'device' && more(m));
  /** The Network window, or the device's, and every word it shows, as `<state>-<platform>`. */
  const looked = async (state: string, network = true) => {
    await quiet(1_500);
    const file = join(shots, `${state}-${android ? 'android' : 'ios'}.png`);
    const from = told.length;
    link.send({
      op: 'snapshot',
      file,
      ...(network && { window: `appdynoNetwork:${device}` }),
    });
    await until('a picture', () => told.slice(from).some((m) => m.op === 'snapped'));
    const snapped = told.slice(from).find((m) => m.op === 'snapped') as unknown as {
      ok: boolean;
      parts: unknown;
    };
    expect(snapped.ok).toBe(true);
    writeFileSync(file.replace('.png', '.json'), JSON.stringify(snapped.parts));
  };

  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    process.env.APPDYNO_STATE_DIR = join(dir, 'state');
    web = await talkServer();
    if (!android) await new Simctl().install(device, SIM_FIXTURE);
    const binary = await viewerTestBinary();
    ctx = new ServerContext(
      { ...DEFAULT_POLICY, devices: new RegExp(`^${device}$`) },
      [android ? androidProvider() : simulatorProvider()],
      { mirrorCommand: [process.execPath, main, 'mirror'], device, app: APP },
    );
    call = opCaller(checkedOps(ctx));
    done = runHub(ctx, {
      focus: false,
      behind: true,
      log: () => undefined,
      viewer: () => {
        link = new ViewerProcess(binary, ['--hub', '--behind']);
        link.onMessage((m) => told.push(m));
        const tell = link.send.bind(link);
        link.send = (m) => {
          sent.push(m);
          tell(m);
        };
        return link;
      },
    });
  }, 300_000);

  afterAll(async () => {
    await call('capture_network', { action: 'stop' }).catch(() => undefined);
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- unset where beforeAll failed
    link?.send({ op: 'quit' });
    await done;
    web.close();
    ctx.close();
  }, 120_000);

  it(
    "shows a socket's messages as they come, sought by the op, and trusts a CA and takes it back with its badge",
    async () => {
      const live = () => told.some((m) => m.op === 'first' && m.stage === device);
      for (let tries = 0; !live() && tries < 18; tries++) {
        link.send({ op: 'poke', id: device });
        await quiet(10_000);
      }
      await until('the device live in the hub', live, LIVE_MS);
      await ok('launch_app');
      // a simulator's app by the probe; an emulator's through appdyno's own proxy, which takes every app's
      await ok('capture_network', {
        action: 'start',
        via: android ? 'proxy' : 'probe',
        app: APP,
        bodies: true,
      });
      await click('tabNetwork');
      await click('networkOpenWindow');
      const url = `http://${android ? '10.0.2.2' : '127.0.0.1'}:${String(web.port)}/talk`;
      expect((await screenSays(ok, url, 'socket', /socket got 2: bytes/)).said).toBe(
        'socket got 2: bytes',
      );
      web.say('order 42 shipped');
      await screenNow(ok, /socket got 3: order 42 shipped/);
      await until('the socket listed', () =>
        toPane('network', (m) => Array.isArray(m.entries)).some((m) =>
          (m.entries as { kind?: string }[]).some((e) => e.kind === 'ws'),
        ),
      );
      if (android)
        expect(toPane('network', (m) => m.own === true).length, 'own').toBeGreaterThan(0);
      const from = told.length;
      poke({ row: 'GET /talk' });
      await until('the row chosen', () => told.slice(from).some((m) => m.op === 'clicked'));
      const said = (text: string) => () =>
        messages().some((m) => !m.words && m.list?.some((x) => x.text === text));
      await until('its messages in the tab', said('order 42 shipped'));
      // each way as it happened, the echo's order against the app's own the network's to choose
      expect(
        messages()
          .at(-1)
          ?.list?.map((m) => `${m.dir} ${m.text ?? ''}`)
          .sort(),
      ).toEqual(['in ', 'in hello', 'in order 42 shipped', 'out ', 'out hello']);
      await looked('messages');
      // one that comes while the tab shows is read again, as its row counts it
      web.say('order 43 late');
      await screenNow(ok, /socket got 4: order 43 late/);
      await until('the tab following', said('order 43 late'), 30_000);
      await looked('messages-follow');
      poke({ field: 'networkMessagesFind', value: 'shipped' });
      await until('what the op found', () =>
        messages().some((m) => m.words === 'shipped' && m.list?.length === 1),
      );
      await looked('messages-search');
      poke({ field: 'networkMessagesFind', value: '' });

      if (!trusts) return;
      const pem = join(dir, 'proxy-ca.pem');
      // prettier-ignore
      execFileSync('/usr/bin/openssl', ['req', '-x509', '-new', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(dir, 'proxy-ca.key'), '-out', pem, '-days', '2', '-subj', '/CN=Look Proxy CA/O=appdyno test', '-addext', 'basicConstraints=critical,CA:TRUE'], { stdio: 'ignore' });
      await click('tabDevice');
      await until('the certificate row', () => answered((m) => !!m.certificate).length > 0);
      const asking = sent.length;
      // a file a person picks, anywhere on this Mac; on an emulator, the capture's own CA by its button
      if (android) await click('certificateCapture');
      else poke({ condition: 'certificate', value: pem });
      await until('the certificate read', () =>
        sent.slice(asking).some((m) => m.op === 'answer' && !!m.ca),
      );
      const ca = sent.slice(asking).find((m) => m.op === 'answer' && !!m.ca)?.ca as {
        sha256: string;
      };
      if (!android) expect(ca.sha256).toBe(new X509Certificate(readFileSync(pem)).fingerprint256);
      await looked('certificate-asks', false);
      await click('certificateTrust');
      await until(
        'the certificate trusted',
        () =>
          answered((m) => m.ok === true && !!(m.certificate as { held?: unknown }).held).length > 0,
        120_000,
      );
      expect((await ok('set_device', { name: 'certificate' })).text).toContain(ca.sha256);
      await looked('certificate-held', false);
      const back = sent.length;
      await click('certificateBack');
      await until(
        'the certificate taken back',
        () =>
          sent
            .slice(back)
            .some(
              (m) =>
                m.op === 'answer' &&
                m.ok === true &&
                !(m.certificate as { held?: unknown } | undefined)?.held,
            ),
        120_000,
      );
      expect((await ok('set_device', { name: 'certificate' })).text).toBe(
        'certificate: none put on this device by appdyno',
      );
      await looked('certificate-back', false);
    },
    6 * LIVE_MS,
  );

  it.runIf(android)(
    "starts the probe from the pane's own Start on an emulator, lists the app's requests and the rule that took one",
    async () => {
      await call('capture_network', { action: 'stop' });
      await ok('launch_app');
      await click('tabNetwork');
      await click('networkOpenWindow');
      // what lists requests stands first, so Start is the probe's
      await until('the probe offered first', () =>
        toPane('network', (m) => Array.isArray(m.ways)).some(
          (m) => (m.ways as string[])[0] === 'probe' && m.platform === 'android',
        ),
      );
      await looked('probe-card');
      await click('networkGo');
      await until(
        'a capture by the probe',
        () => toPane('network', (m) => m.capturing === 'probe').length > 0,
        120_000,
      );
      const base = `http://10.0.2.2:${String(web.port)}`;
      await ok('capture_network', {
        action: 'mock',
        // an answer the platform's client reads as one: it throws on a 4xx
        rules: [`"10.0.2.2:${String(web.port)}/ruled" status=200 body=ruled`],
      });
      // the server's answer is 11 bytes, the rule's 5: the line the screen held before is neither
      expect((await screenSays(ok, `${base}/plain`, 'fetch', /fetched 200 11\b/)).said).toBe(
        'fetched 200 11',
      );
      expect((await screenSays(ok, `${base}/ruled`, 'fetch', /fetched 200 5\b/)).said).toBe(
        'fetched 200 5',
      );
      type Listed = { url?: string; status?: number; how?: string };
      const listed = () =>
        toPane('network', (m) => Array.isArray(m.entries)).flatMap((m) => m.entries as Listed[]);
      await until("both in the pane, the rule's by its doing", () =>
        listed().some((e) => e.url === `${base}/ruled` && e.how === 'mocked'),
      );
      expect(listed().some((e) => e.url === `${base}/plain` && e.status === 200)).toBe(true);
      expect(
        toPane('network', (m) => Array.isArray(m.rules)).at(-1)?.rules as { hits: number }[],
      ).toEqual([expect.objectContaining({ hits: 1 })]);
      await looked('probe-list');
      await ok('capture_network', { action: 'stop' });
    },
    3 * LIVE_MS,
  );
});
