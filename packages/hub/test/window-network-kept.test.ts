import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inCall, must } from '@appdyno/core';
import { captures, opsFor, ruleId } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { takeBack } from '../src/window-undo.js';
import { opened, running } from './network-running.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-kept-'));
  vi.stubEnv('APPDYNO_STATE_DIR', state);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(state, { recursive: true, force: true });
});

const mine = '"a.test/mine" status=500';
const theirs = '"a.test/theirs" status=501';

/** A window on a capture, with what an agent calls beside it and what the capture holds. */
function shown() {
  const p = running(2);
  const { serial } = p.t.device;
  const agent = (args: Record<string, unknown>) =>
    inCall({ client: 'acme-agent' }, () =>
      must(opsFor(p.t.ctx).capture_network, 'the op').handler(args),
    );
  const held = () => captures.read(serial);
  /** What the window shows of the rules, the speed and the rest. */
  const shows = (pane: Pick<typeof p, 'last'> = p) => {
    const m = pane.last() as Record<string, unknown>;
    // where nothing is kept, nothing is told of it
    const { throttle = 'full', strict = false, unmatched = 'pass' } = m;
    return { rules: rulesOf(m), throttle, strict, unmatched };
  };
  const stop = async () => {
    p.control({ name: 'networkStop' });
    await expect.poll(() => p.last().capturing).toBe(false);
  };
  const start = async () => {
    p.control({ name: 'networkStart', via: 'probe' });
    await expect.poll(() => p.last().capturing).toBe('probe');
    await expect.poll(() => p.last().entries).toBeDefined();
  };
  /** A press, and what the pane answers it. */
  const press = async (m: Record<string, unknown>) => {
    const was = p.answered();
    p.control(m);
    await expect.poll(() => p.answered() !== was && 'ok' in p.answered()).toBe(true);
    return p.answered() as { ok: boolean; text: string; undo?: number; undoes?: string };
  };
  return { ...p, serial, agent, held, shows, stop, start, press };
}
const rulesOf = (m: Record<string, unknown>) =>
  ((m.rules ?? []) as { rule: string; off?: boolean }[]).map((r) => r.rule);
const saves = (rule: string) => ({ name: 'networkRuleSave', rule });

describe('what a person set in the Network window', () => {
  it('stands past the stop, and holds again from the next Start; what an agent set goes with its capture', async () => {
    const p = shown();
    await p.agent({ action: 'mock', rules: [theirs], unmatched: 'pass' });
    await p.press(saves(mine));
    await p.press({ name: 'networkThrottle', value: '3g' });
    await p.press({ name: 'networkKeep', unmatched: 'fail' });
    await p.press({ name: 'networkKeep', strict: true });
    expect(p.held()?.rules).toEqual([theirs, mine]);
    await p.stop();
    expect(p.answered()).toEqual(expect.objectContaining({ ok: true, text: 'Capture stopped' }));
    // no second way to start is offered: the one there is does it
    expect(p.answered()).not.toHaveProperty('undo');
    const kept = { rules: [mine], throttle: '3g', strict: true, unmatched: 'fail' };
    expect(p.shows()).toEqual(kept);
    await p.start();
    expect(p.answered()).toMatchObject({ ok: true, text: 'Capture started' });
    expect(p.held()).toMatchObject(kept);
    expect(p.shows()).toEqual(kept);
    await p.network.end();
  });

  it('is in no capture an agent starts, and is there again past that one', async () => {
    const p = shown();
    await p.press(saves(mine));
    await p.press({ name: 'networkThrottle', value: '3g' });
    await p.stop();
    await p.agent({ action: 'start', via: 'probe', app: 'dev.app' });
    expect(p.held()).not.toHaveProperty('rules');
    expect(p.held()).not.toHaveProperty('throttle');
    await p.after(() => p.control({ name: 'networkRead' }), true);
    expect(p.shows()).toMatchObject({ rules: [], throttle: 'full' });
    await p.agent({ action: 'mock', rules: [theirs] });
    await p.agent({ action: 'throttle', throttle: 'edge' });
    await p.agent({ action: 'stop' });
    p.control({ name: 'networkRead' });
    await expect.poll(() => p.last().capturing).toBe(false);
    expect(p.shows()).toMatchObject({ rules: [mine], throttle: '3g' });
    await p.network.end();
  });

  it('is changed between captures as in one, and another window has it too', async () => {
    const p = shown();
    await p.stop();
    const quick = '"a.test/quick" delayMs=20';
    expect(await p.press({ ...saves(mine), turn: 4 })).toMatchObject({
      ok: true,
      text: 'Rule added',
      turn: 4,
    });
    await expect.poll(() => p.shows().rules).toEqual([mine]);
    await p.press(saves(quick));
    expect(
      await p.press({ name: 'networkRuleSwitch', id: ruleId(quick), on: false }),
    ).toMatchObject({ text: 'Rule turned off' });
    await expect.poll(() => p.shows().rules).toEqual([mine, `${quick} off`]);
    expect((p.last() as { rules?: unknown[] }).rules).toMatchObject([
      { id: ruleId(mine), hits: 0 },
      { id: ruleId(quick), off: true },
    ]);
    // one changed is in the place it had
    const other = '"a.test/mine" status=404';
    await p.press({ ...saves(other), id: ruleId(mine) });
    await expect.poll(() => p.shows().rules).toEqual([other, `${quick} off`]);
    const gone = await p.press({ name: 'networkRuleRemove', id: ruleId(other) });
    expect(gone).toMatchObject({ ok: true, undoes: 'networkRuleRemove' });
    await expect.poll(() => p.shows().rules).toEqual([`${quick} off`]);
    await takeBack(gone.undo);
    await expect.poll(() => p.shows().rules).toEqual([other, `${quick} off`]);
    await p.press({ name: 'networkThrottle', value: 'lossy' });
    await p.press({ name: 'networkThrottle', value: 'full' });
    await expect.poll(() => p.shows().throttle).toBe('full');
    // refused as a capture refuses it, and nothing of it is kept
    expect(await p.press({ ...saves('a.test nonsense=1'), turn: 5 })).toMatchObject({
      ok: false,
      turn: 5,
    });
    expect(await p.press({ name: 'networkThrottle', value: 'snail' })).toMatchObject({ ok: false });
    expect(await p.press({ name: 'networkRuleRemove', id: 'gone00' })).toMatchObject({ ok: false });
    await p.network.end();
    // the window closed and opened again, by another start of the app too, as it is on the disk
    const again = opened(p.t);
    again.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    await expect
      .poll(() => p.shows(again))
      .toMatchObject({ rules: [other, `${quick} off`], throttle: 'full' });
    await again.network.end();
  });

  it('is taken off by one press, and put back by Undo', async () => {
    const p = shown();
    await p.press(saves(mine));
    await p.press({ name: 'networkThrottle', value: '3g' });
    await p.press({ name: 'networkKeep', unmatched: 'fail' });
    await p.stop();
    const speed = await p.press({ name: 'networkDrop', throttle: true });
    expect(speed).toMatchObject({ ok: true, text: 'Full speed again', undoes: 'networkDrop' });
    await expect.poll(() => p.shows()).toMatchObject({ rules: [mine], throttle: 'full' });
    const rules = await p.press({ name: 'networkDrop', rules: true });
    expect(rules).toMatchObject({ ok: true, text: 'Rule removed' });
    await expect.poll(() => p.shows()).toMatchObject({ rules: [], unmatched: 'pass' });
    await takeBack(rules.undo);
    await expect.poll(() => p.shows()).toMatchObject({ rules: [mine], unmatched: 'fail' });
    const both = await p.press({ name: 'networkDrop', rules: true, throttle: true });
    expect(both).toMatchObject({ ok: true, text: 'Rule removed' });
    await p.start();
    expect(p.held()).not.toHaveProperty('rules');
    // taken back once a capture runs, they hold in it
    await takeBack(both.undo);
    expect(p.held()).toMatchObject({ rules: [mine], unmatched: 'fail' });
    await p.network.end();
  });

  it('is set but for a rule that cannot be, which is said and stays kept', async () => {
    const p = shown();
    const file = join(process.cwd(), `kept-${process.pid}.json`);
    writeFileSync(file, '{}');
    const answers = `"a.test/file" status=200 body=@${file}`;
    try {
      await p.press(saves(answers));
      await p.press(saves(mine));
      await p.press({ name: 'networkKeep', unmatched: 'fail' });
      await p.stop();
    } finally {
      rmSync(file, { force: true });
    }
    await p.start();
    expect(p.held()).toMatchObject({ rules: [mine], unmatched: 'fail' });
    expect(p.answered()).toMatchObject({
      ok: false,
      text: expect.stringContaining('no such file') as unknown,
    });
    await p.stop();
    expect(p.shows().rules).toHaveLength(2);
    await p.network.end();
  });

  it('has a scenario chosen between captures, which holds from Start and is taken off whole', async () => {
    const project = mkdtempSync(join(tmpdir(), 'appdyno-project-'));
    vi.spyOn(process, 'cwd').mockReturnValue(project);
    mkdirSync(join(project, 'appdyno-network'));
    const sold = 'a.test/cart status=409';
    writeFileSync(join(project, 'appdyno-network', 'sold-out.rules'), `# none left\n${sold}\n`);
    writeFileSync(
      join(project, 'appdyno-network', 'away.rules'),
      'a.test to=https://evil.example.com\n',
    );
    const p = shown();
    await p.press(saves(mine));
    await p.stop();
    const line = '"a.test/cart" status=409';
    expect(await p.press({ name: 'networkScenario', scenario: 'sold-out' })).toMatchObject({
      ok: true,
      text: 'Scenario set',
    });
    await expect
      .poll(() => p.last() as Record<string, unknown>)
      .toMatchObject({ scenario: 'sold-out', scenarios: ['away', 'sold-out'] });
    expect(p.shows().rules).toEqual([mine, line]);
    await p.start();
    expect(p.held()?.rules).toEqual([mine, line]);
    expect(p.last()).toMatchObject({ scenario: 'sold-out' });
    await p.press({ name: 'networkScenario' });
    await expect.poll(() => p.held()?.rules).toEqual([mine]);
    await p.stop();
    expect(p.shows().rules).toEqual([mine]);
    // a file of the project's is not the person's own rule: where it may send is limited, a capture running or not
    expect(await p.press({ name: 'networkScenario', scenario: 'away' })).toMatchObject({
      ok: false,
    });
    expect(p.shows().rules).toEqual([mine]);
    await p.network.end();
    rmSync(project, { recursive: true, force: true });
  });

  it('is not asked for of a capture that takes no rules', async () => {
    const p = shown();
    captures.write(p.serial, { via: 'bytes', since: 7, handle: { via: 'bytes' } });
    expect(await p.press(saves(mine))).toMatchObject({ ok: false });
    captures.remove(p.serial);
    await p.after(() => p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true }));
    expect(p.shows().rules).toEqual([]);
    await p.network.end();
  });
});

describe('a rule that sends requests to another host', () => {
  const away = '"a.test/pay" to=https://staging.example.com';
  const refused = { ok: false, text: expect.stringContaining('staging.example.com') as unknown };

  it('goes to any host where its person saved it: as a form, as text, between captures and in one', async () => {
    const p = shown();
    const form = { host: 'a.test', path: '/form', does: 'send', to: 'https://staging.example.com' };
    expect(await p.press({ name: 'networkRuleSave', form })).toMatchObject({ ok: true });
    expect(await p.press(saves(away))).toMatchObject({ ok: true, text: 'Rule added' });
    const rules = ['"a.test/form" to=https://staging.example.com', away];
    expect(p.held()?.rules).toEqual(rules);
    // switched off and on, deleted and taken back, as any rule of theirs is
    const id = ruleId(away);
    expect(await p.press({ name: 'networkRuleSwitch', id, on: false })).toMatchObject({ ok: true });
    expect(await p.press({ name: 'networkRuleSwitch', id, on: true })).toMatchObject({ ok: true });
    await takeBack((await p.press({ name: 'networkRuleRemove', id })).undo);
    expect(p.held()?.rules).toEqual(rules);
    await p.stop();
    const near = '"a.test/near" to=https://staging.example.com';
    expect(await p.press(saves(near))).toMatchObject({ ok: true });
    await p.start();
    expect(p.held()?.rules).toEqual([...rules, near]);
    await p.network.end();
  });

  it("is refused of an agent, by the person's own line too, and leaves theirs as it is", async () => {
    const p = shown();
    await p.press(saves(away));
    const id = ruleId(away);
    const calls: Record<string, unknown>[] = [
      { action: 'mock', rules: [away] },
      { action: 'mock', rules: [away], add: true },
      { action: 'mock', rule: id, rules: [`${away} delayMs=10`] },
      { action: 'mock', rule: id, rules: [`${away} off`] },
    ];
    for (const args of calls) await expect(p.agent(args)).rejects.toThrow('staging.example.com');
    expect(p.held()?.rules).toEqual([away]);
    // its own rules stand beside the person's
    await p.agent({ action: 'mock', rules: [theirs], add: true });
    expect(p.held()?.rules).toEqual([away, theirs]);
    await p.network.end();
  });

  it("is refused of a project's scenario, which no person wrote in the window", async () => {
    const project = mkdtempSync(join(tmpdir(), 'appdyno-project-'));
    vi.spyOn(process, 'cwd').mockReturnValue(project);
    mkdirSync(join(project, 'appdyno-network'));
    writeFileSync(join(project, 'appdyno-network', 'away.rules'), `${away}\n`);
    const p = shown();
    const chosen = { name: 'networkScenario', scenario: 'away' };
    expect(await p.press(chosen)).toMatchObject(refused);
    expect(p.held()?.rules ?? []).toEqual([]);
    await p.network.end();
    rmSync(project, { recursive: true, force: true });
  });
});
