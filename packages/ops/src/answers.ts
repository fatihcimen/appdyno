import {
  must,
  osName,
  diffScreens,
  diffText,
  pageReplaced,
  renderFolded,
  reportProgress,
  type ActOptions,
  type Screen,
  type ScreenDiff,
} from '@appdyno/core';
import { DeviceError, SETTLE_DEFAULT, type ActResult, type TextResult } from '@appdyno/protocol';
import {
  aimedApp,
  appDeath,
  deathUnread,
  diedRefusal,
  endedUnder,
  launchDied,
  pidInAnswer,
  watched,
} from './app-death.js';
import {
  busyReasons,
  differs,
  noChange,
  settleWords,
  summaryOf,
  type Clean,
  type Findings,
} from './answer-summary.js';
import type { ServerContext } from './context.js';
import { afterRequests, failedSince } from './network-watch.js';
import { aimedAway, broughtUp, cameTo, lateReaction, noticed, type TappedAt } from './noticed.js';
import { redact, redactLog } from './policy.js';
import type { Session } from './session.js';
import { refusedAction, reply } from './tool.js';

/** After an action: quiet window and cap of the on-device settle (the window: docs/reference/protocol.md, measured). */
export const SETTLE = SETTLE_DEFAULT;

export type ReadMode = 'diff' | 'full' | 'none';

function info(s: Session) {
  const h = must(s.device.hello, "the agent's hello");
  return {
    serial: s.device.serial,
    model: h.model,
    os: osName(s.device.platform, h.osVersion),
    ...(h.sdk !== undefined && { sdk: h.sdk }),
    screen: h.screen,
    agentVersion: h.agentVersion,
  };
}

function show(s: Session, screen: Screen) {
  s.remember(screen);
  s.show(screen.list);
}

/** Until the layout has held for the settle's quiet window, at most `maxMs` (after a link or a launch). */
const settleRead = (s: Session, maxMs: number = SETTLE.maxMs) => s.settle(SETTLE.quietMs, maxMs);

type Shown = Session['shown'];

/** How an action went, for the answer that reads the screen after it. */
type Aftermath = {
  before: Shown;
  base: Shown;
  settled: boolean | undefined;
  moving?: boolean | undefined;
  /** What kept moving by itself where the rest of the screen held still. */
  part?: string | undefined;
  /** The spinner that held the settle to its end, by its id or label. */
  turning?: string | undefined;
  /** The screen before the action, by its nodes: a web view's page yet to come is told against it. */
  prior?: Screen['tree']['nodes'] | undefined;
  ms: number;
  /** What the device watched for a system alert, past `ms`. */
  idleMs?: number | undefined;
  busy: string[];
  started: number;
  pid: string | undefined;
  /** The app's process once the action was over, as its agent told it with the answer: none to ask after it. */
  pidNow?: { pid: string | undefined } | undefined;
  settleMs?: number | undefined;
  /** What a scroll to an element looked for is there: it compares with its own last swipe, not with before the call. */
  found?: boolean;
  /** The app a launch started: a launch of what is in front expects no change. */
  launched?: string | undefined;
  /** The app was in front on the last read before the action, or the action launched it. */
  ran: boolean;
  /** The app a death is looked for in: `aimedApp`, or the one a launch started with none selected. */
  app: string | undefined;
  /** What the change itself says beside the screen: a turn the window did not take. */
  notes?: string[];
  /** The action saw its own effect where the list cannot show it, as a keyboard Android lists no key of. */
  seen?: boolean | undefined;
};

/** Whether the selected app was in front on the last read before an action: what it ran as when the action began. */
const inFront = (s: Session) => !!s.appId && s.fresh?.foreground === s.appId;

const headerOf = (screen: Screen, clean: Clean) =>
  `${screen.foreground ? `foreground: ${screen.foreground}\n` : ''}${renderFolded(screen.list, clean, screen.prose)}`;

/**
 * A diff where it says less than the whole screen: a page's paragraphs say more in fewer words than its changed lines,
 * and another page in a web view in place of the one before is said whole, as a link that opens it elsewhere is.
 */
const shorter = (d: ScreenDiff, screen: Screen, clean: Clean) => {
  if (pageReplaced(d, screen.list)) return undefined;
  const diff = diffText(d, screen.list.length, clean);
  return diff !== undefined && diff.length < headerOf(screen, clean).length ? diff : undefined;
};

/**
 * The screen a refusal left, as its answer says it: what differs from the one shown last where `read` is diff and the
 * selected app is in front, else all of it, as a diff names no app. Shown from here on, so what is refused holds the
 * screen and sends nobody to read it.
 */
function leftScreen(clean: Clean, s: Session, screen: Screen, read: ReadMode) {
  const before = read === 'diff' && screen.foreground === s.appId ? s.shown : undefined;
  show(s, screen);
  const diff = before && shorter(diffScreens(before, screen.list), screen, clean);
  return diff ?? headerOf(screen, clean);
}

/**
 * What every action says of the screen after it: changed or not, what kept it busy. An app that died under it refuses
 * it with `APP_NOT_RUNNING`, as the watch during the action does.
 */
async function afterAction(
  clean: Clean,
  cleanLog: Clean,
  s: Session,
  done: string,
  read: ReadMode,
  screen: Screen,
  o: Aftermath,
) {
  show(s, screen);
  const d = read === 'diff' && o.before ? diffScreens(o.before, screen.list) : undefined;
  const diff = d && shorter(d, screen, clean);
  const changed =
    o.seen || (o.base && !o.found ? differs(diffScreens(o.base, screen.list)) : undefined);
  const appDied = await appDeath(
    s,
    o.app,
    screen.foreground,
    o.pid,
    o.started,
    clean,
    o.ran,
    o.pidNow,
  );
  if (appDied && o.app)
    throw await diedRefusal(s, o.app, done, appDied, {
      wasPid: o.pid,
      since: o.started,
      clean,
      cleanLog,
    });
  const seen = await noticed(s, screen, changed === false || !!o.launched);
  const fg = o.ran ? broughtUp(s, screen, seen) : seen;
  // a web view's page that had not come when the wait for it ended: what is listed is not yet what the action brought
  const loading = !!s.device.platformScreen.pageToCome?.(o.prior ?? [], screen.tree.nodes);
  const settled = loading ? false : o.settled;
  const busy = settled === false ? o.busy : [];
  const moving = settleWords(settled, busy, o.part, o.turning, loading);
  const notes = [
    ...(o.notes ?? []),
    ...(changed === false && !o.launched ? [noChange(o.ms, o.idleMs, !!d && differs(d))] : []),
    ...deathUnread(s),
    // what the app asked for and did not get, said with the action that asked
    ...(await failedSince(s, o.started, done, clean)),
  ];
  return reply(
    [`${done}${fg}${moving}`, ...notes, diff ?? headerOf(screen, clean)].join('\n'),
    summaryOf(clean, done, screen, {
      diff,
      d,
      fg,
      settled,
      moving: o.moving,
      changed,
      busy,
      notes,
      settleMs: o.settleMs,
      found: o.found,
      turning: o.turning,
      loading,
    }),
  );
}

/** Runs a device action with the settle and read `read` asks for; `ready`: its screen, which can come after the settle. */
async function act(
  clean: Clean,
  cleanLog: Clean,
  s: Session,
  read: ReadMode,
  run: (o: ActOptions) => Promise<ActResult | TextResult>,
  done: string | ((r: ActResult | TextResult) => string),
  found: () => boolean = () => false,
  ready?: (x: Screen) => boolean,
  tappedAt?: TappedAt,
  /** The action saw its own change, as a scroll by a distance measures what it moved: the screen changed by it. */
  sawOwn?: () => boolean,
) {
  const started = Date.now();
  const before = s.shown;
  const prior = s.fresh?.tree.nodes;
  // the app's process after the action comes with the answer where the device can tell it
  const pidOf = read !== 'none' && s.device.appPid ? s.appId : undefined;
  const opts: ActOptions =
    read === 'none'
      ? { settle: false, read: 'none' }
      : {
          settle: SETTLE,
          read: 'tree',
          ...(s.fresh && { before: s.fresh.hash }),
          ...(pidOf && { pidOf }),
        };
  // before the action, where not known: one read beside it took the process a crash had already restarted as the app's
  const pid =
    s.appPid ??
    (read !== 'none' && s.appId
      ? await s.device.appPid?.(s.appId).catch(() => undefined)
      : undefined);
  // a crash under the action is said once its process goes, where the device's answer could wait for long; the device's
  // own read after the touch can fail first, as the app it reads has just died (an iOS runner's lost connection to it)
  const action = () =>
    run(opts).catch(async (e: unknown) => {
      const app = s.appId;
      if (app && read !== 'none' && e instanceof DeviceError && e.code === 'APP_NOT_RUNNING') {
        const died = await endedUnder(s, app, pid, started, clean);
        if (died)
          throw await diedRefusal(s, app, typeof done === 'string' ? done : '', died, {
            wasPid: pid,
            since: started,
            clean,
            cleanLog,
          });
      }
      return refusedAction(e);
    });
  const { result: r, aimedAt } = await s.aiming((): Promise<ActResult> =>
    read !== 'none' && s.appId && (pid || inFront(s))
      ? watched(s, action, {
          app: s.appId,
          wasPid: pid,
          since: started,
          done: typeof done === 'string' ? done : '',
          clean,
          cleanLog,
        })
      : action(),
  );
  // the last read before the action, which a ref's lookup may have just made
  const base = aimedAt?.list ?? before;
  const app = aimedApp(s, aimedAt);
  const ran = !!app && aimedAt?.foreground === app;
  const away = read === 'none' ? aimedAway(s, aimedAt) : '';
  s.acted();
  if (read === 'none') s.skippedSettle(aimedAt?.hash);
  const said = typeof done === 'string' ? done : done(r);
  const isFound = found();
  // a text an iOS runner answered with no screen, as its own settle would outlast its time, is settled and read here;
  // an action asked to leave the screen unread (a power key's, which a look would wake) is left so
  const own =
    read === 'none' || r.tree || !('mode' in r)
      ? undefined
      : await settleRead(s).catch(() => undefined);
  const seen = read === 'none' ? undefined : r.tree ? await s.seen(r.tree) : own?.screen;
  if (!seen)
    return reply(said + away, summaryOf(clean, said, undefined, { found: isFound, fg: away }));
  const shown =
    ready && !ready(seen) ? ((await s.until(ready, SETTLE.maxMs)).screen ?? seen) : seen;
  // what the app asked for as the action began, while a capture runs, is waited for and its screen settled again
  const after = await afterRequests(s, started, clean, shown, r.settle?.settled ?? own?.settled);
  // an actionable tap that changed nothing may be answered late, where the device did not watch for that itself
  const late = await lateReaction(s, base, aimedAt, tappedAt?.(), after.screen, r.settle?.idleMs);
  const screen = late.screen;
  return afterAction(clean, cleanLog, s, said, read, screen, {
    app,
    pid,
    // an older agent says nothing of it, and is asked after the action as before
    pidNow: pidInAnswer(pidOf, r),
    before,
    base,
    prior: aimedAt?.tree.nodes ?? prior,
    settled: late.settled ?? after.settled,
    moving: r.settle?.moving,
    ms: r.settle?.ms ?? Date.now() - started,
    idleMs: late.idleMs,
    busy: busyReasons(r, screen),
    started,
    settleMs: r.settle?.ms,
    found: isFound,
    ran,
    notes: after.notes,
    seen: sawOwn?.(),
  });
}

/** What a change waits for once the device has taken it, and what its answer says if that never came. */
type Ready = { met: (x: Screen) => boolean; otherwise: string };

/** What a change did, said once the screen it left is known: none with no read. */
type Said = string | ((screen: Screen | undefined) => string);
const saidOf = (said: Said, screen?: Screen) => (typeof said === 'string' ? said : said(screen));

/**
 * What a change is compared with, whether the selected app was in front as it began, and when it began; `seen`: the
 * action confirmed its effect itself, which the screen's list may not show.
 */
type Was = {
  before: Shown;
  base: Shown;
  ran: boolean;
  since: number;
  seen?: true;
  started?: true;
  /** The screen before the change, by its nodes, where it was read since the last action. */
  prior?: Screen['tree']['nodes'] | undefined;
};

/**
 * A change on the device by its call alone, as a launch, a link or a turn, and what its answer compares with: the newest
 * read it made itself, else the last one before it, as a read beside it may already show what it did.
 */
async function changing<T>(s: Session, change: () => Promise<T>) {
  const before = s.shown;
  const prior = s.fresh?.tree.nodes;
  const since = Date.now();
  const { result, aimedAt } = await s.aiming(change);
  const ran = !!s.appId && aimedAt?.foreground === s.appId;
  return {
    result,
    was: { before, base: aimedAt?.list ?? before, ran, since, prior } satisfies Was,
  };
}

async function afterChange(
  clean: Clean,
  cleanLog: Clean,
  s: Session,
  { before, base, ran: wasInFront, since, seen, started: fresh, prior }: Was,
  said: Said,
  read: ReadMode,
  launched?: string,
  ready?: Ready,
  maxMs: number = SETTLE.maxMs,
) {
  // the app a launch started is the one whose death is looked for, whichever is selected
  const app = launched ?? s.appId;
  const ran = wasInFront || !!launched;
  const started = Date.now();
  s.acted();
  // a launch or a link may start a new process on purpose
  s.forgetProcess();
  // what the screen shows once the change has reached it, as a turn's call returns before the screen turns: what a read
  // gets meanwhile is the screen before, or a window with nothing on it yet
  const notes = ready && !(await s.until(ready.met, SETTLE.maxMs)).met ? [ready.otherwise] : [];
  if (read === 'none') {
    const died = launched && (await launchDied(s, launched, saidOf(said), since, clean, cleanLog));
    if (died) throw died;
    return reply(
      [saidOf(said), ...notes].join('\n'),
      summaryOf(clean, saidOf(said), undefined, { notes }),
    );
  }
  reportProgress('waiting for the screen to settle');
  // from the screen the change came to, as a launch's start is no page's time
  const content = await cameTo(s, prior ?? [], await settleRead(s, maxMs), started, {
    launched: !!launched,
    fresh: !!fresh,
  });
  const {
    screen,
    settled,
    notes: waited,
  } = await afterRequests(s, since, clean, content.screen, content.settled);
  return afterAction(clean, cleanLog, s, saidOf(said, screen), read, screen, {
    app,
    before,
    base,
    prior,
    settled,
    // the last settle's, a second one's where content came late
    part: s.lastSettle.moving,
    turning: s.lastSettle.turning,
    ms: Date.now() - started,
    busy: busyReasons(undefined, screen),
    // a report written while the change waited is of its death: a launch waited 15 s for an app that died at once
    started: since,
    pid: undefined,
    launched,
    ran,
    // the screen listed has the last word: a turn slower than the wait for it shows there
    notes: [
      ...(ready?.met(screen) ? [] : notes),
      ...(screen.list.length === 0 ? content.notes : []),
      ...waited,
    ],
    seen,
  });
}

/** How actions run and answer: the settle, the read it asks for, the screen and what changed on it. */
export function answersFor(ctx: ServerContext) {
  const clean = (s: string) => redact(ctx.policy, s);
  const cleanLog = (l: string) => redactLog(ctx.policy, l);
  return {
    clean,
    cleanLog,
    header: (screen: Screen) => headerOf(screen, clean),
    shorter: (d: ScreenDiff, screen: Screen) => shorter(d, screen, clean),
    left: (s: Session, screen: Screen, read: ReadMode) => leftScreen(clean, s, screen, read),
    noticed,
    info,
    show,
    summary: (done: string, screen?: Screen, o?: Findings) => summaryOf(clean, done, screen, o),
    act: (
      s: Session,
      read: ReadMode,
      run: (o: ActOptions) => Promise<ActResult | TextResult>,
      done: string | ((r: ActResult | TextResult) => string),
      found?: () => boolean,
      ready?: (x: Screen) => boolean,
      tappedAt?: TappedAt,
      seen?: () => boolean,
    ) => act(clean, cleanLog, s, read, run, done, found, ready, tappedAt, seen),
    settleRead,
    changing,
    afterChange: (
      s: Session,
      was: Was,
      said: Said,
      read: ReadMode,
      launched?: string,
      ready?: Ready,
      maxMs?: number,
    ) => afterChange(clean, cleanLog, s, was, said, read, launched, ready, maxMs),
  };
}

export type Answers = ReturnType<typeof answersFor>;
