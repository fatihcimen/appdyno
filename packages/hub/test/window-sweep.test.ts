import { describe, expect, it } from 'vitest';
import { windowSweep } from '../src/window-sweep.js';

type Answer = { ok: boolean; text: string; hint?: string };

/** The pane's sweep over a fake `call`: what it was asked, and what the window was told. */
function sweepOn(answer: (op: string) => { answer: Answer; data?: Record<string, unknown> }) {
  const told: Record<string, unknown>[] = [];
  const calls: { name: string; op: string; args: Record<string, unknown>; app?: string }[] = [];
  const held: boolean[] = [];
  const state = { recording: false, measuring: false };
  const call = (name: string, op: string, args: Record<string, unknown>, app?: string) => {
    calls.push({ name, op, args, ...(app !== undefined && { app }) });
    return Promise.resolve(answer(op));
  };
  const sweep = windowSweep(
    { platformScreen: { sizeUnit: 'dp' } },
    () => ({ tell: (m: Record<string, unknown>) => void told.push(m) }),
    call as never,
    {
      recording: () => state.recording,
      measuring: () => state.measuring,
      hold: (on) => held.push(on),
    },
  );
  return { sweep, told, calls, held, state };
}

const FOUND = {
  id: 't9cl',
  type: 'textClipped',
  rule: 'text-clipped',
  message: 'cut at the default size',
  label: 'Pay',
  x: 120,
  y: 300,
  outcome: 'failed',
  confidence: 'likely',
  class: 'wcag',
  criteria: ['1.4.4'],
  key: { kind: 'id', value: 'pay' },
  fix: { api: 'android:autoSizeTextType' },
  variant: { setting: 'text', value: '2.0' },
};

describe("the Accessibility pane's check with settings", () => {
  it('calls check_screen with the settings and the standard, holds the window audits, and tells what each setting came to', async () => {
    const t = sweepOn(() => ({
      answer: { ok: true, text: 'WCAG 2.2 AA, this screen: 1 failed' },
      data: {
        issues: [
          { ...FOUND, id: 'a1b2', variant: undefined },
          { ...FOUND, verdict: 'new' },
          { ...FOUND, id: 'c3cl', class: 'bestPractice', criteria: [] },
        ],
        truncated: true,
        sweep: {
          ran: [{ setting: 'text', value: '2.0', outcome: 'checked' }],
          restored: ['text_size: default'],
          notRestored: [],
        },
      },
    }));
    expect(
      t.sweep.onWindow({
        op: 'control',
        name: 'auditSweep',
        settings: ['text'],
        standard: 'wcag21-aa',
      }),
    ).toBe(true);
    await expect.poll(() => t.told.length).toBe(2);
    expect(t.calls).toEqual([
      {
        name: 'accessibility',
        op: 'check_screen',
        args: { check: 'accessibility', settings: ['text'], standard: 'wcag21-aa' },
      },
    ]);
    expect(t.held).toEqual([true, false]);
    expect(t.told[0]).toEqual({ op: 'answer', name: 'accessibility', sweep: 'running' });
    // only what a setting showed: the screen as it is is the pane's own audit
    expect(t.told[1]).toMatchObject({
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
        },
        { id: 'c3cl', class: 'bestPractice', guidance: 'cut at the default size' },
      ],
      names: { '1.4.4': 'Resize Text' },
      truncated: true,
    });
    // what is New or Still failing is against the app's last scan, not the window's: the pane is not told it
    expect((t.told[1]?.issues as Record<string, unknown>[]).map((f) => f.verdict)).toEqual([
      undefined,
      undefined,
    ]);
  });

  it('puts back what it could not by set_device restore, and says what came of it', async () => {
    const t = sweepOn(() => ({ answer: { ok: true, text: 'Put back text_size' } }));
    t.sweep.onWindow({ op: 'control', name: 'auditRestore' });
    await expect.poll(() => t.told.length).toBe(1);
    expect(t.calls).toEqual([{ name: '', op: 'set_device', args: { name: 'restore' }, app: '' }]);
    expect(t.told[0]).toEqual({
      op: 'answer',
      name: 'accessibility',
      restore: 'done',
      ok: true,
      text: 'Put back text_size',
    });
  });

  it('says what a sweep could not put back with each answer after it, until set_device restore puts it back', async () => {
    const back = (notRestored: string[]) => ({
      answer: { ok: true, text: 'WCAG 2.2 AA, this screen: 0 failed' },
      data: { issues: [], sweep: { ran: [], restored: [], notRestored } },
    });
    const answers = [
      back(['text_size (was default): it reads 2.0']),
      back([]),
      { answer: { ok: true, text: 'Put back text_size' } },
      back([]),
    ];
    const t = sweepOn(() => answers.shift() ?? back([]));
    const ended = async (name: 'auditSweep' | 'auditRestore') => {
      const before = t.told.length;
      t.sweep.onWindow(
        name === 'auditSweep'
          ? { op: 'control', name, settings: ['text'] }
          : { op: 'control', name },
      );
      await expect.poll(() => t.told.slice(before).some((m) => m.sweep !== 'running')).toBe(true);
      return t.told.at(-1);
    };
    const LEFT = ['text_size (was default): it reads 2.0'];
    expect(await ended('auditSweep')).toMatchObject({ sweep: 'done', notRestored: LEFT });
    expect(await ended('auditSweep')).toMatchObject({ sweep: 'done', notRestored: LEFT });
    t.state.recording = true;
    expect(await ended('auditSweep')).toMatchObject({ sweep: 'failed', notRestored: LEFT });
    t.state.recording = false;
    expect(await ended('auditRestore')).toMatchObject({ restore: 'done', ok: true });
    expect(await ended('auditSweep')).toMatchObject({ sweep: 'done', notRestored: [] });
  });

  it('changes no setting while a recording or a measure runs, and says why; a refusal of the op is told as it is', async () => {
    const t = sweepOn(() => ({
      answer: { ok: false, text: 'settings: not in this build', hint: 'Check without settings' },
    }));
    t.state.recording = true;
    t.sweep.onWindow({ op: 'control', name: 'auditSweep', settings: ['dark'] });
    expect(t.told.at(-1)).toMatchObject({
      sweep: 'failed',
      text: 'Settings are not changed while recording',
    });
    t.state.recording = false;
    t.state.measuring = true;
    t.sweep.onWindow({ op: 'control', name: 'auditSweep', settings: ['dark'] });
    expect(t.told.at(-1)).toMatchObject({
      sweep: 'failed',
      text: 'Settings are not changed while a measure runs',
    });
    expect(t.calls).toEqual([]);
    t.state.measuring = false;
    t.sweep.onWindow({ op: 'control', name: 'auditSweep', settings: ['dark'] });
    await expect.poll(() => t.told.at(-1)?.sweep).toBe('failed');
    expect(t.told.at(-1)).toMatchObject({
      ok: false,
      text: 'settings: not in this build',
      hint: 'Check without settings',
      issues: [],
    });
    expect(t.sweep.onWindow({ op: 'control', name: 'auditAgain' })).toBe(false);
  });
});
