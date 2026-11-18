import { onLine, UNCHANGED, type Screen, type ScreenDiff } from '@appdyno/core';
import { SETTLE_DEFAULT, type ActResult } from '@appdyno/protocol';
import type { ActionOut } from './schemas.js';

export type Clean = (s: string) => string;

const MAYBE_MOVING = 'the screen may still be changing';

/** `earlier`: the diff shown, from the last answer, has a change the screen had before the action. */
export const noChange = (ms: number, watchedMs?: number, earlier = false) =>
  `no change seen in ${ms} ms${watchedMs ? `, and no system alert in ${(watchedMs / 1000).toFixed(1)} s` : ''}${earlier ? ' after the action: the screen changed before it' : ''}; if a slow reaction is expected, use check_element with timeoutMs`;
export const differs = (d: ScreenDiff) => d.added.length + d.removed.length + d.changed.length > 0;

/** What is known to keep a screen busy: the agent's own reasons, the wait its settle took, a spinner on the screen. */
export function busyReasons(r: ActResult | undefined, screen: Screen): string[] {
  const spinner = screen.list.find((e) => /progress|spinner|activity.?indicator/i.test(e.role));
  return [
    ...(r?.settle?.quietMs && r.settle.quietMs > SETTLE_DEFAULT.quietMs
      ? [`the device is loaded (quiet window stretched to ${r.settle.quietMs} ms)`]
      : []),
    ...(r?.animationWaitMs ? [`the app's animations ran ${Math.round(r.animationWaitMs)} ms`] : []),
    ...(spinner
      ? [`a progress indicator is showing${spinner.label ? ` (${onLine(spinner.label)})` : ''}`]
      : []),
  ];
}

/**
 * What the first line of an action's answer adds of its settle: why the screen may still be changing, or the part that
 * kept moving by itself beside a screen that held still.
 */
export const settleWords = (settled: boolean | undefined, busy: string[], part?: string) =>
  settled === false
    ? ` (${MAYBE_MOVING}${busy.length ? `: ${busy.join('; ')}` : ''})`
    : part
      ? ` (moving: ${part})`
      : '';

/** What an action's answer says beside what it did. */
export type Findings = {
  diff?: string | undefined;
  d?: ScreenDiff | undefined;
  fg?: string;
  settled?: boolean | undefined;
  changed?: boolean | undefined;
  busy?: string[];
  notes?: string[];
  settleMs?: number | undefined;
  moving?: boolean | undefined;
  found?: boolean | undefined;
};

/** The structured answer of an action (ActionOut). */
export const summaryOf = (
  clean: Clean,
  done: string,
  screen?: Screen,
  o: Findings = {},
): ActionOut => ({
  done: clean(done),
  screen: !screen
    ? 'none'
    : o.diff === undefined
      ? 'full'
      : o.diff.startsWith(UNCHANGED)
        ? 'unchanged'
        : 'diff',
  ...(o.d && {
    changes: {
      added: o.d.added.length,
      removed: o.d.removed.length,
      changed: o.d.changed.length,
    },
  }),
  ...(screen && { elements: screen.list.length }),
  ...(screen?.foreground && { foreground: screen.foreground }),
  ...(o.settled !== undefined && { settled: o.settled }),
  ...(o.moving && { moving: true }),
  ...(o.settleMs !== undefined && { settleMs: o.settleMs }),
  ...(o.changed !== undefined && { changed: o.changed }),
  ...(o.busy?.length && { busy: o.busy }),
  ...(o.found && { found: true }),
  warnings: [
    ...(o.fg ? [o.fg.trim()] : []),
    ...(o.settled === false ? [MAYBE_MOVING] : []),
    ...(o.notes ?? []),
  ],
});
