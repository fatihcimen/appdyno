import { hasAlert, type Screen } from '@appdyno/core';
import type { FaultOutcome, RunResult } from '@appdyno/flows';

/** Words that stand whole in a text, in any case: `i` alone folds no Turkish letter, and `\b` knows none. */
const whole = (words: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`, 'iu');

/** What a button that asks again says. */
const AGAIN = whole('try again|retry|(?:tekrar|yeniden) dene(?:yin(?:iz)?)?');
/**
 * The words an app tells a failed request with, in English and in Turkish: the last way a failure is seen as shown,
 * after an alert, a dialog and what an id names, as an app's own words or another language may say none of them. In
 * Turkish a thing that could not be done ends in one of a few ways, whatever its verb: yüklenemedi, gönderilemedi,
 * ulaşılamıyor. `bulunamadı` is left out, as a search that found nothing says it.
 */
const ERROR_WORDS = [
  AGAIN,
  whole(
    "error|failed|failure|couldn['’]?t|could not|can['’]?t|cannot|unable|offline|no (?:internet|connection)|timed out|went wrong|unavailable",
  ),
  whole(
    'hata(?:s[ıi])?|başar[ıi]s[ıi]z|(?:bağlant[ıi](?:s[ıi])?|internet) yok|çevrimd[ıi]ş[ıi]|zaman aş[ıi]m[ıi](?:na)?|sorun oluştu|ters gitti|(?!bulun)\\p{L}+(?:[ıiuü]l|[aeıiuü]n)(?:amad[ıi]|emedi|am[ıi]yor|emiyor)',
  ),
];
/** A text has some of those words: lowered as Turkish lowers it too, where `I` is the capital of `ı`. */
const says = (text: string, ...words: RegExp[]) =>
  [text, text.toLocaleLowerCase('tr')].some((t) => words.some((w) => w.test(t)));

/** An id's words, as `cartErrorText` and `retry_button` have them: a developer's own, whatever the app's language. */
const idWords = (id = '') =>
  id
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .toLowerCase();

type Line = Screen['list'][number];
const textOf = (e: Line) => e.whole ?? e.label;
const acts = (e: Line) => e.role === 'button' || e.role === 'link' || e.flags.includes('clickable');
const asksAgain = (e: Line) => acts(e) && (says(textOf(e), AGAIN) || AGAIN.test(idWords(e.id)));
const tellsFailure = (e: Line) =>
  says(textOf(e), ...ERROR_WORDS) || /\b(?:error|failure|failed|offline)\b/.test(idWords(e.id));

/** A line as another screen's is told the same by: a time or a count in it moves by itself. */
const keyOf = (e: Line) => textOf(e).trim().replace(/\d+/g, '0');
/** The lines a screen holds, for a clean go's to be kept: what stood there with no fault shows nothing of one. */
export const linesOf = (screen: Screen) => screen.list.map(keyOf);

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

/** What a screen holds that no screen of the clean go did, each with words of its own. */
const newOn = (screen: Screen, had: readonly string[]) =>
  screen.list.filter((e) => textOf(e).trim() && !had.includes(keyOf(e)));

/**
 * How the screen at a failure showed it: an alert or a dialog, whatever its words, else a line its id or an error's
 * words name; and the button that asks again, where there is one. None: nothing on it says a request failed. `had`: the
 * clean go's lines, which show nothing of a fault.
 */
export function shownFailure(screen: Screen, had: readonly string[] = []) {
  const said = newOn(screen, had).find(tellsFailure);
  const line = said && textOf(said);
  const over = alertOn(screen) ?? dialogOn(screen);
  const shown = over
    ? line && !over.includes(line)
      ? `${over}, ${cut(line)}`
      : over
    : line && cut(line);
  const again = screen.list.find(asksAgain);
  return shown && again && again !== said
    ? `${shown}, with "${cut(textOf(again))}" to try again`
    : shown;
}

/** The new lines a verdict names where none is known as a failure's, for a person to read. */
const NEW_NAMED = 2;

/** What a fault's go came to, and at which step. */
export type Judged = { outcome: FaultOutcome; step?: number; shows?: string };

/**
 * A go with a fault against the file's clean go, the first that holds: the app died; a step from `k`, the one that
 * first called the endpoint, did not settle where the clean go's did; the flow held; the screen at the failure lists
 * nothing; the failure was shown; step `k` changed nothing where the clean go's did; no error was shown. `screen`: as
 * the failure left it. `had`: the lines of the clean go's screens, where they were kept. A failure shown comes before a
 * step that changed nothing, as a failure the app shows once the step settled, a timeout's with no spinner before it,
 * leaves that step as it found the screen. So does a button the clean go never had, in words not known as an error's.
 */
export function judged(
  clean: RunResult,
  go: RunResult,
  k: number,
  screen: Screen | undefined,
  had?: readonly string[],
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
  const shows = screen && shownFailure(screen, had);
  if (shows) return { outcome: 'handled', step: f.n, shows };
  const fresh = screen && had ? newOn(screen, had) : [];
  const named = fresh.slice(0, NEW_NAMED).map((e) => `"${cut(textOf(e))}"`);
  const seen = named.length > 0 && { shows: `new on the screen: ${named.join(', ')}` };
  const called = go.steps.find((r) => r.n === k);
  return called?.changed === false && was.get(k)?.changed === true && !fresh.some(acts)
    ? { outcome: 'unchanged', step: k, ...seen }
    : { outcome: 'no error shown', step: f.n, ...seen };
}
