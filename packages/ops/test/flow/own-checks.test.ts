import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { AppNotification, Device } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { tree } from '@appdyno/testing/fake-screens.js';
import { callerOf, CERTAIN_CONTRAST, flowHelpers, SECRET } from './harness.js';

describe('the steps a replay judges', () => {
  let dir: string;
  let device: FakeDevice;
  const { context, refusal } = flowHelpers(
    () => device,
    () => dir,
  );
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-flow-'));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    device = new FakeDevice();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  const run = (ctx: ReturnType<typeof context>, ...lines: string[]) => {
    const file = join(dir, 'flows', 'a.flow');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `app dev.app\n${lines.join('\n')}\n`);
    return callerOf(ctx)('run_flow', { action: 'run', file });
  };
  const did = (name: string) => device.calls.filter((c) => c.name === name).map((c) => c.args[0]);

  it("skips a step of the other platform, says so, and checks none of its line's needs", async () => {
    const out = await run(
      context(),
      'launch',
      'only ios visual no-such-baseline',
      'only ios open_link "app://ios"',
      'only android open_link "app://android"',
    );
    expect(did('openUrl')).toEqual(['app://android']);
    expect(out.text).toContain('2. only ios visual no-such-baseline: skipped, ios only');
    expect(out.text).toContain('passed: 4 steps');
  });

  it('fails a flow with no step for this platform: it did not pass', async () => {
    const e = await refusal(run(context(), 'only ios launch', 'only ios tap id=x'));
    expect(e.message).toContain('nothing to run on android');
    expect(device.calls.filter((c) => c.name === 'launch')).toEqual([]);
  });

  it('waits a wait step out, with no tool and nothing sent to the device', async () => {
    const out = run(context(), 'wait 1500');
    await vi.advanceTimersByTimeAsync(1_500);
    expect((await out).text).toContain('passed: 1 step');
    expect(device.calls.filter((c) => ['act', 'key', 'launch'].includes(c.name))).toEqual([]);
  });

  it('counts the elements a selector names, and fails saying how many there are', async () => {
    device.screen = 'login';
    const count = (words: string) => run(context(), `assert role=button text="Add" ${words}`);
    expect((await count('check=count equals=2')).text).toContain('passed: 1 step');
    await count('check=count min=1 max=2');
    const e = await refusal(count('check=count equals=3 timeoutMs=300'));
    expect(e.code).toBe('CHECK_FAILED');
    expect(e.message).toContain('2 elements match role=button text="Add", not 3: ');
    const few = await refusal(count('check=count min=3 timeoutMs=300'));
    expect(few.message).toContain('not at least 3');
    const none = await refusal(run(context(), 'assert id=nope check=count min=1 timeoutMs=300'));
    expect(none.message).toContain('0 elements match id=nope, not at least 1');
  });

  it('passes no count of none on a screen whose words could not be read', async () => {
    device.fixture = tree([]);
    const e = await refusal(
      run(context(), 'assert text="Error" check=count equals=0 timeoutMs=300'),
    );
    expect(e.code).toBe('CHECK_FAILED');
    expect(e.message).toContain('cannot tell that text="Error" is not on the screen');
  });

  it('waits for a count to come true, as an assert does', async () => {
    device.screen = 'home';
    setTimeout(() => (device.screen = 'login'), 1_000);
    await run(context(), 'assert role=button text="Add" check=count equals=2');
  });

  it("puts a text on the device's clipboard, and checks what it holds, a secret hidden", async () => {
    let held: string | undefined;
    device.setClipboard = (text) => Promise.resolve(void (held = text));
    device.getClipboard = () => Promise.resolve(held);
    await run(
      context(),
      'clipboard "TR33 0006"',
      'clipboard equals="TR33 0006"',
      'clipboard contains=0006',
    );
    const e = await refusal(run(context(), 'clipboard equals="other" timeoutMs=300'));
    expect(e.code).toBe('CHECK_FAILED');
    expect(e.message).toContain('the clipboard holds "TR33 0006": it is not "other"');
    held = `code ${SECRET}`;
    const hidden = await refusal(run(context([SECRET]), 'clipboard contains=nope timeoutMs=300'));
    expect(hidden.message).toContain('the clipboard holds "code •••"');
    held = undefined;
    const empty = await refusal(run(context(), 'clipboard contains=a timeoutMs=300'));
    expect(empty.message).toContain('the clipboard is empty: it has no "a"');
  });

  it('waits for the clipboard to hold what a tap is to put there', async () => {
    let held: string | undefined;
    device.getClipboard = () => Promise.resolve(held);
    setTimeout(() => (held = 'copied'), 1_000);
    await run(context(), 'clipboard equals=copied');
  });

  it("refuses a check and a read of the clipboard with the device's refusal to read it", async () => {
    const why = "Simulator's pasteboard sync puts your Mac's clipboard on this simulator's";
    device.getClipboard = () => Promise.reject(new DeviceError('UNSUPPORTED', why));
    const asked = [
      () => run(context(), 'clipboard equals=x timeoutMs=300'),
      () => callerOf(context())('set_device', { name: 'clipboard' }),
    ];
    for (const ask of asked) {
      const e = await refusal(ask());
      expect(e.code).toBe('UNSUPPORTED');
      expect(e.message).toContain(why);
      expect(e.message).not.toContain('the clipboard holds');
    }
  });

  it('waits for the app to show a notification with its words, and fails naming what it shows', async () => {
    let posted: AppNotification[] = [{ channel: 'orders', dismissed: true }];
    const asked: string[] = [];
    Object.assign(device, {
      notifications: (app: string) => {
        asked.push(app);
        return Promise.resolve({ notifications: posted, source: 'the dump' });
      },
    });
    setTimeout(() => (posted = [{ title: 'Order shipped', text: `code ${SECRET}` }]), 1_000);
    await run(context(), 'notification contains="Order shipped"');
    expect(new Set(asked)).toEqual(new Set(['dev.app']));
    const e = await refusal(run(context([SECRET]), 'notification contains=Refund timeoutMs=300'));
    expect(e.code).toBe('CHECK_FAILED');
    expect(e.message).toContain(
      'dev.app shows no notification with "Refund": it shows "Order shipped"',
    );
    // a dismissed one with those words is none it shows
    posted = [{ title: 'Refund', dismissed: true }];
    expect(
      (await refusal(run(context(), 'notification contains=Refund timeoutMs=300'))).message,
    ).toContain('it shows none');
  });

  it('refuses a notification check on a device that reads none, in its words', async () => {
    const e = await refusal(run(context(), 'notification contains=x timeoutMs=300'));
    expect(e.code).toBe('UNSUPPORTED');
    expect(e.message).toContain("this device's notifications are not read here");
  });

  it('fails an audit over its threshold of the findings its gate counts, 0 unless given, and one cut short', async () => {
    const issue = CERTAIN_CONTRAST;
    // a contrast read from pixels is likely, which gate=certain leaves out
    const likely = { ...issue, measured: { ...issue.measured, colours: 'pixels' } };
    const audit = (issues: number, truncated = false, which: object = issue) => {
      device.audit = ((o) => {
        device.calls.push({ name: 'audit', args: [o] });
        return Promise.resolve({
          engine: 'rules',
          issues: Array(issues).fill(which),
          truncated,
          elapsedMs: 1,
        });
      }) as Device['audit'];
    };
    audit(0);
    await run(context(), 'audit', 'audit types=contrast,hitRegion');
    expect(did('audit')[1]).toMatchObject({ types: ['contrast', 'hitRegion'] });
    audit(2);
    await run(context(), 'audit max=2');
    const e = await refusal(run(context(), 'audit max=1'));
    expect(e.code).toBe('CHECK_FAILED');
    // its line, which a run's verdict, JUnit and pull request text keep alone, says what it found and the threshold
    expect(e.message).toMatch(
      /\n2 findings, and this step allows 1: [0-9a-z]{4} 1\.4\.3 2:1 #999999 on #FFFFFF, no element; [0-9a-z]{4} 1\.4\.3 2:1 #999999 on #FFFFFF, no element\n/,
    );
    expect((await refusal(run(context(), 'audit gate=certain max=1'))).message).toMatch(
      /\n2 failed certain findings, and this step allows 1: [0-9a-z]{4} 1\.4\.3 2:1 #999999 on #FFFFFF, no element; [0-9a-z]{4} 1\.4\.3 2:1 #999999 on #FFFFFF, no element\n/,
    );
    audit(1, true);
    expect((await refusal(run(context(), 'audit max=5'))).message).toContain('more not shown');
    audit(2, false, likely);
    await run(context(), 'audit gate=certain');
    // with no gate the likely ones count, as every finding does
    expect((await refusal(run(context(), 'audit'))).message).toContain(
      '2 findings, and this step allows 0',
    );
    expect((await refusal(run(context(), 'audit gate=likely max=1'))).message).toContain(
      '2 failed certain or likely findings, and this step allows 1',
    );
    expect((await refusal(run(context(), 'audit gate=all'))).message).toContain(
      '2 findings, and this step allows 0',
    );
    expect((await refusal(run(context(), 'audit gate=some'))).code).toBe('INVALID_ARGUMENT');
    const bad = await refusal(run(context(), 'launch', 'audit types=colour'));
    expect(bad.code).toBe('INVALID_ARGUMENT');
    expect(device.calls.filter((c) => c.name === 'launch')).toEqual([]);
  });

  it('counts every finding where no gate is given, one only likely and one for a person among them', async () => {
    const likely = {
      ...CERTAIN_CONTRAST,
      measured: { ...CERTAIN_CONTRAST.measured, colours: 'pixels' },
    };
    // two controls of one name: whether that fails 2.4.6 is a person's to say
    const person = {
      type: 'duplicateLabel',
      rule: 'duplicate-name',
      message: 'the same name twice',
      source: 'appdyno',
    };
    device.audit = () =>
      Promise.resolve({
        engine: 'rules',
        issues: [likely, person],
        truncated: false,
        elapsedMs: 1,
      }) as ReturnType<Device['audit']>;
    const bare = await refusal(run(context(), 'audit'));
    expect(bare.code).toBe('CHECK_FAILED');
    expect(bare.message).toContain('2 findings, and this step allows 0');
    expect(bare.message).toContain('the same name twice');
    expect((await refusal(run(context(), 'audit gate=all'))).message).toContain(
      '2 findings, and this step allows 0',
    );
    await run(context(), 'audit max=2');
    expect((await refusal(run(context(), 'audit gate=likely'))).message).toContain(
      '1 failed certain or likely findings, and this step allows 0',
    );
    await run(context(), 'audit gate=certain');
  });

  it('counts only the findings new against a baseline, says what it holds, and writes it with --update-baselines alone', async () => {
    const audit = (issues: number) => {
      device.audit = () =>
        Promise.resolve({
          engine: 'rules',
          issues: Array<typeof CERTAIN_CONTRAST>(issues).fill(CERTAIN_CONTRAST),
          truncated: false,
          elapsedMs: 1,
        });
    };
    // the flow's project is the nearest folder above it with .appdyno or .git: here, its own
    const own = join(dir, 'flows', '.appdyno');
    const named = join(own, 'a11y.json');
    audit(2);
    const missing = await refusal(run(context(), 'launch', 'audit baseline=.appdyno/a11y.json'));
    expect(missing.code).toBe('NOT_FOUND');
    expect(missing.message).toContain(`no accessibility baseline ${named}`);
    expect(device.calls.filter((c) => c.name === 'launch')).toEqual([]);
    // the project's own is written only where it is there or named
    await expect(run(context([], { updateBaselines: true }), 'audit')).rejects.toThrow(
      '2 findings, and this step allows 0',
    );
    expect(existsSync(join(own, 'a11y-baseline.json'))).toBe(false);

    const wrote = await run(
      context([], { updateBaselines: true }),
      'audit baseline=.appdyno/a11y.json',
    );
    expect(wrote.text).toContain(`written: 2 put in, 0 taken out; known 2; waived 0`);
    const kept = readFileSync(named, 'utf8');
    expect(JSON.parse(kept)).toMatchObject({ version: 1, findings: [{}, {}], waivers: [] });
    const passed = await run(context(), 'audit baseline=.appdyno/a11y.json');
    expect(passed.text).toMatch(
      /1\. audit baseline=\.appdyno\/a11y\.json: \d+ ms; against \S+a11y\.json: new 0; known 2; waived 0\n/,
    );
    audit(3);
    const failed = await refusal(run(context(), 'audit baseline=.appdyno/a11y.json max=0'));
    expect(failed.code).toBe('CHECK_FAILED');
    expect(failed.message).toMatch(
      /\n1 new findings, and this step allows 0: [0-9a-z]{4,6} 1\.4\.3 2:1 #999999 on #FFFFFF, no element; against \S+: new 1; known 2; waived 0\n/,
    );
    expect(
      (await refusal(run(context(), 'audit baseline=.appdyno/a11y.json gate=certain'))).message,
    ).toContain('\n1 new failed certain findings, and this step allows 0: ');
    expect(readFileSync(named, 'utf8')).toBe(kept);
    // a waiver lets the new one through until its day, and names itself once it has run out
    const id = String(/allows 0: ([0-9a-z]{4,6}) /.exec(failed.message)?.[1]);
    const waive = (expires?: string) =>
      writeFileSync(
        named,
        JSON.stringify({
          ...(JSON.parse(kept) as object),
          waivers: [{ id, reason: 'brand colours', ...(expires && { expires }) }],
        }),
      );
    waive();
    expect((await run(context(), 'audit baseline=.appdyno/a11y.json max=0')).text).toContain(
      'new 0; known 2; waived 1\n',
    );
    waive('2020-01-31');
    const ranOut = await refusal(run(context(), 'audit baseline=.appdyno/a11y.json max=0'));
    expect(ranOut.message).toContain(`allows 0: ${id} 1.4.3`);
    expect(ranOut.message).toContain(
      `new 1; known 2; waived 0; waivers run out: ${id} (2020-01-31)\n`,
    );
    writeFileSync(named, kept);

    // the project's own, once there, is what a step naming none compares with
    copyFileSync(named, join(own, 'a11y-baseline.json'));
    audit(2);
    expect((await run(context(), 'audit')).text).toContain('new 0; known 2; waived 0');
  });
});
