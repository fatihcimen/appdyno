import {
  diffScreens,
  diffText,
  onLine,
  pageReplaced,
  renderFolded,
  UNCHANGED,
  type Screen,
  type ScreenDiff,
  type ScreenElement,
} from '@appdyno/core';
import { SETTLE_DEFAULT, type ActResult } from '@appdyno/protocol';
import type { ActionOut } from './schemas.js';
import { hintSaid } from './listed.js';

export type Clean = (s: string) => string;

const MAYBE_MOVING = 'the screen may still be changing';

/** A web view's page that had not come when the wait for it ended: the screen listed is not the action's answer. */
export const PAGE_LOADING =
  'the web page was still loading: what it shows is not listed yet; check_element with timeoutMs waits for it';

/**
 * Why a settle did not end: the page still loading, else the spinner that kept it from its end, by its id or label, where
 * one did.
 */
const unsettled = (turning?: string, loading?: boolean) =>
  loading
    ? hintSaid(PAGE_LOADING)
    : turning === undefined
      ? MAYBE_MOVING
      : `a spinner kept turning${turning ? `: ${turning}` : ''}`;

/** `earlier`: the diff shown, from the last answer, has a change the screen had before the action. */
export const noChange = (ms: number, watchedMs?: number, earlier = false) =>
  `no change seen in ${ms} ms${watchedMs ? `, and no system alert in ${(watchedMs / 1000).toFixed(1)} s` : ''}${earlier ? ' after the action: the screen changed before it' : ''}; ${hintSaid('if a slow reaction is expected, use check_element with timeoutMs')}`;
export const differs = (d: ScreenDiff) => d.added.length + d.removed.length + d.changed.length > 0;

/**
 * Whether the screen changed from `a` to `b` beside `band`, from its top to its bottom, where a part that moves by
 * itself lies, as a carousel: what lies within it changes with nothing done at all.
 */
export const changedBeside = (
  a: ScreenElement[],
  b: ScreenElement[],
  band?: readonly [number, number],
) => {
  const beside = (l: ScreenElement[]) =>
    band ? l.filter((e) => e.rect.y < band[0] || e.rect.y + e.rect.height > band[1]) : l;
  return differs(diffScreens(beside(a), beside(b)));
};

/**
 * A quiet window that long or longer is a loaded device's. An Android agent stretches its window by how late its sleeps
 * wake: 201-205 ms is a wake a ms or two late in 80, which an emulator at rest showed as often as a loaded one; the next
 * window measured, on either, was 220 ms.
 */
const LOADED_MS = (SETTLE_DEFAULT.quietMs * 11) / 10;

/**
 * What is known to keep a screen busy: the agent's own reasons, the wait its settle took, a spinner on the screen. Not
 * the wait for the app's animations an iOS touch makes, which ended before the touch.
 */
export function busyReasons(r: ActResult | undefined, screen: Screen): string[] {
  const spinner = screen.list.find((e) => /progress|spinner|activity.?indicator/i.test(e.role));
  return [
    ...(r?.settle?.quietMs && r.settle.quietMs >= LOADED_MS
      ? [`the device is loaded (quiet window stretched to ${r.settle.quietMs} ms)`]
      : []),
    ...(spinner
      ? [`a progress indicator is showing${spinner.label ? ` (${onLine(spinner.label)})` : ''}`]
      : []),
  ];
}

/**
 * What the first line of an action's answer adds of its settle: the spinner that kept it from its end, else why the screen
 * may still be changing; or the part that kept moving by itself beside a screen that held still.
 */
export const settleWords = (
  settled: boolean | undefined,
  busy: string[],
  part?: string,
  turning?: string,
  loading?: boolean,
) =>
  settled === false
    ? loading || turning !== undefined
      ? ` (${unsettled(turning, loading)})`
      : ` (${MAYBE_MOVING}${busy.length ? `: ${busy.join('; ')}` : ''})`
    : part
      ? ` (moving: ${part})`
      : '';

/** The screen as a read lists it: the app in front, then its elements. */
export const headerOf = (screen: Screen, clean: Clean) =>
  `${screen.foreground ? `foreground: ${screen.foreground}\n` : ''}${renderFolded(screen.list, clean, screen.prose)}`;

/**
 * A diff where it says less than the whole screen: a page's paragraphs say more in fewer words than its changed lines,
 * and another page in a web view in place of the one before is said whole, as a link that opens it elsewhere is.
 */
export const shorter = (d: ScreenDiff, screen: Screen, clean: Clean) => {
  if (pageReplaced(d, screen.list)) return undefined;
  const diff = diffText(d, screen.list.length, clean);
  return diff !== undefined && diff.length < headerOf(screen, clean).length ? diff : undefined;
};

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
  /** The spinner that kept the settle from its end. */
  turning?: string | undefined;
  /** A web view's page had not come when the wait for it ended. */
  loading?: boolean | undefined;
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
    ...(o.settled === false ? [unsettled(o.turning, o.loading)] : []),
    ...(o.notes ?? []),
  ],
});
