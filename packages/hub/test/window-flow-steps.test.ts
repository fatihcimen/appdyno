import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { opsFor, ownReach } from '@appdyno/ops';
import { WithKeyboard } from '@appdyno/testing/fake-device.js';
import { aCase, aRecord } from '@appdyno/testing/run-records.js';
import { MOVED } from '../src/flow-words.js';
import { windowContext } from '../src/measures.js';
import { FORM_BUTTON, nextSerial, SEND, serialsFrom, setup } from './window-setup.js';

const home = mkdtempSync(join(tmpdir(), 'appdyno-window-steps-'));

vi.mock('node:os', async (real) => ({
  ...(await real<typeof import('node:os')>()),
  homedir: () => home,
}));

afterAll(() => rmSync(home, { recursive: true, force: true }));

serialsFrom(6800);

/** A run on this Mac whose one test failed at its second step, and Show the Step pressed for it. */
function failedRun(t: ReturnType<typeof setup>) {
  t.device.screen = 'sent';
  const folder = mkdtempSync(join(home, 'run-'));
  const file = join(folder, 'checkout.flow');
  writeFileSync(file, 'app dev.app\n\nlaunch\ntap text="Pay"\npress_key enter\n');
  const failure = {
    message: 'line 4, step 2: no element matches {"text":"Pay"}',
    detail: `${file}:4: step 2 failed: tap text="Pay"\nno element matches {"text":"Pay"}\nto go on from here: run_flow run from=2`,
    line: 4,
    n: 2,
    step: 'tap text="Pay"',
    code: 'NOT_FOUND',
  };
  const attempts = [{ n: 1, outcome: 'failed' as const, ms: 900, failure, evidence: {} }];
  const steps = [{ n: 1, line: 3, step: 'launch', ms: 700 }];
  const record = aRecord([aCase('checkout.flow', { file, outcome: 'failed', attempts, steps })]);
  writeFileSync(join(folder, 'run.json'), JSON.stringify(record));
  const press = (over: { run?: string; case?: number } = {}) =>
    t.flow.onWindow({
      op: 'control',
      name: 'failedStep',
      folder,
      run: record.id,
      case: 0,
      ...over,
    });
  return { folder, file, press };
}

type Row = { says: string[]; note?: string; by?: string[]; at?: number; ran?: string; ms?: number };
type Shown = {
  steps: Row[];
  end?: string;
  file?: string;
  saves?: string;
  run?: { state: string; why?: string[]; detail?: string; at?: number };
};
const shown = (t: ReturnType<typeof setup>) =>
  t.told.filter((m) => m.op === 'flow').at(-1) as unknown as Shown;

/**
 * The Flow pane's steps were the file's lines, `tap id=open_form`, ticked alike: what a person reads is each step in their
 * words, named as the screen named it, with when it was recorded and how a replay of it went.
 */
describe("a window's flow, in a person's words", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mkdirSync(join(home, 'Desktop'), { recursive: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    for (const f of readdirSync(join(home, 'Desktop'), { withFileTypes: true }))
      rmSync(join(f.parentPath, f.name));
  });

  it('says each step by what it touched, with when it was recorded', async () => {
    const t = setup();
    await t.toggle();
    await vi.advanceTimersByTimeAsync(2_000);
    await t.click(FORM_BUTTON.x, FORM_BUTTON.y);
    await t.click(SEND.x, SEND.y);
    const { steps } = shown(t);
    expect(steps.map((s) => s.says)).toEqual([
      ['Open the app'],
      ['Tap “%@”', 'Form'],
      ['Tap “%@”', 'Gönder'],
    ]);
    const at = steps.map((s) => s.at ?? -1);
    expect(at[1]).toBeGreaterThanOrEqual(2_000);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(JSON.stringify(steps)).not.toMatch(/role=|text=|\btap\b/);
    // how a replay finds each, and where Stop will save it, said before it does
    expect(steps.map((s) => s.by)).toEqual([undefined, ['by its words'], ['by its words']]);
    expect(shown(t).saves).toBe('to the Desktop');
  });

  it('stamps typing with when it was typed, not when the step after it ended it', async () => {
    const device = new WithKeyboard(nextSerial());
    device.screen = 'login';
    const t = setup(device);
    await t.toggle();
    await t.click(540, 150);
    await vi.advanceTimersByTimeAsync(2_000);
    await t.type('ada');
    // a person stops to read before the next tap, which is what writes the typing down
    await vi.advanceTimersByTimeAsync(20_000);
    await t.click(540, 150);
    const { steps } = shown(t);
    const typed = steps.findIndex((s) => s.says[0]?.startsWith('Type'));
    const at = steps.map((s) => s.at ?? -1);
    expect(typed).toBeGreaterThan(0);
    expect(at[typed]).toBeLessThan(5_000);
    expect(at[typed + 1]).toBeGreaterThanOrEqual(22_000);
  });

  it('names a step written by an id as the screen named its element', async () => {
    const device = new WithKeyboard(nextSerial());
    device.screen = 'login';
    const t = setup(device);
    await t.toggle();
    await t.click(540, 150);
    expect(t.lines().at(-1)).toBe('tap id=user');
    expect(shown(t).steps.at(-1)).toMatchObject({
      says: ['Tap “%@”', 'User'],
      by: ['by its id %@', 'user'],
    });
  });

  it('says why to look at a recording that ended on another screen than its start', async () => {
    const t = setup();
    await t.toggle();
    await t.click(FORM_BUTTON.x, FORM_BUTTON.y);
    await t.click(SEND.x, SEND.y);
    await t.toggle();
    expect(shown(t).end).toBe(MOVED);
    expect(shown(t).file).toMatch(/\.flow$/);
  });

  describe('replayed', () => {
    const ran = async (t: ReturnType<typeof setup>, file: string, from?: number) => {
      vi.useRealTimers();
      t.flow.onWindow({ op: 'control', name: 'replayFlow', file, ...(from && { from }) });
      await vi.waitFor(
        () => expect(shown(t).run?.state ?? t.notes().join()).not.toMatch(/^(running)?$/),
        { timeout: 20_000 },
      );
      return shown(t);
    };

    it("runs the file the pane shows from the app's start, each step's outcome and time told", async () => {
      const t = setup();
      await t.toggle();
      await t.click(FORM_BUTTON.x, FORM_BUTTON.y);
      await t.click(SEND.x, SEND.y);
      await t.toggle();
      const { file } = shown(t);
      // left where the recording ended: a replay starts the app again, as the recording began with it
      expect(t.device.screen).toBe('sent');
      const done = await ran(t, file ?? '');
      expect(done.run).toMatchObject({ state: 'passed' });
      expect(done.steps.map((s) => s.ran)).toEqual(['passed', 'passed', 'passed']);
      expect(done.steps.every((s) => typeof s.ms === 'number')).toBe(true);
      expect(done.steps[1]?.says).toEqual(['Tap “%@”', 'Form']);
      expect(t.device.screen).toBe('sent');
    }, 30_000);

    it('says which step failed and why, and runs none after it', async () => {
      const t = setup();
      const file = join(home, 'Desktop', 'missing.flow');
      writeFileSync(
        file,
        'app dev.app\n\nlaunch\nwait_for text="Nowhere" timeoutMs=300\ntap text="Form"\n',
      );
      const done = await ran(t, file);
      expect(done.run?.state).toBe('failed');
      // the run's own words list refs and selectors for an agent: a person reads how long it waited
      expect(done.run?.why).toEqual(['Did not show in %@ s', '0.3']);
      expect(done.steps.map((s) => s.ran)).toEqual(['passed', 'failed', undefined]);
      expect(done.steps[1]?.says).toEqual(['Wait for “%@”', 'Nowhere']);
      // and all it said, for a person to look at, its step apart: the pane goes on from there by a button, no command
      expect(done.run?.detail).toMatch(/missing\.flow:\d+/);
      expect(done.run?.detail).not.toContain('run-flow');
      expect(done.run?.at).toBe(2);
    }, 30_000);

    it('goes on from the step it failed at, on the screen it was left on', async () => {
      const t = setup();
      const file = join(home, 'Desktop', 'again.flow');
      writeFileSync(file, 'app dev.app\n\nlaunch\ntap text="Form"\ntap text="Gönder"\n');
      t.device.screen = 'form';
      const ended = vi.spyOn(t.device, 'terminate');
      const done = await ran(t, file, 3);
      expect(done.run).toMatchObject({ state: 'passed' });
      // the steps before it were not run, and are not said to have passed
      expect(done.steps.map((s) => s.ran)).toEqual([undefined, undefined, 'passed']);
      expect(ended).not.toHaveBeenCalled();
      expect(t.device.screen).toBe('sent');
    }, 30_000);

    it('shows a flow opened by File › Open… as its steps, its Replay ready, and runs nothing', async () => {
      const t = setup();
      t.device.screen = 'sent';
      const file = join(home, 'Desktop', 'opened.flow');
      writeFileSync(file, 'app dev.app\n\nlaunch\ntap text="Form"\n');
      t.flow.onWindow({ op: 'control', name: 'openFlow', file });
      const opened = shown(t);
      expect(opened).toMatchObject({ file });
      expect(opened.run).toBeUndefined();
      expect(opened.steps.map((s) => s.says)).toEqual([['Open the app'], ['Tap “%@”', 'Form']]);
      expect(t.device.screen).toBe('sent');
      await t.toggle();
      t.flow.onWindow({ op: 'control', name: 'openFlow', file });
      expect(t.notes().at(-1)).toBe('Stop the recording first');
    });

    it("shows a failed run's test at the step it failed at, and goes on from there", () => {
      const t = setup();
      const { folder, file, press } = failedRun(t);
      press();
      const failed = shown(t);
      expect(failed).toMatchObject({ file, run: { state: 'failed', at: 2 } });
      expect(failed.run?.why).toEqual(['Not on the screen']);
      expect(failed.run?.detail).toMatch(/^.*:4: step 2 failed: tap text="Pay"\nno element/);
      expect(failed.run?.detail).not.toContain('to go on from here');
      expect(failed.steps.map((s) => [s.says[0], s.ran, s.ms])).toEqual([
        ['Open the app', 'passed', 700],
        ['Tap “%@”', 'failed', undefined],
        ['Press the %@ key', undefined, undefined],
      ]);
      // nothing ran, and nothing of the run's folder changed
      expect(t.device.screen).toBe('sent');
      // one that was edited since is found by its line, where it now stands
      writeFileSync(
        file,
        'app dev.app\n\nlaunch\npress_key back\ntap text="Pay"\npress_key enter\n',
      );
      press();
      expect(shown(t).steps.map((s) => s.ran)).toEqual(['passed', undefined, 'failed', undefined]);
      expect(shown(t).run).toMatchObject({ at: 3 });
      // and one whose step is gone is shown as it is, with what became of it
      writeFileSync(file, 'app dev.app\n\nlaunch\n');
      press();
      expect(shown(t).run).toBeUndefined();
      expect(t.notes().at(-1)).toBe('This test was changed after the run: its step is gone');
      rmSync(file);
      press();
      expect(t.notes().at(-1)).toBe("This test's file is gone. Open the report to see its step.");
      writeFileSync(join(folder, 'run.json'), '{}');
      press();
      expect(t.notes().at(-1)).toBe("A later run took this one's place. Run the tests again.");
    });

    it("shows no other run's step in the place of the one pressed", () => {
      const t = setup();
      const { press } = failedRun(t);
      press({ run: 'another' });
      expect(t.notes().at(-1)).toBe("A later run took this one's place. Run the tests again.");
      press({ case: 7 });
      expect(t.notes().at(-1)).toBe("A later run took this one's place. Run the tests again.");
      expect(t.told.filter((m) => m.op === 'flow' && 'run' in m)).toEqual([]);
    });

    it('leaves a recording under way as it is when a failed step is asked for', async () => {
      const t = setup();
      const { press } = failedRun(t);
      await t.toggle();
      press();
      expect(t.notes().at(-1)).toBe('Stop the recording first');
    });

    it('opens a Maestro test as the flow it makes beside it, and as that flow from then on', () => {
      const t = setup();
      const at = join(home, 'Documents', 'suite');
      mkdirSync(join(at, 'parts'), { recursive: true });
      const file = join(at, 'login.yaml');
      writeFileSync(
        file,
        'appId: dev.app\n---\n- tapOn: Form\n- evalScript: ${1}\n- runFlow: parts/in.yaml\n',
      );
      writeFileSync(join(at, 'parts', 'in.yaml'), 'appId: dev.app\n---\n- back\n');
      t.flow.onWindow({ op: 'control', name: 'openFlow', file });
      const flow = join(at, 'login.flow');
      expect(shown(t)).toMatchObject({
        file: flow,
        steps: [
          { says: ['Tap “%@”', 'Form'] },
          { says: ['Maestro’s “%@” has no step here', 'evalScript'], note: 'A replay stops here' },
          { says: ['Press the %@ key', 'back'] },
        ],
      });
      expect(t.toasts().at(-1)).toMatchObject({
        text: 'Made login.flow from Maestro YAML: 1 to look at',
        file: flow,
      });
      expect(readdirSync(join(at, 'parts'))).toContain('_in.flow');
      // what a person wrote in it since is what opens, and none of their work is replaced
      writeFileSync(flow, 'app dev.app\n\ntap text="Mine"\n');
      t.flow.onWindow({ op: 'control', name: 'openFlow', file });
      expect(shown(t).steps.map((s) => s.says)).toEqual([['Tap “%@”', 'Mine']]);
      expect(t.toasts().at(-1)?.text).toBe('Opened login.flow, made before');
      const other = join(at, 'compose.yml');
      writeFileSync(other, 'services: {}\n');
      t.flow.onWindow({ op: 'control', name: 'openFlow', file: other });
      expect(t.notes().at(-1)).toMatch(/compose\.yml: not a Maestro flow/);
    });

    it('opens the test itself of a Maestro file that cleans up after it, not its teardown', () => {
      const t = setup();
      const at = join(home, 'Documents', 'cleans');
      mkdirSync(at, { recursive: true });
      const file = join(at, 'pay.yaml');
      writeFileSync(
        file,
        'appId: dev.app\nonFlowComplete:\n  - stopApp\n  - back\n---\n- tapOn: Form\n',
      );
      t.flow.onWindow({ op: 'control', name: 'openFlow', file });
      expect(shown(t).file).toBe(join(at, 'pay.flow'));
      expect(shown(t).steps.map((s) => s.says)).toEqual([['Tap “%@”', 'Form']]);
      expect(readdirSync(at)).toContain('_pay.teardown.flow');
    });

    it('records nothing while it runs, and runs nothing while a recording does', async () => {
      const t = setup();
      await t.toggle();
      t.flow.onWindow({ op: 'control', name: 'replayFlow', file: join(home, 'none.flow') });
      expect(t.notes().at(-1)).toBe('Stop the recording first');
    });
  });

  describe('exported', () => {
    const flowFile = () => {
      const file = join(home, 'Desktop', 'a b.flow');
      writeFileSync(file, 'app dev.app\n\nlaunch\ntap text="Form"\n');
      return file;
    };

    it("writes Maestro YAML by run_flow export's own writer, to the file chosen", async () => {
      vi.useRealTimers();
      const t = setup();
      const file = flowFile();
      // as an agent's export answers it, reaching a person's own file as the window does
      const op = opsFor(windowContext(t.ctx, t.device, ownReach(t.ctx.policy))).run_flow;
      const answer = await op?.handler(op.input.parse({ action: 'export', file }));
      const yaml = (answer?.blocks[0] as { text: string } | undefined)?.text;
      const to = join(home, 'Documents', 'chosen.yaml');
      t.flow.onWindow({ op: 'control', name: 'exportFlow', file, to });
      await vi.waitFor(() => expect(t.toasts().at(-1)?.text).toBe('Exported as chosen.yaml'));
      expect(readFileSync(to, 'utf8')).toBe(yaml);
      expect(t.toasts().at(-1)?.file).toBe(to);
      // the panel asked before it replaced one: chosen again, it is written over
      t.flow.onWindow({ op: 'control', name: 'exportFlow', file, to });
      await vi.waitFor(() => expect(t.toasts()).toHaveLength(2));
    });

    it('says why a flow it cannot read is not exported', async () => {
      vi.useRealTimers();
      const t = setup();
      const to = join(home, 'Desktop', 'none.yaml');
      t.flow.onWindow({
        op: 'control',
        name: 'exportFlow',
        file: join(home, 'Desktop', 'none.flow'),
        to,
      });
      await vi.waitFor(() => expect(t.notes().at(-1)).toMatch(/none\.flow/));
      expect(t.toasts()).toEqual([]);
      expect(existsSync(to)).toBe(false);
    });

    it('copies the line that runs it in CI, as the docs give it', () => {
      const t = setup();
      const file = flowFile();
      t.flow.onWindow({ op: 'control', name: 'copyFlowCI', file });
      const copied = t.told.find((m) => m.op === 'copyText');
      // no repository holds it: named by its own folder, quoted as a shell reads it
      expect(copied?.text).toBe("npx -y appdyno test 'a b.flow' --artifacts report");
      const ci = readFileSync(
        join(import.meta.dirname, '../../../docs/guides/flows-ci.md'),
        'utf8',
      );
      expect(ci).toContain('npx -y appdyno test flows/ --device emulator-5554 --artifacts report');
      expect(t.toasts().at(-1)?.text).toBe('Copied');
    });
  });
});
