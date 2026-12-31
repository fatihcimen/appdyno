import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureFolder, writeControl, type NetworkSource } from '@appdyno/core';
import { captures, ruleId, ruleLine } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { windowNetwork } from '../src/window-network.js';
import { windowSends } from '../src/window-sends.js';
import { setup } from './window-setup.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-own-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(state, { recursive: true, force: true });
});

const lines = (...l: object[]) => l.map((x) => JSON.stringify(x)).join('\n');

/**
 * A window's Network pane on an Android device whose capture is appdyno's own proxy's: its folder holds a WebSocket
 * open with three messages, a plain request, and a host whose connections passed by their host. The device's own way
 * counts bytes, and would answer a read of the proxy's handle with them.
 */
function pane() {
  const t = setup(new FakeDevice());
  const counts: NetworkSource = {
    paths: () => Promise.resolve([{ via: 'bytes', sees: 'bytes' }]),
    start: (via) => Promise.resolve({ via }),
    read: () => Promise.resolve({ entries: [{ direction: 'Received', host: 'uid 1', bytes: 9 }] }),
    stop: () => Promise.resolve({ entries: [] }),
  };
  Object.assign(t.device, { network: counts });
  const { dir, log } = captureFolder();
  writeControl(dir, { bodies: true, rules: [] });
  writeFileSync(
    log,
    lines(
      { begin: 1, at: 1_000, method: 'GET', url: 'ws://live.test/talk', kind: 'ws' },
      { msg: 1, at: 1_100, dir: 'out', type: 'text', said: '7-1' },
      { msg: 1, at: 1_200, dir: 'in', type: 'text', said: '7-1' },
      { msg: 1, at: 1_300, dir: 'in', type: 'binary', said: '7-1' },
      { at: 1_400, method: 'GET', url: 'http://a.test/x', status: 200, ms: 3, bytes: 2 },
      // a host whose app took no certificate of the capture: its connections pass, read by their host alone
      { at: 1_500, method: 'CONNECT', url: 'https://pin.test', status: 200, ms: 40, how: 'passed' },
    ),
  );
  writeFileSync(
    join(dir, 'bodies', '7-1.messages.jsonl'),
    lines(
      { at: 1_100, dir: 'out', type: 'text', bytes: 5, text: 'hello' },
      { at: 1_200, dir: 'in', type: 'text', bytes: 13, text: 'order shipped' },
      { at: 1_300, dir: 'in', type: 'binary', bytes: 3 },
    ),
  );
  captures.write(t.device.serial, {
    via: 'proxy',
    since: Date.now(),
    handle: { via: 'proxy', dir, log, port: 1, ca: join(dir, 'ca.pem') },
    proxy: '127.0.0.1:1',
    bodies: true,
  });
  const said: Record<string, unknown>[] = [];
  const asked: Record<string, unknown>[] = [];
  const sends = windowSends(t.ctx, t.device, () => ({ tell: () => undefined }), t.flow.inOrder);
  const call: typeof sends.call = (name, op, args, ...rest) => {
    asked.push(args);
    return sends.call(name, op, args, ...rest);
  };
  const network = windowNetwork(
    t.device,
    t.ctx.policy,
    () => ({ tell: (m: Record<string, unknown>) => void said.push(m) }),
    call,
    { recording: t.flow.recording, measuring: () => false, inOrder: t.flow.inOrder },
  );
  const told = (has: string) => said.filter((m) => m.op === 'network' && has in m).at(-1) ?? {};
  const control = (m: Record<string, unknown>) =>
    network.onWindow({ op: 'control', ...m } as Parameters<typeof network.onWindow>[0]);
  return { t, dir, said, asked, network, told, control };
}

describe("the Network pane on a capture by appdyno's own proxy", () => {
  it('lists it as the probe does, and takes rules and a speed on it', async () => {
    const p = pane();
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    await expect
      .poll(() => p.told('entries'))
      .toMatchObject({
        capturing: 'proxy',
        own: true,
        bodies: true,
        rules: [],
        throttle: 'full',
      });
    expect((p.told('entries').entries as { url?: string }[]).map((e) => e.url)).toEqual([
      'ws://live.test/talk',
      'http://a.test/x',
      'https://pin.test',
    ]);
    p.control({ name: 'networkRuleSave', rule: 'a.test/x status=503' });
    await expect.poll(() => (p.told('rules').rules as unknown[] | undefined)?.length).toBe(1);
    // the rule is the proxy's to take: written where it reads its rules
    const control = JSON.parse(readFileSync(join(p.dir, 'control.json'), 'utf8')) as {
      rules: { id: string }[];
    };
    expect(control.rules.map((r) => r.id)).toEqual([ruleId('a.test/x status=503')]);
    p.control({ name: 'networkThrottle', value: '3g' });
    await expect.poll(() => p.told('throttle').throttle).toBe('3g');
    // a rule that asks more than the host of one whose connections pass unread takes none of them, and is said to
    p.control({ name: 'networkRuleSave', rule: '"pin.test/v1/pay" status=503' });
    p.control({ name: 'networkRuleSave', rule: 'pin.test fail=offline' });
    await expect.poll(() => (p.told('rules').rules as unknown[] | undefined)?.length).toBe(3);
    const rules = p.told('rules').rules as { rule: string; unread?: boolean }[];
    expect(rules.map((r) => [r.rule, r.unread === true])).toEqual([
      ['"a.test/x" status=503', false],
      ['"pin.test/v1/pay" status=503', true],
      ['"pin.test" fail=offline', false],
    ]);
    await p.network.end();
  });

  it('tells the platform of a capture that ran before the pane was opened, before its requests', async () => {
    const p = pane();
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    await expect.poll(() => p.told('entries')).toMatchObject({ capturing: 'proxy' });
    const told = p.said.filter((m) => m.op === 'network');
    expect(told[0]).toMatchObject({ capturing: 'proxy', platform: 'android' });
    expect(told[0]).not.toHaveProperty('entries');
    await p.network.end();
  });

  it("answers a rule's Save by the turn it came with, and nothing else by one", async () => {
    const p = pane();
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    await expect.poll(() => p.told('entries').rules).toEqual([]);
    const answers = () => p.said.filter((m) => m.op === 'answer' && 'ok' in m);
    const after = async (m: Record<string, unknown>) => {
      const was = answers().length;
      p.control(m);
      await expect.poll(() => answers().length).toBe(was + 1);
      const { ok, turn } = answers().at(-1) ?? {};
      return { ok, turn };
    };
    const save = (turn: number, more: Record<string, unknown>) =>
      after({ name: 'networkRuleSave', turn, ...more });
    expect(await save(1, { rule: 'a.test/x status=503' })).toEqual({ ok: true, turn: 1 });
    // no rule at all, and one that is no longer there
    expect(await save(2, { rule: 'a.test/x status=none' })).toEqual({ ok: false, turn: 2 });
    expect(await save(3, { id: 'gone00', rule: 'a.test status=1' })).toMatchObject({ turn: 3 });
    for (const other of [
      { name: 'networkThrottle', value: '3g' },
      { name: 'networkKeep', strict: true },
      { name: 'networkRuleRemove', id: 'gone00' },
    ])
      expect((await after(other)).turn).toBeUndefined();
    // one that takes no rules
    captures.write(p.t.device.serial, { via: 'bytes', since: 3, handle: { via: 'bytes' } });
    expect(await save(4, { rule: 'a.test/y status=503' })).toEqual({ ok: false, turn: 4 });
    await p.network.end();
  });

  it("gives a socket's detail and its messages from the proxy's folder, its words chosen by the op", async () => {
    const p = pane();
    p.control({ name: 'networkDetail', id: 0 });
    await expect
      .poll(() => p.told('detail').detail)
      .toMatchObject({ id: 0, request: { kind: 'ws', messages: { in: 2, out: 1 } } });
    p.control({ name: 'networkMessages', id: 0 });
    await expect
      .poll(() => p.told('messages').messages)
      .toMatchObject({
        id: 0,
        matched: 3,
        kept: 3,
        list: [
          { dir: 'out', type: 'text', text: 'hello' },
          { dir: 'in', type: 'text', text: 'order shipped' },
          { dir: 'in', type: 'binary', bytes: 3 },
        ],
      });
    p.control({ name: 'networkMessages', id: 0, words: ' shipped ' });
    await expect
      .poll(() => p.told('messages').messages)
      .toMatchObject({
        matched: 1,
        kept: 3,
        words: 'shipped',
        list: [{ text: 'order shipped' }],
      });
    expect(p.asked).toContainEqual(
      expect.objectContaining({ action: 'read', id: 0, contains: 'shipped' }),
    );
    // gone from the capture: said so, as a request is
    p.control({ name: 'networkMessages', id: 9 });
    await expect
      .poll(() => p.said.filter((m) => m.op === 'answer').at(-1))
      .toMatchObject({ ok: false, text: expect.stringMatching(/no request 9/) as unknown });
  });

  it("sets a scenario of the project's in place of the one chosen before, and leaves a person's rule", async () => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'project-')));
    vi.spyOn(process, 'cwd').mockReturnValue(project);
    mkdirSync(join(project, 'appdyno-network'));
    writeFileSync(join(project, 'appdyno-network', 'slow-cdn.rules'), 'cdn.test delayMs=2000\n');
    writeFileSync(
      join(project, 'appdyno-network', 'backend-down.rules'),
      '# the API is down\napi.test fail=offline\napi.test/health status=503\n',
    );
    writeFileSync(join(project, 'appdyno-network', 'notes.txt'), 'not a scenario');
    const p = pane();
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    // each list says what scenarios there are, by name: the files' rules are the op's to read as one is chosen
    await expect.poll(() => p.told('entries').scenarios).toEqual(['backend-down', 'slow-cdn']);
    const rules = () =>
      (p.told('rules').rules as { rule: string }[] | undefined)?.map((r) => r.rule);
    const answered = () => p.said.filter((m) => m.op === 'answer').at(-1);
    p.control({ name: 'networkRuleSave', rule: 'a.test/x status=503' });
    await expect.poll(rules).toEqual([ruleLine('a.test/x status=503')]);
    p.control({ name: 'networkScenario', scenario: 'backend-down' });
    await expect
      .poll(rules)
      .toEqual(
        ['a.test/x status=503', 'api.test fail=offline', 'api.test/health status=503'].map(
          ruleLine,
        ),
      );
    await expect.poll(() => p.told('entries').scenario).toBe('backend-down');
    expect(answered()).toMatchObject({ ok: true, text: 'Scenario set' });
    // the next one takes the last one's place, as a flow's next scenario does
    p.control({ name: 'networkScenario', scenario: 'slow-cdn' });
    await expect
      .poll(rules)
      .toEqual(['a.test/x status=503', 'cdn.test delayMs=2000'].map(ruleLine));
    await expect.poll(() => p.told('entries').scenario).toBe('slow-cdn');
    // and none takes it off, the person's rule left
    p.control({ name: 'networkScenario' });
    await expect.poll(rules).toEqual([ruleLine('a.test/x status=503')]);
    await expect.poll(() => 'scenario' in p.told('entries')).toBe(false);
    expect(answered()).toMatchObject({ ok: true, text: 'Scenario taken off' });
    // one that went is said as the op says it, and nothing is set
    p.control({ name: 'networkScenario', scenario: 'gone' });
    await expect
      .poll(answered)
      .toMatchObject({ ok: false, text: expect.stringMatching(/gone\.rules/) as unknown });
    expect(rules()).toEqual([ruleLine('a.test/x status=503')]);
    await p.network.end();
  });

  it('counts a socket still open among what is under way alone, not with what ended', async () => {
    const p = pane();
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    // the window counts what it lists in flight itself, over this: with the socket in both it said 4 of 3
    await expect.poll(() => p.told('entries')).toMatchObject({ total: 2, counts: { total: 2 } });
    expect(p.told('entries').entries).toHaveLength(3);
    await p.network.end();
  });

  it('says nothing of what it asked by itself where the capture ended meanwhile, and what is wrong where it runs', async () => {
    const p = pane();
    const answers = () => p.said.filter((m) => m.op === 'answer').map((m) => m.text);
    // a stop takes the folder first, and its record once what it set on the device is back
    rmSync(p.dir, { recursive: true });
    p.control({ name: 'networkMessages', id: 0 });
    await expect.poll(() => p.asked).toContainEqual(expect.objectContaining({ id: 0 }));
    setTimeout(() => {
      captures.remove(p.t.device.serial);
    }, 600);
    await new Promise((r) => setTimeout(r, 1_200));
    expect(answers()).toEqual([]);

    const q = pane();
    rmSync(q.dir, { recursive: true });
    q.control({ name: 'networkMessages', id: 0 });
    await expect
      .poll(() => q.said.filter((m) => m.op === 'answer').map((m) => m.text), { timeout: 8_000 })
      .toEqual([expect.stringMatching(/folder is gone/)]);
  }, 15_000);

  it("says it ended as appdyno's proxy's when it stops", async () => {
    const p = pane();
    p.control({ name: 'networkStop' });
    await expect
      .poll(() => p.told('was'))
      .toMatchObject({ capturing: false, was: 'proxy', own: true });
  });
});
