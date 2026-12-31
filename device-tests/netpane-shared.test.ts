import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterAll, assert, beforeAll, describe, expect, it } from 'vitest';
import { viewerTestBinary, ViewerProcess, type ViewerMessage } from '../packages/core/src/index.js';
import { simulatorProvider } from '../packages/driver-apple/src/index.js';
import { captures, DEFAULT_POLICY, ServerContext } from '../packages/ops/src/index.js';
import { runHub } from '../packages/hub/src/index.js';
import { checkedOps } from '@appdyno/testing/calls.js';
import { endSession, opCaller, SIM_FIXTURE, toolCaller, type Call } from './helpers.js';
import { Simctl } from './workspace.js';
import { untilWithin } from './until.js';

/**
 * The Network pane and an agent on one capture, on a simulator (APPDYNO_NETPANE_SIM): the hub's real window kept off
 * every screen changes one rule by its fields while an agent, an MCP server of its own process as a client starts one,
 * adds another at the same moment. Neither change is lost, round after round, and the agent takes its rule out by its id.
 * Then the fixture asks past the most a read lists, a server here refusing one in ten: the pane counts the whole, and a
 * person who types a number, words or presses Failed in its window has the early request it holds no more come to a row
 * of the list; it names the agent's rule as its, and the agent's stop says what ended with it.
 */
const udid = process.env.APPDYNO_NETPANE_SIM ?? '';
const APP = 'dev.appdyno.fixture';
const main = join(import.meta.dirname, '../packages/appdyno/dist/main.js');
const ROUNDS = 50;
const LIVE_MS = 180_000;
const PERSON = 'w1.test/person';
/** More requests than a read lists, the most it does being 200; and the one before them, by what only its path says. */
const MANY = 250;
const FIRST = 'first-of-all';

type Found = { id: number; status: number; at: string };
/** A word the window shows, and where it stands from its top. */
type Part = { text: string; y: number; h: number };

/** When a request began, as its row says it: to the tenth of a second it was in. */
const clockOf = (at: string) => {
  const d = new Date(at);
  const two = (n: number) => String(n).padStart(2, '0');
  const time = [d.getHours(), d.getMinutes(), d.getSeconds()].map(two).join(':');
  return `${time}.${String(Math.floor(d.getMilliseconds() / 100))}`;
};

const until = untilWithin(30_000);
const quiet = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.runIf(udid)('the Network pane and an agent, changing rules at once', () => {
  const told: ViewerMessage[] = [];
  const sent: Record<string, unknown>[] = [];
  let link: ViewerProcess;
  let done: Promise<number>;
  let ctx: ServerContext;
  let ok: Call;
  let agent: Client;
  const mcp = toolCaller(() => agent);

  const poke = (m: Record<string, unknown>) => link.send({ op: 'poke', stage: udid, ...m });
  /** A real click on a control of the window, by its name: it must be found. */
  const click = async (name: string) => {
    const from = told.length;
    poke({ clickOn: name });
    await until(`a click on ${name}`, () => told.slice(from).some((m) => m.op === 'clicked'));
    expect(told.slice(from).find((m) => m.op === 'clicked')?.found, name).toBeTruthy();
    // what it opens is laid out before the next is looked for
    await quiet(300);
  };
  /** Words typed in a field of the window, by its name: one that shows none fails here, not as a search with no answer. */
  const typeIn = async (field: string, value: string) => {
    const from = told.length;
    poke({ field, value });
    const taken = () => told.slice(from).find((m) => m.op === 'clicked' && m.name === field);
    await until(`words for ${field}`, () => taken() !== undefined);
    expect(taken(), field).toMatchObject({ found: true });
  };
  /** Every word the Network window shows, and where. */
  const parts = async () => {
    const from = told.length;
    link.send({ op: 'snapshot', file: '', window: `appdynoNetwork:${udid}` });
    await until('a snapshot', () => told.slice(from).some((m) => m.op === 'snapped'));
    return (told.slice(from).find((m) => m.op === 'snapped') as unknown as { parts: Part[] }).parts;
  };
  /** A row of the window's list that says all of these, on one line. */
  const inList = async (...texts: string[]) => {
    const all = await parts();
    return all.some((p) => {
      const line = all
        .filter((o) => Math.abs(o.y + o.h / 2 - (p.y + p.h / 2)) < 4)
        .map((o) => o.text);
      return texts.every((t) => line.some((l) => l.includes(t)));
    });
  };
  const found = () => (lastTold().found as Found[] | undefined) ?? [];
  /** The rules the pane was last told of, each as its line. */
  const shown = () =>
    (
      sent.filter((m) => m.op === 'network' && m.stage === udid && Array.isArray(m.rules)).at(-1)
        ?.rules as { rule: string }[] | undefined
    )?.map((r) => r.rule) ?? [];
  /** What the pane was last told of the capture, with its requests. */
  const lastTold = () =>
    sent.filter((m) => m.op === 'network' && m.stage === udid && Array.isArray(m.entries)).at(-1) ??
    {};
  /** The window live in the hub, its Network pane shown, and a capture by the probe it started. */
  const capturing = async () => {
    const live = () => told.some((m) => m.op === 'first' && m.stage === udid);
    for (let tries = 0; !live() && tries < 18; tries++) {
      link.send({ op: 'poke', id: udid });
      await quiet(10_000);
    }
    await until('the simulator live in the hub', live, LIVE_MS);
    await ok('launch_app');
    await click('tabNetwork');
    // the pane's own window, from its summary in the Inspector, where its rules and filter stand
    await click('networkOpenWindow');
    await until('the ways it has', () =>
      sent.some((m) => m.op === 'network' && Array.isArray(m.ways)),
    );
    const from = sent.length;
    await click('networkGo');
    await until(
      'a capture by the probe',
      () => sent.slice(from).some((m) => m.op === 'network' && m.capturing === 'probe'),
      120_000,
    );
    // the device is the hub's: the agent shares it, as a second client does
    expect((await mcp('use_device', { device: udid, share: true })).error).toBe(false);
  };

  beforeAll(async () => {
    // a state of its own, which the agent's server is given too: the capture is one file both change
    process.env.APPDYNO_STATE_DIR = join(
      mkdtempSync(join(tmpdir(), 'appdyno-netshared-')),
      'state',
    );
    await new Simctl().install(udid, SIM_FIXTURE);
    const binary = await viewerTestBinary();
    ctx = new ServerContext(
      { ...DEFAULT_POLICY, devices: new RegExp(`^${udid}$`) },
      [simulatorProvider()],
      {
        mirrorCommand: [process.execPath, main, 'mirror'],
        device: udid,
        app: APP,
      },
    );
    const call = opCaller(checkedOps(ctx));
    ok = async (name, args = {}) => {
      const r = await call(name, args);
      expect(r.error ? r.text : '').toBe('');
      return r;
    };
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
    agent = new Client({ name: 'netshared-test', version: '0' });
    await agent.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [
          main,
          'mcp',
          '--device',
          udid,
          '--app',
          APP,
          '--allow-devices',
          `^${udid}$`,
          '--allow-apps',
          APP,
        ],
        env: process.env as Record<string, string>,
      }),
    );
  }, 240_000);

  afterAll(async () => {
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset where beforeAll failed
    await agent?.close();
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- as above
    link?.send({ op: 'quit' });
    await done;
    await endSession(ctx);
  }, 120_000);

  it(
    `loses neither the window's change nor the agent's in ${String(ROUNDS)} rounds`,
    async () => {
      await capturing();
      await ok('capture_network', { action: 'mock', rules: [`${PERSON} status=200`] });
      await until("the person's rule in the pane", () => shown().length === 1);
      await click('networkShowRules');
      const lost: string[] = [];
      for (let i = 1; i <= ROUNDS; i++) {
        const status = String(200 + i);
        const theirs = `w1.test/agent${String(i)} status=200`;
        await click('networkRule.0');
        await quiet(300);
        await typeIn('networkRuleStatus', status);
        await quiet(200);
        // the agent's call and the window's save leave together
        const adding = mcp('capture_network', { action: 'mock', rules: [theirs], add: true });
        await click('networkRuleSave');
        const added = await adding;
        expect(added.error, added.text).toBe(false);
        const want = [`"${PERSON}" status=${status}`, `"w1.test/agent${String(i)}" status=200`];
        const inPane = await until(`round ${String(i)} in the pane`, () =>
          want.every((l) => shown().includes(l)),
        ).then(
          () => true,
          () => false,
        );
        const kept = captures.read(udid)?.rules ?? [];
        if (!inPane || !want.every((l) => kept.includes(l)))
          lost.push(`round ${String(i)}: ${kept.join(' | ')}; the pane: ${shown().join(' | ')}`);
        // the agent takes its own out by the id its answer gave it
        const id = new RegExp(`rule (\\w{6}): "w1\\.test/agent${String(i)}"`).exec(added.text)?.[1];
        expect(id, added.text).toBeDefined();
        const out = await mcp('capture_network', { action: 'mock', rule: id, rules: [] });
        if (out.error) lost.push(`round ${String(i)}: the agent's rule was gone: ${out.text}`);
      }
      expect(lost).toEqual([]);
      expect(captures.read(udid)?.rules).toEqual([`"${PERSON}" status=${String(200 + ROUNDS)}`]);
      // the rules' button again: beside them the list has no room for when each request began
      await click('networkShowRules');
      // stopped by the op, the pane is told it ended
      const stopping = sent.length;
      await ok('capture_network', { action: 'stop' });
      await until('the pane told the capture ended', () =>
        sent.slice(stopping).some((m) => m.op === 'network' && m.capturing === false),
      );
    },
    6 * LIVE_MS,
  );

  it(
    `counts and finds past the latest the pane lists, in ${String(MANY)} requests`,
    async () => {
      let asked = 0;
      // one in ten refused, as a busy feed's server does now and then
      const web = createServer((_, res) => {
        asked++;
        res.statusCode = asked % 10 === 0 ? 500 : 200;
        res.end('{"ok":true}');
      });
      await new Promise<void>((r) => web.listen(0, '127.0.0.1', r));
      try {
        await capturing();
        const port = (web.address() as AddressInfo).port;
        const added = await mcp('capture_network', {
          action: 'mock',
          rules: ['w2.test/never status=204'],
          add: true,
        });
        expect(added.error, added.text).toBe(false);
        await ok('open_link', { url: 'appdyno-fixture://open/network' });
        const ask = async (path: string, times: number) => {
          await ok('type_text', {
            selector: { id: 'url_input' },
            text: `http://127.0.0.1:${String(port)}/${path}`,
            replace: true,
          });
          const tap = { selector: { id: 'fetch' }, read: 'none' };
          for (let i = 0; i < times; i++) await ok('tap_screen', tap);
        };
        await ask(FIRST, 1);
        await ask('feed', MANY);
        const whole = () => lastTold().counts as { total: number; failed: number } | undefined;
        await until(
          `the whole of ${String(MANY + 1)} counted`,
          () => (whole()?.total ?? 0) > MANY,
          60_000,
        );
        const failed = Math.floor(asked / 10);
        expect(whole()).toMatchObject({ total: asked, failed });
        expect(lastTold().entries).toHaveLength(200);
        // the person's rule of the capture before is back with this one, and is no one else's; who made the other, by the
        // name the agent's client gave itself; nothing of the window's capture
        const rules = lastTold().rules as { rule: string; by?: string }[];
        expect(rules.map((r) => [r.rule, r.by])).toEqual([
          [`"${PERSON}" status=${String(200 + ROUNDS)}`, undefined],
          ['"w2.test/never" status=204', 'netshared-test'],
        ]);
        expect(lastTold()).not.toHaveProperty('by');
        const latest = lastTold().entries as Found[];
        expect(latest.some((e) => e.id === 12)).toBe(false);
        // request 12, of the start of the run, found by the op as a person types its number, and its row in their list
        await typeIn('networkFilter', '#12');
        await until('request 12 found', () => found().some((e) => e.id === 12));
        const twelfth = found().find((e) => e.id === 12);
        assert(twelfth);
        await until('the row of request 12', () => inList('/feed', clockOf(twelfth.at)));
        // words only the first one's address has
        await typeIn('networkFilter', FIRST);
        await until(`${FIRST} found`, () => found().length === 1 && lastTold().matched === 1);
        await until(`the row of ${FIRST}`, () => inList(`/${FIRST}`, 'GET', '200'));
        expect((await parts()).map((p) => p.text)).toContain(`1 of ${String(asked)} match`);
        // and all that failed, the earliest among them
        await typeIn('networkFilter', '');
        // its row in the sidebar, which stands at the size the window opens at
        await click('networkSource.networkFailed');
        await until('what failed found', () => lastTold().matched === failed);
        expect(found().length).toBe(failed);
        expect(found().every((e) => e.status === 500)).toBe(true);
        await until('how many failed, in the window', async () =>
          (await parts()).some((p) => p.text === `${String(failed)} of ${String(asked)} match`),
        );
        const [earliest] = found().sort((a, b) => a.id - b.id);
        assert(earliest);
        expect(earliest.id).toBeLessThan(Math.min(...latest.map((e) => e.id)));
        const began = clockOf(earliest.at);
        await until('the row of the first that failed', () => inList('/feed', '500', began));
        // opened, its card says when it began, to the second: beside it the list has no room for that column
        poke({ request: String(earliest.id) });
        await until('the card of the first that failed', () => inList('500 ', began.slice(0, 8)));
        poke({ request: '' });
        await click('networkSource.networkAll');
        const stopped = await mcp('capture_network', { action: 'stop' });
        expect(stopped.text.split('\n')[0]).toBe('stopped; 2 rules ended with it');
      } finally {
        web.close();
      }
    },
    4 * LIVE_MS,
  );
});
