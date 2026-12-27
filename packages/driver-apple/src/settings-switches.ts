import { sleep, type SettingName, type SettingsPage } from '@appdyno/core';
import { DeviceError, NODE_FLAGS, type Tree, type WireNode } from '@appdyno/protocol';
import { on } from './manage.js';
import {
  byId,
  centre,
  has,
  inRow,
  notOnPage,
  opens,
  said,
  seek,
  walk,
  type SettingsHands,
} from './settings-app.js';

/** A switch where Settings draws it, and how it is found: by its ids, else beside its neighbour's, else first on its page. */
type Toggle = {
  what: string;
  page: SettingsPage;
  rows: readonly string[];
  ids: readonly string[];
  /** The id of the switch that comes right after it, where its own id is not known. */
  before?: string;
  /** It is the page's first switch, where its own id is not known. */
  first?: true;
  /** Its page's own link, which an iPhone of iOS 27.2.1 opened. */
  link: string;
};

/**
 * Each switch, by what iOS 27's Settings has: the rows' ids were read on a simulator's Settings, in the specifiers its
 * bundles hold and on an iPhone of iOS 27.2.1. Web Inspector's own id is not shown on a simulator, which lists none:
 * Remote Automation's comes right after it on a phone. AssistiveTouch's page is a SwiftUI one whose switch comes first.
 */
const TOGGLES = {
  web_inspector: {
    what: "Safari's Web Inspector switch",
    page: 'apps',
    rows: ['com.apple.mobilesafari', 'ADVANCED'],
    link: 'prefs:root=SAFARI&path=ADVANCED',
    ids: ['RemoteInspectorEnabled', 'REMOTE_INSPECTOR_ENABLED', 'WEB_INSPECTOR'],
    before: 'REMOTE_AUTOMATION_ENABLED',
  },
  assistive_touch: {
    what: 'the AssistiveTouch switch',
    page: 'accessibility',
    rows: ['TOUCH_REACHABILITY_TITLE', 'AIR_TOUCH_TITLE'],
    link: 'prefs:root=ACCESSIBILITY&path=TOUCH_REACHABILITY_TITLE/AIR_TOUCH_TITLE',
    ids: ['EnableAssistiveTouchSpecifier', 'AIR_TOUCH_TITLE', 'ASSISTIVE_TOUCH', 'AssistiveTouch'],
    first: true,
  },
} satisfies Record<string, Toggle>;

const switches = (t: Tree) => t.nodes.filter((n) => has(n, NODE_FLAGS.checkable));

/** The switch of `toggle` on its page: one of its ids, or a switch in the row that has one, or by its place. */
export function switchOf(toggle: Toggle, t: Tree): WireNode | undefined {
  const all = switches(t);
  const own = t.nodes.filter((n) => n.id && toggle.ids.includes(n.id));
  const found =
    own.find((n) => has(n, NODE_FLAGS.checkable)) ??
    own.flatMap((row) => all.filter((s) => inRow(s, row)))[0];
  if (found) return found;
  if (toggle.before) {
    const next = all.findIndex(
      (s) => s.id === toggle.before || t.nodes.some((r) => r.id === toggle.before && inRow(s, r)),
    );
    return next > 0 ? all[next - 1] : undefined;
  }
  return toggle.first ? all[0] : undefined;
}

/**
 * Where a switch takes a touch: an iPhone's Settings gives its row a switch the width of the row, whose middle takes
 * none, and the knob inside it a switch of its own.
 */
export const knobOf = (s: WireNode, t: Tree) =>
  switches(t).find((k) => {
    // its knob stands a few points past its right edge
    const { x, y } = centre(k);
    return (
      k !== s &&
      k.b[2] - k.b[0] < s.b[2] - s.b[0] &&
      x >= s.b[0] &&
      x <= s.b[2] &&
      y >= s.b[1] &&
      y <= s.b[3]
    );
  }) ?? s;

const reads = (s: WireNode) => (has(s, NODE_FLAGS.checked) || s.t === '1' ? 'on' : 'off');

async function toggleNow(h: SettingsHands, toggle: Toggle) {
  // straight to its page by its link, where the device takes one: Apps scrolled down to Safari took a phone 45 s. There
  // it is found by its own id alone, as a page the link did not reach has a first switch too
  if (h.link) {
    await h.link(toggle.link);
    const own = (t: Tree) =>
      t.nodes.some((n) => n.id && toggle.ids.includes(n.id)) ? switchOf(toggle, t) : undefined;
    const there = await seek(h, own, toggle.what).catch(() => undefined);
    if (there) return there;
  }
  await walk(h, toggle.page, toggle.rows);
  return seek(h, (t) => switchOf(toggle, t), toggle.what);
}

/** How long a switch is read again after a tap until it reads as tapped. */
const FLIPS = 4;
const FLIP_MS = 500;

async function setToggle(h: SettingsHands, toggle: Toggle, value: string) {
  const want = on(value, 'on', 'off');
  const { node, tree } = await toggleNow(h, toggle);
  if (reads(node) === want) return;
  if (!has(node, NODE_FLAGS.enabled))
    throw new DeviceError(
      'UNSUPPORTED',
      `${toggle.what} stands greyed on this iPhone: it cannot be turned ${want} here`,
    );
  await h.tap(centre(knobOf(node, tree)));
  for (let look = 0; look < FLIPS; look++) {
    const now = switchOf(toggle, await h.read());
    if (now && reads(now) === want) return;
    await sleep(FLIP_MS);
  }
}

/** Auto-Lock's time, as its menu writes one in any language: 30 is seconds, the others minutes; none without a digit. */
export function lockTimeOf(words: string): string | undefined {
  const n = /\d+/.exec(words)?.[0];
  if (n === undefined) return undefined;
  return Number(n) >= 30 ? `${n}s` : `${n}m`;
}

/** A time as `set` takes it: `never`, `30s`, or minutes, `5` as well as `5m`. */
export function lockTimeAsked(value: string) {
  const v = value.trim().toLowerCase();
  if (v === 'never') return v;
  const m = /^(\d+)\s*(s|m|min)?$/.exec(v);
  if (!m)
    throw new DeviceError(
      'INVALID_ARGUMENT',
      `auto_lock: never, 30s or minutes as 5m, not ${value}`,
    );
  return `${m[1] ?? ''}${m[2] === 's' ? 's' : 'm'}`;
}

/** Auto-Lock's row on Display & Brightness, by its id, which iOS 27's specifier gives it. */
const AUTOLOCK = 'AUTOLOCK';

/**
 * The row's time, from its words: its title has no digit, and a value with none is Never. A row that says one thing alone
 * says no time.
 */
export function rowTime(row: WireNode, t: Tree) {
  const words = [
    ...new Set([row.t, row.d, ...t.nodes.filter((n) => inRow(n, row)).map(said)].filter(Boolean)),
  ];
  const timed = words.find((w) => /\d/.test(w ?? ''));
  if (timed) return lockTimeOf(timed);
  return words.length >= 2 ? 'never' : undefined;
}

/** The menu's choices, each a row whose words read as a time: Never alone has no digit, so one row without is it. */
function lockChoices(t: Tree) {
  const rows = t.nodes.filter((n) => n.c === 'Cell');
  const timed = rows.flatMap((n) => {
    const words = said(n);
    return /\d/.test(words) ? [{ node: n, time: lockTimeOf(words) ?? '' }] : [];
  });
  const never = rows.filter((n) => !/\d/.test(said(n)) && said(n).trim());
  return [...timed, ...(never.length === 1 && never[0] ? [{ node: never[0], time: 'never' }] : [])];
}

async function lockRow(h: SettingsHands) {
  await h.open('display');
  return seek(h, byId(AUTOLOCK), 'Auto-Lock row');
}

async function readLock(h: SettingsHands) {
  const { node, tree } = await lockRow(h);
  const time = rowTime(node, tree);
  if (!time) throw notOnPage('time in its Auto-Lock row', tree);
  return time;
}

async function setLock(h: SettingsHands, value: string) {
  const want = lockTimeAsked(value);
  const { node, tree } = await lockRow(h);
  if (rowTime(node, tree) === want) return;
  // Low Power Mode holds it at 30 seconds, and a profile may hold it too: the row is then greyed
  if (!has(node, NODE_FLAGS.enabled))
    throw new DeviceError(
      'UNSUPPORTED',
      'this iPhone holds its Auto-Lock where it is (Low Power Mode keeps it at 30 seconds): turn that off first',
    );
  await opens(h, centre(node), tree.hash, 'Auto-Lock menu');
  const { node: choice } = await seek(
    h,
    (t) => lockChoices(t).find((c) => c.time === want)?.node,
    `Auto-Lock time ${want}`,
  );
  await h.tap(centre(choice));
}

/** The times Auto-Lock's own menu lists on this device: an iPad's are not an iPhone's. */
export async function lockTimes(h: SettingsHands) {
  const { node, tree: page } = await lockRow(h);
  await opens(h, centre(node), page.hash, 'Auto-Lock menu');
  const { tree } = await seek(h, (t) => lockChoices(t)[0]?.node, 'Auto-Lock menu');
  return lockChoices(tree).map((c) => c.time);
}

/** A condition held in the Settings app, as it reads there. */
export function readInSettings(h: SettingsHands, name: SettingName): Promise<string> {
  if (name === 'auto_lock') return readLock(h);
  const toggle = TOGGLES[name as keyof typeof TOGGLES];
  return toggleNow(h, toggle).then(({ node }) => reads(node));
}

/** A condition held in the Settings app, set there as a person sets it; the caller reads it back. */
export function setInSettings(h: SettingsHands, name: SettingName, value: string): Promise<void> {
  if (name === 'auto_lock') return setLock(h, value);
  return setToggle(h, TOGGLES[name as keyof typeof TOGGLES], value);
}
