import { a11yRule, sizeUnitOf, type WindowControl } from '@appdyno/core';
import type { A11yFinding } from '@appdyno/protocol';
import type { WindowSession } from './controls.js';
import { findingShown, namesOf } from './inspect-audit.js';
import type { windowSends } from './window-sends.js';

type Call = ReturnType<typeof windowSends>['call'];

/** What the sweep is refused with, in a person's words, which the window has in its own language too. */
export const SWEEP_SAY = {
  recording: 'Settings are not changed while recording',
  measuring: 'Settings are not changed while a measure runs',
};

/** What `check_screen` answers of a sweep, as its data has it: each finding's place is its middle, not its frame. */
type Swept = {
  issues?: A11yFinding[];
  truncated?: boolean;
  sweep?: { ran: unknown[]; restored: string[]; notRestored: string[] };
};

/**
 * The Accessibility pane's check with settings: `check_screen` with `settings`, the call an agent makes, each setting
 * set, checked and put back by the op. Its steps go to the pane as they come, as `call` tells them; then what each
 * setting came to, what was put back and what was not, and what a setting showed that the screen as it is does not.
 * What it could not put back, `set_device restore` puts back, as the pane asks. The window's own audits hold meanwhile:
 * the screens a setting makes are the sweep's, never listed as the screen's. Being the agent's call, it is kept as the
 * app's last scan, as an agent's is: what it says New or Still failing is against that, so the pane is not told it.
 */
export function windowSweep(
  /** What names a finding's size: dp or pt. */
  device: Parameters<typeof sizeUnitOf>[0],
  session: () => Pick<WindowSession, 'tell'>,
  call: Call,
  o: { recording(): boolean; measuring(): boolean; hold(on: boolean): void },
) {
  let running = false;
  /** What a sweep could not put back, until `set_device restore` puts it back: each later sweep's answer says it too. */
  let left: string[] = [];
  const tell = (m: Record<string, unknown>) =>
    session().tell({ op: 'answer', name: 'accessibility', ...m });
  const ended = (m: Record<string, unknown>) => tell({ ...m, notRestored: left });

  const sweep = async (settings: unknown, standard: unknown) => {
    const refused = o.recording() ? SWEEP_SAY.recording : o.measuring() && SWEEP_SAY.measuring;
    if (refused) {
      ended({ sweep: 'failed', ok: false, text: refused });
      return;
    }
    running = true;
    o.hold(true);
    tell({ sweep: 'running' });
    try {
      const args = { check: 'accessibility', settings, ...(standard ? { standard } : {}) };
      const { answer, data } = await call('accessibility', 'check_screen', args);
      const { issues = [], sweep: back, truncated } = (data ?? {}) as Swept;
      const found = issues.filter((f) => f.variant);
      const { unit } = sizeUnitOf(device);
      left = [...new Set([...left, ...(back?.notRestored ?? [])])];
      ended({
        sweep: answer.ok ? 'done' : 'failed',
        ...answer,
        ...back,
        // the data leaves out what a rule's guidance says, which titles a finding of no criterion
        issues: found.map(({ verdict: _, ...f }) => {
          const guidance =
            f.guidance ?? (f.class === 'wcag' ? undefined : a11yRule(f.rule)?.guidance);
          return findingShown({ ...f, ...(guidance && { guidance }) }, unit, undefined);
        }),
        names: namesOf(found.flatMap((f) => f.criteria)),
        ...(truncated && { truncated }),
      });
    } finally {
      running = false;
      o.hold(false);
    }
  };

  const restore = async () => {
    // no progress to the pane, whose button would stand again before the answer
    const { answer } = await call('', 'set_device', { name: 'restore' }, '');
    if (answer.ok) left = [];
    tell({ restore: answer.ok ? 'done' : 'failed', ...answer });
  };

  return {
    /** What is the sweep's of what the window says; false: another's. */
    onWindow(m: WindowControl): boolean {
      if (m.op !== 'control' || (m.name !== 'auditSweep' && m.name !== 'auditRestore'))
        return false;
      if (running) return true;
      const work = m.name === 'auditSweep' ? sweep(m.settings, m.standard) : restore();
      void work.catch((e: unknown) =>
        ended({ sweep: 'failed', ok: false, text: e instanceof Error ? e.message : String(e) }),
      );
      return true;
    },
  };
}
