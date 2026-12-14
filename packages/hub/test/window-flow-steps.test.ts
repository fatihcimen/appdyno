import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WithKeyboard } from '@appdyno/testing/fake-device.js';
import { MOVED } from '../src/flow-words.js';
import { FORM_BUTTON, nextSerial, SEND, serialsFrom, setup } from './window-setup.js';

const home = mkdtempSync(join(tmpdir(), 'appdyno-window-steps-'));

vi.mock('node:os', async (real) => ({
  ...(await real<typeof import('node:os')>()),
  homedir: () => home,
}));

afterAll(() => rmSync(home, { recursive: true, force: true }));

serialsFrom(6800);

type Row = { says: string[]; note?: string; by?: string[]; at?: number; ran?: string; ms?: number };
type Shown = {
  steps: Row[];
  end?: string;
  file?: string;
  saves?: string;
  run?: { state: string; why?: string[]; detail?: string };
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
    const ran = async (t: ReturnType<typeof setup>, file: string) => {
      vi.useRealTimers();
      t.flow.onWindow({ op: 'control', name: 'replayFlow', file });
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
      // and all it said, for a person to look at: where in the file, and how to go on from there
      expect(done.run?.detail).toMatch(/missing\.flow:\d+/);
      expect(done.run?.detail).toContain('--from 2');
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

    it('records nothing while it runs, and runs nothing while a recording does', async () => {
      const t = setup();
      await t.toggle();
      t.flow.onWindow({ op: 'control', name: 'replayFlow', file: join(home, 'none.flow') });
      expect(t.notes().at(-1)).toBe('Stop the recording first');
    });
  });
});
