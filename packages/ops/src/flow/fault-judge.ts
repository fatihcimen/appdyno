import { hasAlert, type Screen } from '@appdyno/core';
import type { FaultOutcome, RunResult } from '@appdyno/flows';

/**
 * The words an app tells a failed request with, in English, each whole and in any case: the last way a failure is
 * seen as shown, after an alert and a dialog, as an app's own words or another language may say none of them.
 */
const ERROR_WORDS =
  /\b(?:error|failed|failure|couldn['’]?t|could not|can['’]?t|cannot|unable|try again|retry|offline|no (?:internet|connection)|timed out|went wrong|unavailable)\b/i;

/** The most of a line the table says of what a screen showed. */
const SHOWN_MAX = 80;

const cut = (text: string) => (text.length > SHOWN_MAX ? `${text.slice(0, SHOWN_MAX - 1)}…` : text);

/** An alert or a sheet of the system's, as an iPhone's read names one: its title where it has one. */
function alertOn({ tree: { nodes } }: Screen) {
  if (!hasAlert(nodes)) return undefined;
  const title = nodes.find((n) => n.c === 'Alert' || n.c === 'Sheet')?.t;
  return title ? `an alert: ${cut(title)}` : 'an alert';
}

/**
 * A dialog, as Android draws one: the app's top window narrower than the screen another window spans, as the status
 * bar does; or smaller than another window of the app's, a dialog's activity over its screen. Android lists no window
 * under a dialog that takes every touch, so the screen behind one is not there to compare with.
 */
function dialogOn({ tree: { windows } }: Screen) {
  const apps = windows.filter((w) => w.type === 1);
  const across = (w: (typeof windows)[number]) => w.b[2] - w.b[0];
  const area = (w: (typeof windows)[number]) => across(w) * (w.b[3] - w.b[1]);
  const top = apps.reduce<(typeof apps)[number] | undefined>(
    (a, w) => (!a || w.layer > a.layer ? w : a),
    undefined,
  );
  const wide = Math.max(0, ...windows.map(across));
  return top && (across(top) < wide || apps.some((w) => area(w) > area(top)))
    ? 'a dialog'
    : undefined;
}

/** A line of the screen that says a request failed, by the words apps tell it with. */
const errorLine = (screen: Screen) =>
  screen.list.map((e) => e.whole ?? e.label).find((text) => text && ERROR_WORDS.test(text));

/**
 * How the screen at a failure showed it: an alert or a dialog, whatever its words, else a line with an error's words.
 * None: nothing on it says a request failed.
 */
export function shownFailure(screen: Screen) {
  const line = errorLine(screen);
  const shown = alertOn(screen) ?? dialogOn(screen);
  if (shown) return line && !shown.includes(line) ? `${shown}, ${cut(line)}` : shown;
  return line && cut(line);
}

/** What a fault's go came to, and at which step. */
export type Judged = { outcome: FaultOutcome; step?: number; shows?: string };

/**
 * A go with a fault against the file's clean go, the first that holds: the app died; a step from `k`, the one that
 * first called the endpoint, did not settle where the clean go's did; the flow held; the screen at the failure lists
 * nothing; the failure was shown; step `k` changed nothing where the clean go's did; no error was shown. `screen`: as
 * the failure left it. A failure shown comes before a step that changed nothing, as a failure the app shows once the
 * step settled, a timeout's with no spinner before it, leaves that step as it found the screen.
 */
export function judged(
  clean: RunResult,
  go: RunResult,
  k: number,
  screen: Screen | undefined,
): Judged {
  const f = go.failure;
  if (f?.code === 'APP_NOT_RUNNING') return { outcome: 'crash', step: f.n };
  const was = new Map(clean.steps.map((r) => [r.n, r]));
  const turning = go.steps.find(
    (r) => r.n >= k && r.settled === false && was.get(r.n)?.settled !== false,
  );
  if (turning) return { outcome: 'stuck', step: turning.n };
  if (go.passed || !f) return { outcome: 'held' };
  if (screen?.list.length === 0) return { outcome: 'blank', step: f.n };
  const shows = screen && shownFailure(screen);
  if (shows) return { outcome: 'handled', step: f.n, shows };
  const called = go.steps.find((r) => r.n === k);
  return called?.changed === false && was.get(k)?.changed === true
    ? { outcome: 'unchanged', step: k }
    : { outcome: 'no error shown', step: f.n };
}
