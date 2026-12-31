import {
  a11yRule,
  baselineLine,
  sizeUnitOf,
  stoppable,
  type Device,
  type WindowControl,
} from '@appdyno/core';
import { sizeNow } from '@appdyno/ops';
import type { A11yFinding, A11yScan } from '@appdyno/protocol';
import type { WindowSession } from './controls.js';
import { findingShown, namesOf, REWRITE } from './inspect-audit.js';
import { beforeWrite, theirBaseline } from './window-baseline.js';
import type { windowSends } from './window-sends.js';
import { undoable } from './window-undo.js';

type Call = ReturnType<typeof windowSends>['call'];
type Answer = Awaited<ReturnType<Call>>['answer'];

/** What the sweep is refused with, in a person's words, which the window has in its own language too. */
export const SWEEP_SAY = {
  recording: 'Settings are not changed while recording',
  measuring: 'Settings are not changed while a measure runs',
  writeRecording: 'No baseline file is written while recording',
  writeMeasuring: 'No baseline file is written while a measure runs',
  putBack: 'The baseline file is as it was',
};

/** What `check_screen` answers of a sweep and of a baseline, as its data has them. */
type Checked = {
  issues?: A11yFinding[];
  truncated?: boolean;
  sweep?: { ran: unknown[]; restored: string[]; notRestored: string[]; stopped?: boolean };
  baseline?: A11yScan['baseline'];
};

/**
 * The Accessibility pane's check with settings: `check_screen` with `settings`, the call an agent makes, each setting
 * set, checked and put back by the op, against the baseline file the pane names. Its steps go to the pane as they come,
 * as `call` tells them; then what each setting came to, what was put back and what was not, and what a setting showed
 * that the screen as it is does not, each where it stands on the picture. What it could not put back, `set_device
 * restore` puts back, as the pane asks. The window's own audits hold meanwhile: the screens a setting makes are the
 * sweep's, never listed as the screen's. Stop ends it as an agent's cancel does: the setting under way is put back, and
 * what was checked before it is told, the rest said not tried. Being the agent's call, it is kept as the app's last
 * scan, as an agent's is: what it says New or Still failing is against that, so the pane is not told it. Update Baseline
 * writes the file from the screen shown, as `check_screen` with `accessibility_baseline` does, the person's click its
 * consent.
 */
export function windowSweep(
  device: Pick<Device, 'platformScreen' | 'hello' | 'screenNow'>,
  session: () => Pick<WindowSession, 'tell'>,
  call: Call,
  o: {
    recording(): boolean;
    measuring(): boolean;
    hold(on: boolean): void;
    /** `set_device restore`, as the Device pane's Restore All makes it. */
    restore(): Promise<Answer>;
    /** The baseline file the window's open panel chose for the app shown, if one. */
    chosen(): string | undefined;
    /** The check shown judged again against a baseline file just written. */
    judgeAgain(file: string): void;
  },
) {
  let running = false;
  /** The sweep under way's Stop. */
  let stopping: AbortController | undefined;
  /** What a sweep could not put back, until `set_device restore` puts it back: each later sweep's answer says it too. */
  let left: string[] = [];
  const tell = (m: Record<string, unknown>) =>
    session().tell({ op: 'answer', name: 'accessibility', ...m });
  const ended = (m: Record<string, unknown>) => tell({ ...m, notRestored: left });
  const standardOf = (standard: unknown) => (typeof standard === 'string' ? { standard } : {});
  /** The file the pane named, as the one chosen for the app shown: the person's own, read and written where it is. */
  const picked = (file: unknown): { path?: string; why?: string } => {
    if (typeof file !== 'string' || !file) return {};
    if (file !== o.chosen()) return { why: `${file} is not the baseline file chosen for this app` };
    try {
      return { path: theirBaseline(file) };
    } catch (e) {
      return { why: (e as Error).message };
    }
  };

  const sweep = async (settings: unknown, standard: unknown, baseline: unknown) => {
    const b = picked(baseline);
    const refused = o.recording()
      ? SWEEP_SAY.recording
      : o.measuring()
        ? SWEEP_SAY.measuring
        : b.why;
    if (refused) {
      ended({ sweep: 'failed', ok: false, text: refused });
      return;
    }
    o.hold(true);
    tell({ sweep: 'running' });
    const stop = (stopping = new AbortController());
    try {
      const args = {
        check: 'accessibility',
        settings,
        ...standardOf(standard),
        ...(b.path && { baseline: b.path }),
      };
      // a file the person picked is theirs, read where it is, as their own command line reads it
      const { answer, data } = await stoppable(stop.signal, () =>
        call('accessibility', 'check_screen', args, undefined, false, !!b.path),
      );
      const { issues = [], sweep: back, truncated } = (data ?? {}) as Checked;
      const found = issues.filter((f) => f.variant);
      const { unit } = sizeUnitOf(device);
      // the screen as it is again: a turned one's frames are of another shape, and stand nowhere on it
      const size = await sizeNow(device);
      left = [...new Set([...left, ...(back?.notRestored ?? [])])];
      ended({
        // stopped before a setting was checked, it has nothing to answer but that
        sweep: answer.ok ? 'done' : stop.signal.aborted ? 'stopped' : 'failed',
        ...answer,
        ...back,
        // the data leaves out what a rule's guidance says, which titles a finding of no criterion
        issues: found.map(({ verdict: _, ...f }) => {
          const guidance =
            f.guidance ?? (f.class === 'wcag' ? undefined : a11yRule(f.rule)?.guidance);
          const at = f.variant?.setting === 'landscape' ? undefined : size;
          return findingShown({ ...f, ...(guidance && { guidance }) }, unit, at);
        }),
        names: namesOf(found.flatMap((f) => f.criteria)),
        ...(truncated && { truncated }),
      });
    } finally {
      stopping = undefined;
      o.hold(false);
    }
  };

  const restore = async () => {
    const answer = await o.restore();
    if (answer.ok) left = [];
    tell({ restore: answer.ok ? 'done' : 'failed', ...answer });
  };

  /** The file written from the screen shown: what it put in and took out, or the refusal, as the policy's own words. */
  const update = async (file: string, standard: unknown) => {
    const b = picked(file);
    // the write audits the screen shown, which no audit does while a recording or a measure runs
    const refused = o.recording()
      ? SWEEP_SAY.writeRecording
      : o.measuring()
        ? SWEEP_SAY.writeMeasuring
        : b.why;
    if (refused) {
      tell({ baselineWrite: 'failed', ok: false, text: refused });
      return;
    }
    const args = { check: 'accessibility_baseline', baseline: b.path, ...standardOf(standard) };
    const wrote = b.path === undefined ? undefined : beforeWrite(b.path);
    // the file is the person's, written where it is
    const { answer, data } = await call('', 'check_screen', args, undefined, false, true);
    const written = (data as Checked | undefined)?.baseline;
    const back = answer.ok ? wrote?.() : undefined;
    const undo = () => {
      back?.();
      tell({ baselineWrite: 'done', ok: true, text: SWEEP_SAY.putBack });
      o.judgeAgain(file);
    };
    tell({
      baselineWrite: answer.ok ? 'done' : 'failed',
      ...answer,
      ...(answer.ok && written && { text: baselineLine(written, REWRITE) }),
      ...(back && undoable('auditBaselineUpdate', undo)),
    });
    if (answer.ok) o.judgeAgain(file);
  };

  return {
    /** What is the sweep's or a baseline's of what the window says; false: another's. */
    onWindow(m: WindowControl): boolean {
      if (m.op !== 'control') return false;
      if (m.name === 'auditSweepStop') {
        stopping?.abort();
        return true;
      }
      const work =
        m.name === 'auditSweep'
          ? () => sweep(m.settings, m.standard, m.baseline)
          : m.name === 'auditRestore'
            ? restore
            : m.name === 'auditBaselineUpdate'
              ? () => update(m.file, m.standard)
              : undefined;
      if (!work) return false;
      // one at a time: each holds the device's queue, and a sweep changes its settings
      if (running) return true;
      running = true;
      void work()
        .catch((e: unknown) =>
          ended({ sweep: 'failed', ok: false, text: e instanceof Error ? e.message : String(e) }),
        )
        .finally(() => (running = false));
      return true;
    },
  };
}
