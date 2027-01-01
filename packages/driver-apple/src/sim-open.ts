import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type DeviceQueue, must, sleep } from '@appdyno/core';
import type { ActParams, Point, Tree } from '@appdyno/protocol';
import { HOME_SCREEN_APP, openButton, promptButton } from './platform-screen.js';
import { listedApps, unopenable } from './sim-data.js';
import type { Simctl } from './simctl.js';
import type { DirectSim } from './simdirect.js';
import { infoValue, ownScheme, schemeOf, schemesAndName, schemesOf } from './sim-links.js';
import { type Prompt, sameTree } from './simtree.js';

/** A page on the web, which no app's scheme holds: iOS asks nothing before it opens one. */
export const WEB_LINK = /^https?:/i;

/** An app a link may open: its id, and the name iOS's "Open in …?" gives it. */
export type Taker = { app: string; name: string };

const openers = new Map<string, Promise<{ schemes: string[]; name: string }>>();

/** An installed app's schemes and the name its "Open in …?" gives it, asked once a simulator. */
function openerOf(simctl: Simctl, udid: string, app: string) {
  const key = `${udid} ${app}`;
  if (!openers.has(key))
    openers.set(
      key,
      schemesAndName(simctl, udid, app).catch(() => ({ schemes: [], name: app })),
    );
  return must(openers.get(key), "an app's schemes");
}

/**
 * The app named where it takes the link, a web one or one in its scheme, else each on the simulator that holds the
 * scheme: which one iOS opens is its choice where several do. An app's Info.plist is read whole only where its bytes hold
 * the scheme, 1 to 3 of 42 on an iOS 27.2 simulator.
 */
export async function takersOf(
  simctl: Simctl,
  udid: string,
  url: string,
  pkg?: string,
): Promise<Taker[]> {
  const own = pkg ? await openerOf(simctl, udid, pkg) : undefined;
  if (pkg && own && (WEB_LINK.test(url) || ownScheme(own.schemes, url)))
    return [{ app: pkg, name: own.name }];
  const holds = (path: string) => {
    try {
      const info = readFileSync(join(path, 'Info.plist'), 'latin1');
      return info.toLowerCase().includes(schemeOf(url));
    } catch {
      return false;
    }
  };
  const all = await Promise.all(
    Object.entries(await listedApps(simctl, udid)).map(async ([app, a]) => {
      if (!a.Path || !holds(a.Path) || unopenable(a)) return [];
      const schemes = schemesOf(await infoValue(a.Path, 'CFBundleURLTypes'));
      const name = a.CFBundleDisplayName ?? a.CFBundleName ?? app;
      return ownScheme(schemes, url) ? [{ app, name }] : [];
    }),
  );
  return all.flat();
}

/** What following a link asks of a simulator: what is in front, the alert over the home screen, a touch. */
export type LinkLooks = {
  front: () => Promise<string | undefined>;
  prompt: () => Promise<Prompt | undefined>;
  tap: (at: { x: number; y: number }) => Promise<unknown>;
};

/**
 * Through the helper, each in the device's queue but the look at what is in front; a touch the helper does not send goes
 * `byRunner`, as any other touch does: a simulator whose input service it cannot find left every prompt unanswered.
 */
export const looksOf = (
  direct: DirectSim,
  queue: DeviceQueue,
  reads: { runner: () => Promise<unknown> },
  byRunner: (tap: Extract<ActParams, { kind: 'tap' }>) => Promise<unknown>,
): LinkLooks => ({
  front: () => direct.front().catch(() => undefined),
  prompt: () =>
    queue
      .run(() => direct.read(HOME_SCREEN_APP))
      .then(
        (r) => ('refused' in r ? r.prompt : undefined),
        () => undefined,
      ),
  // a touch that may have gone through is told by the next look, the prompt gone or still there
  tap: (at) =>
    queue
      .run(async () => {
        if (await direct.send({ kind: 'tap', ...at })) return true;
        // the runner touches the alert its own read had: with none, its touch went to the app under it on a turned
        // screen, and XCTest, finding the alert over that app, answered it Cancel itself (0 of 4 opened)
        await reads.runner();
        return byRunner({ kind: 'tap', ...at });
      })
      .catch(() => false),
});

/** The app of these a prompt names, and where its button that opens is: the longest name first, as one may hold another. */
function asked(takers: Taker[], button: (name: string) => Point | undefined) {
  for (const { name } of takers.toSorted((a, b) => b.name.length - a.name.length)) {
    const at = button(name);
    if (at) return { at, name };
  }
  return undefined;
}

const PROMPT_AGAIN_MS = 1_500;

/**
 * How long the app in front is watched for its prompt: the prompt took the front 25 to 35 ms after the link (3 of 3, at
 * load 5), after the first look had taken the app for opened and left it unanswered (4 of 4).
 */
const PROMPT_COMES_MS = 1_000;

/** Another alert that stands this long ends the look: no app comes in front under one, and a link waits behind it. */
const ALERT_STANDS_MS = 1_000;

/**
 * Until one of the apps a link may open is in front, up to `ms`, its "Open in …?" answered on the way if it names one of
 * them. A prompt read while it goes away is not answered twice: a second touch would land on the home screen. Whether the
 * app stayed in front throughout (undefined: it never came, or another alert stands over it, as one it asks as it
 * starts), and the name in the prompt answered.
 */
export async function untilOpened(takers: Taker[], looks: LinkLooks, ms: number) {
  if (takers.length === 0) return { stayed: undefined, answered: undefined };
  const start = Date.now();
  const end = start + ms;
  let touched = 0;
  let answered: string | undefined;
  let stayed = true;
  let other = { words: '', since: 0 };
  while (Date.now() < end) {
    const front = await looks.front();
    const came = takers.some((t) => t.app === front);
    if (came && (!stayed || Date.now() - start >= PROMPT_COMES_MS)) return { stayed, answered };
    if (!came) stayed = false;
    if (front !== HOME_SCREEN_APP) other = { words: '', since: 0 };
    if (front === HOME_SCREEN_APP && Date.now() - touched > PROMPT_AGAIN_MS) {
      const prompt = await looks.prompt();
      const open = asked(takers, (name) => openButton(prompt, name));
      if (open) {
        touched = Date.now();
        // a touch that went nowhere answered nothing
        if (await looks.tap(open.at)) answered = open.name;
      }
      const words = open ? '' : (prompt?.words.join('\n') ?? '');
      if (words !== other.words) other = { words, since: Date.now() };
      else if (words && Date.now() - other.since >= ALERT_STANDS_MS) break;
    }
    await sleep(20);
  }
  return { stayed: undefined, answered };
}

/** What a link's look by reads asks: the screen, and a touch on its prompt with the settle after it. */
export type LinkReads = { read: () => Promise<Tree>; tap: (at: Point) => Promise<unknown> };

/** A read with only these apps' own windows: a prompt or a banner over one is no change of its screen. */
const ownOf = (t: Tree, takers: Taker[]): Tree => ({
  ...t,
  nodes: t.nodes.filter((n) => takers.some(({ app }) => t.windows[n.w]?.pkg === app)),
});

/**
 * How long a page on the web is waited for where a browser is in front and does not change, as with a link to the page
 * it shows: the selected app, whose own link it may be, came in front in less.
 */
const PAGE_LOOK_MS = 2_500;

/** Whether an app that is none of `takers` is in front, as a browser that took the link: the home screen is on the way. */
const inAnother = (t: Tree, takers: Taker[]) => {
  const front = t.windows.find((w) => w.active && w.type === 1)?.pkg;
  return !!front && front !== HOME_SCREEN_APP && !takers.some(({ app }) => app === front);
};

/**
 * Until the own window of an app the link may open differs from `before`, the read before the link, up to `ms` and no
 * sooner than `PROMPT_COMES_MS`, as a screen that moves by itself would end it before its prompt came; its "Open in …?"
 * answered on the way if it names one of them, not twice in `PROMPT_AGAIN_MS`. A prompt that comes after a look that ended at a time
 * stays up, over the app and through its terminate and launch, and the link waits behind it; an answered prompt is no
 * screen of the link yet. A page on the `web`, which iOS asks nothing of, is there too once the browser in front changed:
 * the selected app was watched for all of `ms`, though the link was none of its own. The name in the prompt answered.
 */
async function untilTaken(
  takers: Taker[],
  before: Tree,
  looks: LinkReads,
  ms: number,
  web: boolean,
) {
  const start = Date.now();
  const was = ownOf(before, takers);
  let touched = 0;
  let answered: string | undefined;
  while (Date.now() < start + ms) {
    const now = await looks.read();
    const open = asked(takers, (name) => promptButton(now, name));
    const elsewhere = web && inAnother(now, takers);
    const moved =
      !open && (!sameTree(was, ownOf(now, takers)) || (elsewhere && now.hash !== before.hash));
    if (moved && Date.now() - start >= PROMPT_COMES_MS) return answered;
    if (elsewhere && Date.now() - start >= PAGE_LOOK_MS) return answered;
    if (open && Date.now() - touched > PROMPT_AGAIN_MS) {
      await looks.tap(open.at);
      touched = Date.now();
      answered = open.name;
    }
    await sleep(150);
  }
  return answered;
}

/** How long a link to an app is watched for its prompt and its screen; the screen's first change ends it. */
const LINK_LOOK_MS = 10_000;

/** Sends a link and follows it by reads to one of `takers`, looked up while it goes. */
export async function followLink(
  send: () => Promise<unknown>,
  takers: () => Promise<Taker[]>,
  looks: LinkReads,
  web = false,
) {
  const before = await looks.read();
  const [found] = await Promise.all([takers(), send()]);
  // shortcut: a link that changes nothing on the app's screen costs the whole look, until the app can say it took one
  const answered = found.length > 0 && (await untilTaken(found, before, looks, LINK_LOOK_MS, web));
  return answered ? { answered } : undefined;
}

const HOME_FRONT_MS = 3_000;
/** The home screen in front this long in a launch is looked at for a system alert, which a launch never brings itself. */
const ALERT_LOOK_MS = 300;

/** Whether the home screen in front holds a system alert; a look that fails says no. */
async function alertUp(direct: DirectSim) {
  try {
    const r = await direct.read(HOME_SCREEN_APP);
    return 'refused' in r && !!r.prompt;
  } catch {
    return false;
  }
}

/** How long an app come in front may grow from its icon to the screen: 290 to 330 ms after its launch returned. */
const GROW_MS = 1_000;

/**
 * Until `app`, in front, has grown to the screen, at most GROW_MS: the helper reads no window smaller than the screen,
 * and a launch's first look then went to the runner, which held it 3 s where it was still starting.
 */
async function grown(direct: DirectSim, app: string) {
  const end = Date.now() + GROW_MS;
  while (Date.now() < end) {
    const r = await direct.read(app).catch(() => undefined);
    if (!r || !('refused' in r) || r.refused !== 'window-not-full-screen') return;
    await sleep(20);
  }
}

/**
 * Whether the helper sees `app` come in front within `ms`, and grown to the screen. During a launch no app is primary,
 * for seconds on a loaded Mac; the home screen stays so under a system alert over the app, which only the runner can
 * tell apart: at one, no longer wait brings the app in front.
 */
export async function helperSeesFront(direct: DirectSim, app: string, ms: number) {
  const end = Date.now() + ms;
  let homeSince: number | undefined;
  while (direct.reads && Date.now() < end) {
    const front = await direct.front().catch(() => undefined);
    if (front === app) {
      await grown(direct, app);
      return true;
    }
    homeSince = front === HOME_SCREEN_APP ? (homeSince ?? Date.now()) : undefined;
    const home = homeSince === undefined ? 0 : Date.now() - homeSince;
    if (home > HOME_FRONT_MS || (home > ALERT_LOOK_MS && (await alertUp(direct)))) return false;
    await sleep(20);
  }
  return false;
}
