import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { callSignal, stateDir, type Device, type SettingName } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import type { AuditIssue } from '@appdyno/protocol';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHANGED_SINCE } from '../src/window-baseline.js';
import { windowSends } from '../src/window-sends.js';
import { windowSweep } from '../src/window-sweep.js';
import { takeBack } from '../src/window-undo.js';

type Answer = { ok: boolean; text: string; hint?: string };
type Told = Record<string, unknown>;

/** The pane's sweep over a fake `call`: what it was asked, and what the window was told. */
type Answered = { answer: Answer; data?: Record<string, unknown> };

function sweepOn(
  answer: (op: string) => Answered | Promise<Answered>,
  device: Pick<Device, 'screenNow'> = {},
) {
  const told: Told[] = [];
  const calls: { name: string; op: string; args: Record<string, unknown>; theirs?: true }[] = [];
  const held: boolean[] = [];
  const judged: string[] = [];
  const state = {
    recording: false,
    measuring: false,
    restore: { ok: true, text: 'Put back text_size' },
    chosen: '/p/b.json' as string | undefined,
  };
  // `theirs`: the path is the person's, read and written where it is
  const call = (name: string, op: string, args: Record<string, unknown>, ...rest: unknown[]) => {
    calls.push({ name, op, args, ...(rest[2] === true && { theirs: true as const }) });
    return Promise.resolve(answer(op));
  };
  const sweep = windowSweep(
    {
      platformScreen: { sizeUnit: 'dp' } as never,
      hello: { screen: { w: 1000, h: 2000, density: 420 } } as never,
      ...device,
    },
    () => ({ tell: (m: Told) => void told.push(m) }),
    call as never,
    {
      recording: () => state.recording,
      measuring: () => state.measuring,
      hold: (on) => held.push(on),
      restore: () => Promise.resolve(state.restore),
      chosen: () => state.chosen,
      judgeAgain: (file) => judged.push(file),
    },
  );
  /** A control sent, and what it was told once it ended. */
  const ended = async (m: Told) => {
    const before = told.length;
    sweep.onWindow({ op: 'control', ...m } as never);
    await expect
      .poll(() => told.slice(before).some((t) => t.sweep !== 'running' && !('line' in t)))
      .toBe(true);
    return told.at(-1);
  };
  return { sweep, told, calls, held, judged, state, ended };
}

const FOUND = {
  id: 't9cl',
  type: 'textClipped',
  rule: 'text-clipped',
  message: 'cut at the default size',
  label: 'Pay',
  rect: { x: 100, y: 500, width: 300, height: 100 },
  outcome: 'failed',
  confidence: 'likely',
  class: 'wcag',
  criteria: ['1.4.4'],
  key: { kind: 'id', value: 'pay' },
  fix: { api: 'android:autoSizeTextType' },
  variant: { setting: 'text', value: '2.0' },
};

describe("the Accessibility pane's check with settings", () => {
  it('calls check_screen with the settings, the standard and the baseline, holds the window audits, and tells what each setting came to', async () => {
    const t = sweepOn(() => ({
      answer: { ok: true, text: 'WCAG 2.2 AA, this screen: 1 failed' },
      data: {
        issues: [
          { ...FOUND, id: 'a1b2', variant: undefined },
          { ...FOUND, verdict: 'new', baseline: 'new' },
          { ...FOUND, id: 'c3cl', class: 'bestPractice', criteria: [] },
          { ...FOUND, id: 'l4nd', variant: { setting: 'landscape', value: 'landscape_left' } },
        ],
        truncated: true,
        sweep: {
          ran: [{ setting: 'text', value: '2.0', outcome: 'checked' }],
          restored: ['text_size: default'],
          notRestored: [],
        },
      },
    }));
    const done = await t.ended({
      name: 'auditSweep',
      settings: ['text'],
      standard: 'wcag21-aa',
      baseline: '/p/b.json',
    });
    expect(t.calls).toEqual([
      {
        name: 'accessibility',
        op: 'check_screen',
        args: {
          check: 'accessibility',
          settings: ['text'],
          standard: 'wcag21-aa',
          baseline: '/p/b.json',
        },
        theirs: true,
      },
    ]);
    expect(t.held).toEqual([true, false]);
    expect(t.told[0]).toEqual({ op: 'answer', name: 'accessibility', sweep: 'running' });
    // only what a setting showed, each where it stands on the screen as it is: the screen as it is is the pane's own audit
    expect(done).toMatchObject({
      sweep: 'done',
      ok: true,
      ran: [{ setting: 'text', value: '2.0', outcome: 'checked' }],
      notRestored: [],
      issues: [
        {
          id: 't9cl',
          variant: 'text 2.0',
          key: 'id/pay',
          fix: 'android:autoSizeTextType',
          criteria: ['1.4.4'],
          baseline: 'new',
          rect: { x: 0.1, y: 0.25, w: 0.3, h: 0.05 },
        },
        { id: 'c3cl', class: 'bestPractice', guidance: 'cut at the default size' },
        { id: 'l4nd' },
      ],
      names: { '1.4.4': 'Resize Text' },
      truncated: true,
    });
    const issues = done?.issues as Told[];
    // what is New or Still failing is against the app's last scan, not the window's: the pane is not told it
    expect(issues.map((f) => f.verdict)).toEqual([undefined, undefined, undefined]);
    // a turned screen's frames stand nowhere on the screen as it is again
    expect(issues[2]?.rect).toBeUndefined();
  });

  it('places a finding by the screen as it stands, which was turned since the hello', async () => {
    const t = sweepOn(
      () => ({ answer: { ok: true, text: '1 failed' }, data: { issues: [FOUND] } }),
      { screenNow: () => Promise.resolve({ w: 2000, h: 1000, density: 420, rotation: 1 }) },
    );
    const done = await t.ended({ name: 'auditSweep', settings: ['text'], standard: 'wcag21-aa' });
    expect(done).toMatchObject({ issues: [{ rect: { x: 0.05, y: 0.5, w: 0.15, h: 0.1 } }] });
  });

  it('says what a sweep could not put back with each answer after it, until set_device restore puts it back', async () => {
    const back = (notRestored: string[]) => ({
      answer: { ok: true, text: 'WCAG 2.2 AA, this screen: 0 failed' },
      data: { issues: [], sweep: { ran: [], restored: [], notRestored } },
    });
    const answers = [back(['text_size (was default): it reads 2.0']), back([]), back([])];
    const t = sweepOn(() => answers.shift() ?? back([]));
    const LEFT = ['text_size (was default): it reads 2.0'];
    const sweep = { name: 'auditSweep', settings: ['text'] };
    expect(await t.ended(sweep)).toMatchObject({ sweep: 'done', notRestored: LEFT });
    expect(await t.ended(sweep)).toMatchObject({ sweep: 'done', notRestored: LEFT });
    t.state.recording = true;
    expect(await t.ended(sweep)).toMatchObject({ sweep: 'failed', notRestored: LEFT });
    t.state.recording = false;
    t.state.restore = { ok: false, text: 'text_size could not be set' };
    expect(await t.ended({ name: 'auditRestore' })).toMatchObject({ restore: 'failed', ok: false });
    expect(await t.ended(sweep)).toMatchObject({ notRestored: LEFT });
    t.state.restore = { ok: true, text: 'Put back text_size' };
    expect(await t.ended({ name: 'auditRestore' })).toEqual({
      op: 'answer',
      name: 'accessibility',
      restore: 'done',
      ok: true,
      text: 'Put back text_size',
    });
    expect(await t.ended(sweep)).toMatchObject({ sweep: 'done', notRestored: [] });
  });

  it("stops the check under way at the pane's Stop, as a client's cancel stops the call, and tells what it checked", async () => {
    // the op as it ends under a stop: the setting under it put back, what it checked answered
    const stopped = () =>
      new Promise<Answered>((resolve) => {
        const signal = callSignal();
        signal?.addEventListener('abort', () =>
          resolve({
            answer: { ok: true, text: 'WCAG 2.2 AA, this screen: 0 failed' },
            data: {
              issues: [],
              sweep: {
                ran: [
                  { setting: 'text', value: '2.0', outcome: 'checked' },
                  { setting: 'dark', value: 'on', outcome: 'failed', why: 'not tried: stopped' },
                ],
                restored: ['text_size: default'],
                notRestored: [],
                stopped: true,
              },
            },
          }),
        );
      });
    const t = sweepOn(stopped);
    // a Stop with none under way does nothing
    expect(t.sweep.onWindow({ op: 'control', name: 'auditSweepStop' } as never)).toBe(true);
    const done = t.ended({ name: 'auditSweep', settings: ['text', 'dark'] });
    await expect.poll(() => t.calls.length).toBe(1);
    t.sweep.onWindow({ op: 'control', name: 'auditSweepStop' } as never);
    expect(await done).toMatchObject({
      sweep: 'done',
      stopped: true,
      ran: [{ outcome: 'checked' }, { why: 'not tried: stopped' }],
      notRestored: [],
    });
    expect(t.held).toEqual([true, false]);
    // stopped before it checked anything, the op's refusal is told as a stop
    const t2 = sweepOn(
      () =>
        new Promise<Answered>((resolve) =>
          callSignal()?.addEventListener('abort', () =>
            resolve({ answer: { ok: false, text: 'check_screen: cancelled by the client' } }),
          ),
        ),
    );
    const early = t2.ended({ name: 'auditSweep', settings: ['text'] });
    await expect.poll(() => t2.calls.length).toBe(1);
    t2.sweep.onWindow({ op: 'control', name: 'auditSweepStop' } as never);
    expect(await early).toMatchObject({ sweep: 'stopped', ok: false });
  });

  it('writes the baseline file by check_screen with accessibility_baseline, says what it put in, and judges the check shown again', async () => {
    const t = sweepOn(() => ({
      answer: { ok: true, text: 'WCAG 2.2 AA, this screen: 1 failed' },
      data: {
        issues: [],
        baseline: {
          file: '/p/b.json',
          new: [],
          known: 0,
          waived: 0,
          fixed: [],
          expired: [],
          written: { added: ['t9cl'], removed: [] },
        },
      },
    }));
    const done = await t.ended({
      name: 'auditBaselineUpdate',
      file: '/p/b.json',
      standard: 'wcag22-aa',
    });
    expect(t.calls).toEqual([
      {
        name: '',
        op: 'check_screen',
        args: { check: 'accessibility_baseline', baseline: '/p/b.json', standard: 'wcag22-aa' },
        theirs: true,
      },
    ]);
    expect(done).toMatchObject({
      baselineWrite: 'done',
      ok: true,
      text: '/p/b.json written: 1 put in, 0 taken out; known 0; waived 0',
    });
    expect(t.judged).toEqual(['/p/b.json']);
  });

  it('changes no setting and writes no baseline while a recording or a measure runs, and says why; a refusal of the op is told as it is', async () => {
    const t = sweepOn(() => ({
      answer: {
        ok: false,
        text: '/p/b.json is outside the folders this server reads and writes in',
      },
    }));
    t.state.recording = true;
    expect(await t.ended({ name: 'auditSweep', settings: ['dark'] })).toMatchObject({
      sweep: 'failed',
      text: 'Settings are not changed while recording',
    });
    t.state.recording = false;
    t.state.measuring = true;
    expect(await t.ended({ name: 'auditSweep', settings: ['dark'] })).toMatchObject({
      text: 'Settings are not changed while a measure runs',
    });
    expect(t.calls).toEqual([]);
    // nor is a baseline file written, which audits the screen
    expect(await t.ended({ name: 'auditBaselineUpdate', file: '/p/b.json' })).toMatchObject({
      baselineWrite: 'failed',
      text: 'No baseline file is written while a measure runs',
    });
    t.state.measuring = false;
    t.state.recording = true;
    expect(await t.ended({ name: 'auditBaselineUpdate', file: '/p/b.json' })).toMatchObject({
      text: 'No baseline file is written while recording',
    });
    expect(t.calls).toEqual([]);
    t.state.recording = false;
    // only the file the window's open panel chose for the app shown, and none in appdyno's own state folder
    expect(await t.ended({ name: 'auditBaselineUpdate', file: '/q/other.json' })).toMatchObject({
      text: '/q/other.json is not the baseline file chosen for this app',
    });
    expect(
      await t.ended({ name: 'auditSweep', settings: ['dark'], baseline: '/q/other.json' }),
    ).toMatchObject({
      sweep: 'failed',
      text: '/q/other.json is not the baseline file chosen for this app',
    });
    t.state.chosen = join(stateDir(), 'appdyno-test', 'b.json');
    expect(await t.ended({ name: 'auditBaselineUpdate', file: t.state.chosen })).toMatchObject({
      text: expect.stringMatching(
        / is in appdyno's own state folder, where no baseline file is kept$/,
      ) as unknown,
    });
    t.state.chosen = '/p/b.txt';
    expect(await t.ended({ name: 'auditBaselineUpdate', file: '/p/b.txt' })).toMatchObject({
      text: '/p/b.txt: a baseline file is a .json file',
    });
    expect(t.calls).toEqual([]);
    t.state.chosen = '/p/b.json';
    expect(await t.ended({ name: 'auditBaselineUpdate', file: '/p/b.json' })).toMatchObject({
      baselineWrite: 'failed',
      ok: false,
      text: '/p/b.json is outside the folders this server reads and writes in',
    });
    expect(t.judged).toEqual([]);
    expect(t.sweep.onWindow({ op: 'control', name: 'auditAgain' })).toBe(false);
  });
});

const clip: AuditIssue = {
  type: 'textClipped',
  rule: 'text-clipped',
  message: '6 of 20 characters are not shown',
  b: [0, 100, 1080, 200],
  element: { c: 'android.widget.TextView', id: 'dev.app:id/title', t: 'Ana sayfa' },
  source: 'appdyno',
  measured: { kind: 'clip', chars: 20, hidden: 6 },
};

describe("the Accessibility pane's check with settings, by the op an agent calls", () => {
  let state: string;
  beforeEach(() => {
    state = mkdtempSync(join(tmpdir(), 'appdyno-window-sweep-'));
    vi.stubEnv('APPDYNO_STATE_DIR', state);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(state, { recursive: true, force: true });
  });

  /**
   * A device whose settings read as they were set, and whose text is cut only at the larger size. `stuck`: its text size
   * stays as it is when first put back, as a setting a sweep could not put back does.
   */
  const real = (stuck = false, onSet?: (name: SettingName, value: string) => void) => {
    const device = new FakeDevice();
    const now: Partial<Record<SettingName, string>> = { text_size: 'default' };
    let held = stuck;
    device.settings = {
      get: (name) => Promise.resolve(now[name] ?? 'none'),
      set: (name, value) => {
        if (held && name === 'text_size' && value === 'default') held = false;
        else now[name] = value;
        onSet?.(name, value);
        return Promise.resolve(undefined);
      },
    };
    device.audit = () =>
      Promise.resolve({
        engine: 'rules',
        truncated: false,
        elapsedMs: 2,
        issues: now.text_size === '2.0' ? [clip] : [],
      });
    const told: Told[] = [];
    const session = () => ({ tell: (m: Told) => void told.push(m) });
    const sends = windowSends(new ServerContext(DEFAULT_POLICY, []), device, session);
    const judged: string[] = [];
    const chosen = { file: undefined as string | undefined };
    const sweep = windowSweep(device, session, sends.call, {
      recording: () => false,
      measuring: () => false,
      hold: () => undefined,
      restore: sends.restore,
      chosen: () => chosen.file,
      judgeAgain: (file) => judged.push(file),
    });
    const ended = async (m: Told) => {
      const before = told.length;
      sweep.onWindow({ op: 'control', ...m } as never);
      await expect
        .poll(() => told.slice(before).some((t) => t.name === 'accessibility' && 'ok' in t), {
          timeout: 20_000,
        })
        .toBe(true);
      return told.filter((t) => t.name === 'accessibility' && 'ok' in t).at(-1);
    };
    return { told, now, judged, chosen, sends, sweep, ended };
  };
  /** A project's folder, outside every folder the hub reads and writes in. */
  const project = () => mkdtempSync(join(tmpdir(), 'appdyno-project-'));

  it('lists its steps as they come, then the setting, the finding it showed where it stands, and all restored', async () => {
    const t = real();
    const done = await t.ended({ name: 'auditSweep', settings: ['text'] });
    expect(t.now.text_size).toBe('default');
    const lines = t.told.filter((m) => 'line' in m).map((m) => m.line);
    expect(lines).toEqual(
      expect.arrayContaining(['Text 2.0: setting', 'Text 2.0: checking', 'Text 2.0: restored']),
    );
    expect(done).toMatchObject({
      sweep: 'done',
      ok: true,
      ran: [{ setting: 'text', value: '2.0', outcome: 'checked' }],
      notRestored: [],
    });
    // the text cut at 2.0, where it stands on the picture: the screen's other texts kept their size, for a person
    expect(
      (done?.issues as Told[] | undefined)?.find((f) => f.rule === 'clipped-at-200'),
    ).toMatchObject({
      variant: 'text 2.0',
      outcome: 'failed',
      rect: { x: 0, y: 100 / 2400, w: 1, h: 100 / 2400 },
    });
  }, 30_000);

  it("puts back the setting the pane's Stop came under, and tells what was checked before it", async () => {
    const t = real(false, (name, value) => {
      // the person stops it as the second setting is set
      if (name === 'dark_mode' && value === 'on')
        t.sweep.onWindow({ op: 'control', name: 'auditSweepStop' } as never);
    });
    const done = await t.ended({ name: 'auditSweep', settings: ['text', 'dark', 'bold'] });
    expect(t.now).toMatchObject({ text_size: 'default', dark_mode: 'none' });
    expect(done).toMatchObject({
      sweep: 'done',
      stopped: true,
      ran: [
        { setting: 'text', outcome: 'checked' },
        { setting: 'dark', why: 'stopped' },
        { setting: 'bold', why: 'not tried: stopped' },
      ],
      notRestored: [],
    });
    // the next check runs whole: the stop was that one's alone
    const again = await t.ended({ name: 'auditSweep', settings: ['text'] });
    expect(again).toMatchObject({ sweep: 'done', ran: [{ outcome: 'checked' }] });
    expect(again).not.toHaveProperty('stopped');
  }, 30_000);

  it('writes the file the person picked where it is, whole, with no write folder given; an agent naming it keeps to the hub', async () => {
    const t = real();
    const folder = project();
    try {
      const file = join(folder, '.appdyno', 'a11y-baseline.json');
      t.chosen.file = file;
      expect(await t.ended({ name: 'auditBaselineUpdate', file })).toMatchObject({
        baselineWrite: 'done',
        ok: true,
        text: expect.stringMatching(
          / written: 0 put in, 0 taken out; known 0; waived 0$/,
        ) as unknown,
      });
      expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ version: 1 });
      // by a rename beside it: nothing else is left in its folder
      expect(readdirSync(dirname(file))).toEqual(['a11y-baseline.json']);
      expect(t.judged).toEqual([file]);
      // the same path in an agent's call is outside the folders the hub was given
      const agent = await t.sends.call('', 'check_screen', {
        check: 'accessibility',
        baseline: file,
      });
      expect(agent.answer).toMatchObject({
        ok: false,
        text: expect.stringContaining(
          'outside the folders this server reads and writes in',
        ) as unknown,
      });
      // a check with settings is judged against the picked file
      const swept = await t.ended({ name: 'auditSweep', settings: ['text'], baseline: file });
      expect(swept).toMatchObject({ sweep: 'done', ok: true });
      expect(
        (swept?.issues as Told[] | undefined)?.find((f) => f.rule === 'clipped-at-200'),
      ).toMatchObject({
        baseline: 'new',
      });
      // none in appdyno's own state folder, though the hub writes in a folder of it
      const own = join(state, 'appdyno-test', 'a11y-baseline.json');
      t.chosen.file = own;
      expect(await t.ended({ name: 'auditBaselineUpdate', file: own })).toMatchObject({
        baselineWrite: 'failed',
        text: expect.stringContaining("is in appdyno's own state folder") as unknown,
      });
      expect(existsSync(own)).toBe(false);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }, 30_000);

  it('puts the baseline file back as it was before a write, or takes it away, but not one changed since', async () => {
    const t = real();
    const folder = project();
    try {
      const file = join(folder, 'a11y-baseline.json');
      t.chosen.file = file;
      const write = async () =>
        (await t.ended({ name: 'auditBaselineUpdate', file }))?.undo as number;
      const first = await write();
      expect(existsSync(file)).toBe(true);
      await takeBack(first);
      expect(existsSync(file)).toBe(false);
      const mine = '{"version": 1}\n';
      writeFileSync(file, mine);
      const second = await write();
      expect(readFileSync(file, 'utf8')).not.toBe(mine);
      await takeBack(second);
      expect(readFileSync(file, 'utf8')).toBe(mine);
      // the check shown is judged again each time the file changes
      expect(t.judged).toHaveLength(4);
      const third = await write();
      writeFileSync(file, '{"version": 1, "known": []}\n');
      await expect(takeBack(third)).rejects.toThrow(CHANGED_SINCE);
      expect(readFileSync(file, 'utf8')).toContain('"known": []');
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }, 30_000);

  it('puts back what a sweep under the picked file could not, as set_device restore does, and the Device pane reads its rows again', async () => {
    const t = real(true);
    const folder = project();
    try {
      const file = join(folder, 'a11y-baseline.json');
      writeFileSync(file, '{"version": 1}\n');
      t.chosen.file = file;
      const swept = await t.ended({ name: 'auditSweep', settings: ['text'], baseline: file });
      expect(swept).toMatchObject({
        sweep: 'done',
        notRestored: [expect.stringContaining('text_size')],
      });
      expect(t.now.text_size).toBe('2.0');
      expect(await t.ended({ name: 'auditRestore' })).toMatchObject({ restore: 'done', ok: true });
      expect(t.now.text_size).toBe('default');
      expect(t.told.some((m) => m.name === 'device' && Array.isArray(m.conditions))).toBe(true);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }, 30_000);
});
