import {
  actionable,
  diffScreens,
  onLine,
  personNeeded,
  PICTURE_TEXT,
  waitUntil,
  WEB_PAGE_MS,
  type Screen,
  type ScreenElement,
  type SystemAlert,
} from '@appdyno/core';
import { SETTLE_DEFAULT, type Point, type Tree } from '@appdyno/protocol';
import { inAlert } from './power.js';
import type { Session } from './session.js';
import { hintSaid } from './listed.js';

/**
 * An iOS alert over an app is the home screen app's: as a touch at `at` on `screen` closes one, that app is in front a
 * moment, showing only the app's card in its switcher, and the settle answered with that (`answer_alert` 5 of 5, a tap 3 of 3).
 * Until another app is in front again; undefined for a touch on no such alert.
 */
export async function backFromAlert(s: Session, screen: Screen, at: Point) {
  const t = screen.tree;
  const on = t.nodes.findIndex(
    (n, i) => at.x >= n.b[0] && at.x <= n.b[2] && at.y >= n.b[1] && at.y <= n.b[3] && inAlert(t, i),
  );
  const owner = t.windows[t.nodes[on]?.w ?? -1]?.pkg;
  if (!owner) return undefined;
  // what it is over: the app in front on this read, else the selected one where it runs, as a read of the alert alone
  // is the home screen app's
  const app = s.appId;
  const over =
    screen.foreground !== owner
      ? screen.foreground
      : app && (await s.device.appRunning(app).catch(() => false))
        ? app
        : undefined;
  return over && owner !== over ? (x: Screen) => x.foreground !== owner : undefined;
}

/** What a read of words from the picture at the fast level adds: those of some languages may be wrong. */
const FAST_READ =
  '; read at the fast level: letters outside English, French, Italian, German, Spanish and Portuguese may be wrong';

/** The answer's line, and the person told of it unasked: the answer gains nothing by it. */
function needsPerson(s: Session, what: string) {
  s.personNeeded?.(what);
  return `\nneeds a person: ${what}. ${hintSaid('ask_person asks yours, and waits')}`;
}

/** A system alert by its own words and buttons, whatever it asks: a permission, or a link's "Open in …?". */
export const systemAsks = (a: SystemAlert) =>
  `the system asks: ${a.texts.map(onLine).join(' ')} (${a.buttons.map((b) => onLine(b.label)).join(', ')}): ${hintSaid('answer it with answer_alert')}`;

/** What to do first where a system alert stands over the app: what is under it takes no touch. */
export const ALERT_OPEN = 'a system alert is open: answer it with answer_alert';

/** A system alert is in front on this screen, as the app check finds one. */
export const alertInFront = (s: Session, screen: Screen) =>
  !!s.device.platformScreen.systemAlert(screen.tree, screen.elements) ||
  !!s.device.platformScreen.alertButton(screen.elements, 'allow');

/** The app check: a system alert points to alert; another app in front is said. */
function appCheck(s: Session, screen: Screen) {
  const app = s.watchedApp;
  if (s.leftApp && screen.foreground === app) s.leftTheApp(false);
  if (s.wordless && screen.elements.some((e) => e.type === PICTURE_TEXT))
    return `\nno words in the tree: these were read from the picture, and their places are near${s.pictureLevel === 'fast' ? FAST_READ : ''}`;
  if (s.pictureFailed)
    return `\nno words in the tree, and none from the picture: ${s.pictureFailed}`;
  const person = s.device.platformScreen.personPrompt(screen.tree, screen.elements);
  if (person) return needsPerson(s, person);
  // any the system shows over the app, a permission's or an app's crash ("keeps stopping"), by its words and buttons
  const asks = s.device.platformScreen.systemAlert(screen.tree, screen.elements);
  if (asks) return `\n${systemAsks(asks)}`;
  // an iOS alert of two buttons has an allow by its place, the one a link's "Open in …?" asks with too
  if (s.device.platformScreen.alertButton(screen.elements, 'allow'))
    return `\n${hintSaid(ALERT_OPEN)}`;
  if (!app || !screen.foreground || screen.foreground === app || s.leftApp) return '';
  return `${NOT_IN_FRONT} (${screen.foreground} is, not ${app}): ${hintSaid('if it crashed, bring it back with launch_app')}`;
}

const NOT_IN_FRONT = '\nWARNING: the app is not in the foreground';

/**
 * The app check of the read an action aimed on, for one that reads nothing after it: another app stood in front, and the
 * app did not leave by an action of ours.
 */
export function aimedAway(s: Session, aimedAt: Screen | undefined) {
  if (!aimedAt || aimedAt.foreground === s.watchedApp) return '';
  const fg = appCheck(s, aimedAt);
  return fg.startsWith(NOT_IN_FRONT) ? fg : '';
}

/**
 * The app check after an action that began with the app in front, which runs on (a death refuses the action first):
 * another app in front is one the action brought up, as a link the app opened in Safari, and not a crash.
 */
export function broughtUp(s: Session, screen: Screen, fg: string) {
  if (!fg.startsWith(NOT_IN_FRONT)) return fg;
  const app = s.watchedApp ?? '';
  s.leftTheApp();
  return `\n${screen.foreground ?? ''} came to the front: ${hintSaid('launch_app')} brings ${app} back`;
}

/**
 * The app check, and what the system shows that no read of the app has. That second look costs a read, so an action
 * takes it only when nothing changed, which is all such a prompt leaves on the app.
 */
export async function noticed(s: Session, screen: Screen, lookFurther = true) {
  const fg = appCheck(s, screen);
  if (fg || !lookFurther || !s.device.systemWords) return fg;
  const words = await s.device.systemWords().catch(() => []);
  const person = personNeeded({ texts: words, buttons: [] });
  return person ? needsPerson(s, person) : '';
}

/** How long a launch that started its app is watched for what comes in bulk after its screen held still. */
const LAUNCH_WATCH_MS = 1_000;

/**
 * What a launch that started its app shows within LAUNCH_WATCH_MS of its settle, where the platform says such comes: content
 * in bulk, as a first-run sheet over the whole screen or a grid that loads, settled again and watched for once more, twice
 * as long, as an app whose content came late is still starting (a photo app's grid came 1 s after its settle, and its sheet
 * 1 to 2 s after the grid). A part that changes under one view, a carousel, brings too little to count.
 */
export async function lateContent(s: Session, screen: Screen, settled: boolean) {
  const bulk = (from: Screen) => (x: Screen) => {
    const d = diffScreens(from.list, x.list);
    return d.added.length + d.removed.length >= Math.max(3, from.list.length / 2);
  };
  let now = { screen, settled };
  for (let i = 0; i < 2 && (await s.until(bulk(now.screen), (i + 1) * LAUNCH_WATCH_MS)).met; i++)
    now = await s.settle(SETTLE_DEFAULT.quietMs, SETTLE_DEFAULT.maxMs);
  return now;
}

/** How long a launch whose screen lists nothing is watched for its first content: an app that draws its own never brings it. */
export const FIRST_CONTENT_MS = 3_000;

/** What a launch's answer says where its screen still lists nothing. */
export const NOTHING_LISTED = `the screen lists nothing after ${FIRST_CONTENT_MS / 1_000} s: its content may be still to come, or the app draws it itself, as a game or a canvas does; read_screen again, or take_screenshot`;

/** How long a launch that shows an opening page is watched for the app's own: on two phones it came within 3.4 s. */
export const OPENING_MS = 5_000;

/** What a launch's answer says where that page still stands. */
export const STILL_OPENING = `nothing here takes a touch yet, ${OPENING_MS / 1_000} s on: the app may still be opening; read_screen again`;

/** An opening page has a name, a line of its owner or a "Loading": no more than this. */
const OPENING_LINES = 3;

/** Words of the picture alone, as of a logo: a tree that lists none has nothing to touch either. */
const drawn = (x: Screen) => x.elements.some((e) => e.type === PICTURE_TEXT);

/** A screen that is the app's opening page and not yet one of its own: few words, and nothing to touch or to type in. */
const opening = (x: Screen) =>
  drawn(x) ||
  (x.list.length <= OPENING_LINES &&
    !x.list.some((e) => e.flags.includes('clickable') || e.role === 'textField'));

/** What a launch's answer says of a screen that is not the app's own yet, once its watch is over; `watched`: it had one. */
const notYet = (watched: boolean) => (x: Screen) =>
  x.list.length === 0
    ? [hintSaid(NOTHING_LISTED)]
    : watched && opening(x) && !drawn(x)
      ? [hintSaid(STILL_OPENING)]
      : [];

/**
 * The apps a session waited for in vain, as a game that draws itself, a clock or a page of one line: what they show is
 * their own, and their next launch is not watched again.
 */
const stayed = new WeakMap<Session, Set<string | undefined>>();

/** Watches the tree alone for the app's own page, as each look at a picture's words takes the picture and its reading. */
async function wordsCame(s: Session) {
  const read = () => s.device.tree().then((t) => s.screenOf(t));
  const came = await waitUntil(
    { read: () => read().catch(() => undefined) },
    (x) => x.list.some((e) => e.label) && !opening(x),
    OPENING_MS,
  );
  return came.met;
}

/**
 * What a launch shows first, where its screen held still with nothing listed, as a React Native app's while its code
 * loads, or with the app's opening page: watched for FIRST_CONTENT_MS or OPENING_MS, and settled again once more came.
 * An app that `ran` and only came to the front has no opening page.
 */
export async function firstContent(
  s: Session,
  now: { screen: Screen; settled: boolean },
  ran = false,
): Promise<{ screen: Screen; settled: boolean; watched: boolean }> {
  const settled = () => s.settle(SETTLE_DEFAULT.quietMs, SETTLE_DEFAULT.maxMs);
  let at = now;
  if (at.screen.list.length === 0) {
    const came = await s.until((x) => x.list.length > 0, FIRST_CONTENT_MS);
    if (!came.met) return { ...at, screen: came.screen ?? at.screen, watched: false };
    at = await settled();
  }
  const { screen } = at;
  const known = stayed.get(s) ?? new Set();
  stayed.set(s, known);
  if (!opening(screen) || ran || known.has(screen.foreground)) return { ...at, watched: false };
  const came = drawn(screen)
    ? { met: await wordsCame(s), screen: undefined }
    : await s.until((x) => !opening(x), OPENING_MS);
  if (came.met) return { ...(await settled()), watched: true };
  known.add(screen.foreground);
  return { ...at, screen: came.screen ?? screen, watched: true };
}

/** The app whose empty web view was last waited for in vain, as a game's that draws its own page. */
const inVain = new WeakMap<Session, string | undefined>();

/** Whether a screen's web page has yet to come, against `prior`; a read a limit cut short says how much it left out. */
const toCome =
  (s: Session, prior: Tree['nodes']) =>
  ({ tree }: Screen) =>
    !!s.device.platformScreen.pageToCome?.(prior, tree.nodes, tree.truncated && !tree.left);

/**
 * A web view a link or a launch brought up whose page has yet to come (the platform's `pageToCome`, against `prior`,
 * the screen before the change): watched for until the time `end`, and settled again once it came.
 */
async function pageCame(
  s: Session,
  prior: Tree['nodes'],
  first: { screen: Screen; settled: boolean },
  end: number,
) {
  const coming = toCome(s, prior);
  if (!coming(first.screen)) return first;
  const page = await s.until((x) => !coming(x), Math.max(0, end - Date.now()));
  if (!page.met) {
    const screen = page.screen ?? first.screen;
    inVain.set(s, screen.foreground);
    return { screen, settled: false };
  }
  return s.settle(SETTLE_DEFAULT.quietMs, SETTLE_DEFAULT.maxMs);
}

/** How long a read waits for a web page: on a phone it was there 0.7 to 2.5 s after the read that found none. */
const READ_PAGE_MS = 3_000;

/**
 * A read that no answer of an action went before, as after one asked for no screen. A shop's results in a web view stood
 * whole on a phone, and the first read, 4 to 15 s later, found it empty (Android 16, 6 of 7; no emulator did so): its
 * page is waited for, and `loading` says that it did not come. A web view waited for in vain and empty since, as a game's,
 * is not waited for again; one that only a touch's own look found empty is, as nothing had waited for it.
 */
export async function pageRead(s: Session): Promise<{ screen: Screen; loading: boolean }> {
  const empty = toCome(s, []);
  const before = s.latest?.screen;
  const known = !!before && empty(before) && inVain.has(s) && inVain.get(s) === before.foreground;
  const first = { screen: await s.read(), settled: true };
  if (known) return { screen: first.screen, loading: false };
  const { screen } = await pageCame(s, [], first, Date.now() + READ_PAGE_MS);
  const loading = empty(screen);
  if (!loading) inVain.delete(s);
  return { screen, loading };
}

/**
 * What the screen a link or a launch changed to comes to: its web page, where one is to come; a launch's first content,
 * where its screen lists nothing; and what an app started anew shows late, where the platform says such comes.
 */
export async function cameTo(
  s: Session,
  prior: Tree['nodes'],
  read: { screen: Screen; settled: boolean },
  since: number,
  { launched, fresh }: { launched: boolean; fresh: boolean | undefined },
) {
  // from when the change was done, as a touch's own settle watches from the touch
  const page = await pageCame(s, prior, read, since + WEB_PAGE_MS);
  const first = launched
    ? await firstContent(s, page, fresh === false)
    : { ...page, watched: false };
  // a first-run sheet may come once its first screen held still
  const late =
    fresh && s.device.platformScreen.lateAfterLaunch
      ? await lateContent(s, first.screen, first.settled)
      : first;
  return { ...late, notYet: launched ? notYet(first.watched) : () => [] };
}

/** How long an actionable tap that changed nothing is watched for a late reaction, as an iOS device watches itself. */
const LATE_WATCH_MS = 800;

/** Where a tap went, once its device call is over. */
export type TappedAt = () => Point | undefined;

/**
 * An actionable tap at `at` that left the screen as `base` had it may be answered late, by an app that moves only once
 * its keyboard has gone or by a system alert: where the device did not watch for that itself (`idleMs` is what it
 * watched), it is watched for here for LATE_WATCH_MS, and the screen settled again from a change.
 */
export async function lateReaction(
  s: Session,
  base: ScreenElement[] | undefined,
  aimedAt: Screen | undefined,
  at: Point | undefined,
  screen: Screen,
  idleMs: number | undefined,
): Promise<{ screen: Screen; settled?: boolean; idleMs?: number | undefined }> {
  const unchanged = (x: Screen) => {
    const d = base && diffScreens(base, x.list);
    return !!d && d.added.length + d.removed.length + d.changed.length === 0;
  };
  const watched = s.device.platformScreen.watchesTaps || idleMs !== undefined;
  if (!at || watched || !actionable(aimedAt?.tree.nodes, at.x, at.y) || !unchanged(screen))
    return { screen, idleMs };
  const from = Date.now();
  const moved = await s.until((x) => !unchanged(x), LATE_WATCH_MS);
  const waited = Date.now() - from;
  if (!moved.met) return { screen, idleMs: waited };
  return { ...(await s.settle(SETTLE_DEFAULT.quietMs, SETTLE_DEFAULT.maxMs)), idleMs: waited };
}
