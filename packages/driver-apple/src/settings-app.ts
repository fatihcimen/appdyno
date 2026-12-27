import {
  PasscodeWanted,
  sleep,
  type ActOptions,
  type SettingName,
  type SettingsPage,
} from '@appdyno/core';
import {
  DeviceError,
  NODE_FLAGS,
  type ActParams,
  type Point,
  type Tree,
  type WireNode,
} from '@appdyno/protocol';

/** A finger's way across the screen, each point at its time from the first. */
export type Path = { x: number; y: number; t: number }[];

/**
 * What driving the Settings app takes of a device, each by its runner, as a person's hands: what it touches it finds by
 * its id, by its place among its kind, or by words the phone's own language does not change, and never by a place on
 * the screen known beforehand.
 */
export type SettingsHands = {
  /** Settings at one of its pages, by its link, in front. */
  open(page: SettingsPage): Promise<void>;
  /** What Settings shows, past a lock screen. `told`: under an alert of the system's with one button too, which tells. */
  read(told?: boolean): Promise<Tree>;
  /** `asked`: the page as it was read with the question this touch answers. */
  tap(at: Point, asked?: Tree): Promise<void>;
  /** A finger put down, moved and lifted: a scroll, or a row dragged by its handle. */
  drag(path: Path): Promise<void>;
  /**
   * A tap after which the phone restarts, as Settings warns: back once Settings reads again, whatever ended meanwhile.
   * `maybe`: one that may not restart it, back once Settings' process has stood that long.
   */
  restarting(at: Point, maybe?: boolean, asked?: Tree): Promise<void>;
  /** Text that takes the place of what the field at a point holds. */
  type(at: Point, text: string): Promise<void>;
  /** Settings at a page under a section, by a link of its own, where the device takes one: an iPhone does. */
  link?(url: string): Promise<void>;
};

/** `run` with the phone's Settings app driven by the runner, as a person's hands drive it. */
export type InSettings = <T>(run: (h: SettingsHands) => Promise<T>) => Promise<T>;

/** An alert on the screen: its words where the tree has them, its buttons, and whether it is of the app in front. */
export function alertOn(t: Tree) {
  const alert = t.nodes.find((n) => n.c === 'Alert' || n.c === 'Sheet');
  if (!alert) return undefined;
  const within = (n: WireNode) => {
    const [l, top, r, bottom] = alert.b;
    return n.w === alert.w && n.b[0] >= l && n.b[2] <= r && n.b[1] >= top && n.b[3] <= bottom;
  };
  const buttons = t.nodes.filter((n) => n.c === 'Button' && within(n));
  const words =
    said(alert) || t.nodes.filter((n) => n.c === 'StaticText' && within(n)).map(said)[0];
  const pkg = t.windows[alert.w]?.pkg;
  const own = !pkg || pkg === t.windows[0]?.pkg;
  return {
    words,
    buttons,
    own,
    key: JSON.stringify([pkg, words, buttons.map((n) => [said(n), n.b])]),
  };
}
type Alert = NonNullable<ReturnType<typeof alertOn>>;

/** An alert stands over Settings that no touch of this tool's brought: whatever it asks is a person's to answer. */
export class AlertOver extends DeviceError {
  constructor(alert: Alert) {
    const what = alert.words ? `"${alert.words}"` : 'whose words only a screenshot shows';
    const buttons = alert.buttons.map(said).join(' and ') || 'no button read';
    super(
      'PERMISSION_REQUIRED',
      `an alert is over Settings that appdyno did not ask for, ${what}, with ${buttons}: it was not touched`,
      'the person answers it, never an agent: tell them what it says, and make the same call again once it is gone. It may ask about an account, a payment or an update, and Allow or OK there is their word',
    );
  }
}

/** Refuses a page an alert stands on: before a walk's first touch, whoever's it is. */
export function noAlert(t: Tree) {
  const alert = alertOn(t);
  if (alert) throw new AlertOver(alert);
  return t;
}

/**
 * Hands that see an alert before they touch: one comes at any moment, as an account's sign-in request does, and its
 * Allow may stand where a walk's own button is. The screen is read again before each touch, which goes out only where
 * no alert stands, or the very one the touch answers does; under one of the system's no page is read as Settings'.
 */
export function careful(h: SettingsHands): SettingsHands {
  const read = async (told = false) => {
    const t = await h.read(told);
    const alert = alertOn(t);
    if (alert && !alert.own && !(told && alert.buttons.length === 1)) throw new AlertOver(alert);
    return t;
  };
  const sure = async (asked?: Tree) => {
    const was = asked && alertOn(asked);
    const now = alertOn(await h.read(true));
    if (now?.key === was?.key) return;
    if (now) throw new AlertOver(now);
    throw new DeviceError(
      'UNSUPPORTED',
      'the question Settings asked is gone: nothing was touched',
    );
  };
  /** Settings opened: over an alert it would only stand behind it. One not read yet, as past a restart, is read then. */
  const seen = () =>
    read().catch((e: unknown) => {
      if (e instanceof AlertOver) throw e;
    });
  return {
    read,
    open: (page) => seen().then(() => h.open(page)),
    ...(h.link && { link: (url: string) => seen().then(() => h.link?.(url)) }),
    tap: (at, asked) => sure(asked).then(() => h.tap(at)),
    drag: (path) => sure().then(() => h.drag(path)),
    type: (at, text) => sure().then(() => h.type(at, text)),
    restarting: (at, maybe, asked) => sure(asked).then(() => h.restarting(at, maybe)),
  };
}

/**
 * `run`, and Settings left after it, whatever it ended in: but the page that asks a person for the passcode stays, and
 * so does an alert that is theirs to answer.
 */
export async function leavingAfter<T>(run: () => Promise<T>, leave: () => Promise<unknown>) {
  let asks = false;
  try {
    return await run();
  } catch (e) {
    asks = e instanceof PasscodeWanted || e instanceof AlertOver;
    throw e;
  } finally {
    if (!asks) await leave();
  }
}

/** What the hands take of an iOS device driven by its runner. */
export type Driven = {
  openSettings(to: { page: SettingsPage }): Promise<unknown>;
  tree(): Promise<Tree>;
  act(action: ActParams, opts?: ActOptions): Promise<unknown>;
  typeText(text: string, opts: { at: Point; replace: true } & ActOptions): Promise<unknown>;
};

/** How long a restart is waited for, from the answer Settings asked for until the phone answers reads again. */
const RESTART_MS = 180_000;
/** Where Settings' process cannot be told apart, the time a restart takes to begin. */
const RESTART_BEGINS_MS = 10_000;
const LOOK_MS = 1_500;
/** How often Settings is opened before its failure is said. */
const OPEN_TRIES = 10;
/** What opening Settings again would not change. */
const REFUSALS = new Set(['UNSUPPORTED', 'INVALID_ARGUMENT']);
/** What a tap settles by in Settings, whose pages slide in: the runner's own wait for a still screen. */
const SETTLED: ActOptions = { settle: {}, read: 'none' };

/**
 * The hands of a device's runner in Settings. A restart is told by Settings' process, `settingsPid`, ending: the runner
 * goes with it, and a read past it starts the runner again, as any read that lost its runner does.
 */
export function handsOf(d: Driven, settingsPid: () => Promise<number>): SettingsHands {
  return {
    open: async (page) => {
      // just past a restart a simulator's services may not answer yet: simctl spawn said it could not reach its helper
      for (let tries = 1; ; tries++) {
        try {
          await d.openSettings({ page });
          return;
        } catch (e) {
          const refused = e instanceof DeviceError && REFUSALS.has(e.code);
          if (refused || tries >= OPEN_TRIES) throw e;
          await sleep(LOOK_MS);
        }
      }
    },
    read: () => d.tree(),
    tap: async (at) => {
      await d.act({ kind: 'tap', ...at }, SETTLED);
    },
    drag: async (path) => {
      await d.act({ kind: 'gesture', pointers: [path] }, SETTLED);
    },
    type: async (at, text) => {
      await d.typeText(text, { at, replace: true, ...SETTLED });
    },
    restarting: async (at, maybe = false) => {
      const before = await settingsPid().catch(() => 0);
      // the runner may go with the restart before it answers the touch
      await d.act({ kind: 'tap', ...at }, { settle: false, read: 'none' }).catch(() => undefined);
      const end = Date.now() + RESTART_MS;
      const stood = Date.now() + RESTART_BEGINS_MS;
      if (!before) await sleep(RESTART_BEGINS_MS);
      while (before && (await settingsPid().catch(() => 0)) === before) {
        if (maybe && Date.now() >= stood) return;
        if (Date.now() >= end)
          throw new DeviceError(
            'UNSUPPORTED',
            `the phone did not restart within ${RESTART_MS / 1000} s of the answer Settings asked for`,
          );
        await sleep(LOOK_MS);
      }
      for (;;) {
        try {
          await d.tree();
          return;
        } catch (e) {
          // a passcode after the restart is the caller's to type, by the saved one
          if (e instanceof DeviceError && e.code === 'DEVICE_LOCKED') throw e;
          if (Date.now() >= end)
            throw new DeviceError(
              'AGENT_UNAVAILABLE',
              `the phone restarted as Settings said it would, and its runner did not answer again within ${RESTART_MS / 1000} s: ${e instanceof Error ? e.message : String(e)}`,
            );
          await sleep(LOOK_MS);
        }
      }
    },
  };
}

/** The conditions an iPhone's Settings app holds, read and set there by the runner. */
export const IN_SETTINGS_APP: ReadonlySet<SettingName> = new Set<SettingName>([
  'web_inspector',
  'auto_lock',
  'assistive_touch',
]);

/** How many scrolls a page is looked over for a row: Select Region is some 30 screens, and Apps grows with what is installed. */
const SCROLLS = 48;
/** A page that is still coming in is read again this many times, this far apart, before it is scrolled. */
const COMING = 3;
const COMING_MS = 500;
/** Where a row stands well clear of a bar over the page, as a share of the screen's height. */
const CLEAR_TOP = 0.15;
const CLEAR_BOTTOM = 0.8;

export const centre = (n: WireNode): Point => ({
  x: (n.b[0] + n.b[2]) / 2,
  y: (n.b[1] + n.b[3]) / 2,
});
export const has = (n: WireNode, flag: number) => (n.f & flag) !== 0;
/** What a node says: its label, else its value. */
export const said = (n: WireNode) => n.d ?? n.t ?? '';
const screenOf = (t: Tree) => t.windows[0]?.b ?? [0, 0, 0, 0];
/** Whether `n` stands within the rows `row` spans, as a control in its row does. */
export const inRow = (n: WireNode, row: WireNode) =>
  n !== row && n.b[1] >= row.b[1] - 1 && n.b[3] <= row.b[3] + 1;

/** The ids a page shows, for a refusal that says what was there: the owner's day reads them. */
export const idsOn = (t: Tree) =>
  [...new Set(t.nodes.flatMap((n) => (n.id ? [n.id] : [])))].slice(0, 40);

export const notOnPage = (what: string, t: Tree) =>
  new DeviceError(
    'UNSUPPORTED',
    `Settings shows no ${what}: its page has ${idsOn(t).join(', ') || 'no ids'}`,
  );

/** A drag that moves a page by `span` of the screen, half by default: upward shows what is below. */
export function scroll(t: Tree, upward = true, span = 0.5): Path {
  const [l, top, r, bottom] = screenOf(t);
  const x = (l + r) / 2;
  const [from, to] = upward ? [0.5 + span / 2, 0.5 - span / 2] : [0.5 - span / 2, 0.5 + span / 2];
  const y = (k: number) => top + (bottom - top) * k;
  // held still at its end, so that the page stops where the finger does
  return [
    { x, y: y(from), t: 0 },
    { x, y: y(to), t: 400 },
    { x, y: y(to), t: 550 },
  ];
}

/**
 * Where a navigation bar ends, or what is pinned under it: a node from the page's left edge at the bar's foot, shorter
 * than `row`, as the section's letter Select Region pins there once its list scrolls.
 */
const barEnd = (t: Tree, bar: WireNode, row: WireNode) =>
  Math.max(
    bar.b[3],
    ...t.nodes
      .filter(
        (n) =>
          Math.abs(n.b[1] - bar.b[3]) <= 1 &&
          n.b[0] <= bar.b[0] + 1 &&
          n.b[3] - n.b[1] < row.b[3] - row.b[1],
      )
      .map((n) => n.b[3]),
  );

/**
 * Whether a row stands clear of the bars over a page: its centre below what is pinned under the navigation bar too,
 * where a simulator's fling left United States with a touch at its centre choosing nothing.
 */
const clear = (t: Tree, n: WireNode) => {
  const [, top, , bottom] = screenOf(t);
  const y = centre(n).y;
  const bars = t.nodes.filter((b) => b.c === 'NavigationBar').map((b) => barEnd(t, b, n));
  return (
    y > Math.max(top + (bottom - top) * CLEAR_TOP, ...bars) &&
    y < top + (bottom - top) * CLEAR_BOTTOM
  );
};

/** More nodes of one kind than this at one place are a pile of rows off the screen. */
const PILED = 3;

/**
 * What is on the screen: a long list holds its rows off it too, unseen at places of no use, or seen and piled up
 * hundreds deep at its top, as Add Language's on iOS 27, where a tap lands on its title.
 */
export function onScreen(nodes: WireNode[]) {
  const at = (n: WireNode) => `${n.c} ${n.b.join()}`;
  const piles = new Map<string, number>();
  for (const n of nodes) piles.set(at(n), (piles.get(at(n)) ?? 0) + 1);
  return nodes.filter((n) => has(n, NODE_FLAGS.visible) && (piles.get(at(n)) ?? 0) <= PILED);
}

/**
 * The node `find` takes on the page, scrolled to where it stands clear: `upward` while it is not there, or `toward` it
 * where that says which way, and back where a scroll carried it off the screen. Refused, with the page's ids, where the
 * page ends without it.
 */
export async function seek(
  h: SettingsHands,
  find: (t: Tree) => WireNode | undefined,
  what: string,
  toward?: (t: Tree) => boolean | undefined,
): Promise<{ node: WireNode; tree: Tree }> {
  /** The page before the last scroll, and as the last read had it. */
  let scrolled: string | undefined;
  let last: string | undefined;
  /** The way the last scroll went, and how far a scroll goes. */
  let way: boolean | undefined;
  let span = 0.5;
  /** Whether the read before the last scroll had the row, and the way back to one that scroll carried off the screen. */
  let had = false;
  let back: boolean | undefined;
  const seen = (r: Tree) => ({ ...r, nodes: onScreen(r.nodes) });
  /** A read once the page holds still: a list still gliding from a scroll takes a touch as a stop, not a choice. */
  const still = async () => {
    let r = seen(await h.read());
    for (let glide = 0; glide < COMING; glide++) {
      const again = seen(await h.read());
      if (again.hash === r.hash) return again;
      r = again;
    }
    return r;
  };
  let t = seen(await h.read());
  for (let look = 0; look < COMING + SCROLLS; look++) {
    const node = find(t);
    // at the page's end a row may stay low, where it is still the one to touch
    if (node && (clear(t, node) || t.hash === scrolled)) return { node, tree: t };
    if (!node && t.hash === scrolled) break;
    // a page that still moves is still coming in: SwiftUI's fill theirs after they slide in
    if (!node && t.hash !== last && look < COMING) {
      last = t.hash;
      await sleep(COMING_MS);
      t = seen(await h.read());
    } else {
      if (!node && had) back = !way;
      scrolled = last = t.hash;
      const [, top, , bottom] = screenOf(t);
      const middle = (top + bottom) / 2;
      const upward = node ? centre(node).y > middle : (back ?? toward?.(t) ?? true);
      // a list a simulator flings goes past the row, as at Select Region's end: each way back goes half as far
      if (way !== undefined && upward !== way) span /= 2;
      way = upward;
      had = node !== undefined;
      // a row seen goes as far as the middle, no further: a phone's list carries a half screen's drag on past one just
      // under the band, off the screen, as iPhone Duo's Add Language in region US
      const by = node ? Math.min(span, Math.abs(centre(node).y - middle) / (bottom - top)) : span;
      await h.drag(scroll(t, upward, by));
      t = await still();
    }
  }
  throw notOnPage(what, t);
}

export const byId = (id: string) => (t: Tree) => t.nodes.find((n) => n.id === id);

/** A touch that opens another page, which then reads otherwise than `was`; refused where it stays. */
export async function opens(h: SettingsHands, at: Point, was: string, what: string) {
  await h.tap(at);
  for (let look = 0; look < COMING; look++) {
    const t = await h.read();
    if (t.hash !== was) return;
    await sleep(COMING_MS);
  }
  throw notOnPage(what, await h.read());
}

/**
 * The page a row leads to, by the rows' ids from the page's link, each touched in turn: each page is seen to come, so
 * that a switch is never looked for on the page before.
 */
export async function walk(h: SettingsHands, page: SettingsPage, rows: readonly string[]) {
  await h.open(page);
  for (const id of rows) {
    const { node, tree } = await seek(h, byId(id), `row ${id}`);
    await opens(h, centre(node), tree.hash, `page under row ${id}`);
  }
}
