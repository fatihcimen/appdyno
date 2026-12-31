import type { PlatformScreen, Screen, SystemAlert } from '@appdyno/core';
import { NODE_FLAGS, type Point, type Tree } from '@appdyno/protocol';
import { ALLOW_POWER, approvePower, asksOf, powerAllowed } from './approval.js';
import { heldTo } from './other-apps.js';
import { byPerson, type Policy } from './policy.js';
import { BUTTONS, LEAVES, SIDE_KEYS } from './keys.js';
import { systemAsks } from './noticed.js';
import {
  inAlert,
  namesControl,
  overTheApp,
  powerGuard,
  type Input,
  type InputGuard,
} from './power.js';
import { windowAt } from './power-tree.js';
import type { Session } from './session.js';
import { ToolError } from './tool.js';

const APPLICATION_WINDOW = 1;

/** The app in front on a read: the top window of an app's own, not one a person uses over it. */
export const appInFront = (tree: Tree, port: PlatformScreen) =>
  tree.windows
    .map((w, i) => ({ w, i }))
    .filter(({ w, i }) => w.type === APPLICATION_WINDOW && !port.overApp(tree, i))
    .sort((a, b) => b.w.layer - a.w.layer)[0]?.w.pkg;

/**
 * Under `--allow-apps`, why an input lands outside the allowed apps, or undefined where it does not: in an allowed app's
 * window, or in one a person uses over an allowed app in front (its keyboard, a permission or system alert, the share
 * sheet). A touch goes by the window under it; a key or typing by the window with the focus. Android lists no window
 * under a permission prompt or a share sheet, which take the whole list: the app in front is then `before`, the one an
 * earlier read saw there.
 */
export function outsideApps(
  apps: string[],
  tree: Tree,
  port: PlatformScreen,
  input: Input,
  before?: string,
): { what: string; allow: string | undefined } | undefined {
  const allowed = (pkg: string | undefined) => !!pkg && apps.includes(pkg);
  const over = (i: number) => port.overApp(tree, i);
  const front = appInFront(tree, port) ?? before;
  const judge = (i: number) => {
    const pkg = tree.windows[i]?.pkg;
    if (allowed(pkg) || (pkg && over(i) && allowed(front))) return undefined;
    if (!pkg) return { where: "no app's window", allow: undefined };
    return over(i)
      ? { where: `${pkg} over ${front ?? "no app's window"}`, allow: front }
      : { where: pkg, allow: pkg };
  };
  const how = input.types ? 'typing' : input.key ? `the ${input.key} key` : 'a touch';
  const focused = tree.windows.findIndex((w) => w.focused);
  const windows = input.points.length
    ? input.points.map((p) => windowAt(tree, p) ?? -1)
    : [focused >= 0 ? focused : tree.windows.findIndex((w) => w.pkg === front)];
  for (const i of windows) {
    const out = judge(i);
    if (out) return { what: `${how} lands in ${out.where}`, allow: out.allow };
  }
  return undefined;
}

/**
 * A touch on what iOS's home screen app shows over the app and no read of the screen holds, Notification Center, or
 * Control Center under an alert: a control of the home screen app's read there that is no alert's.
 */
async function homeTouched(s: Session, screen: Screen, input: Input, front: string | undefined) {
  const over = input.points.length ? await overTheApp(s, screen) : undefined;
  if (!over) return undefined;
  const control = (p: Point) =>
    over.nodes.some(
      (n, i) =>
        (n.f & NODE_FLAGS.clickable) !== 0 &&
        (n.f & NODE_FLAGS.visible) !== 0 &&
        p.x >= n.b[0] &&
        p.x <= n.b[2] &&
        p.y >= n.b[1] &&
        p.y <= n.b[3] &&
        !inAlert(over, i),
    );
  const pkg = over.windows[0]?.pkg ?? 'the home screen app';
  return input.points.some(control)
    ? { what: `a touch lands in ${pkg} over ${front ?? "no app's window"}`, allow: pkg }
    : undefined;
}

/** Whether an app is an allowed one. */
export const mayTouch =
  ({ apps }: Policy) =>
  (app: string) =>
    apps.length === 0 || apps.includes(app);

/**
 * The guard of every input of a session, under `--allow-apps` or with the use of other apps turned off: one that lands
 * outside the apps it is held to is refused.
 */
export const appsGuard =
  (policy: Policy): InputGuard =>
  async (s, input) => {
    const held = heldTo(policy, s.openedApp);
    if (!held) return;
    // what leaves a screen, and the side keys, are the home key's flag's and the power guard's
    if (input.key && (LEAVES.has(input.key) || SIDE_KEYS.has(input.key))) return;
    // the read the power guard judges by too: one read for both
    // shortcut: the read a touch was aimed by, up to 20 s old where no client of this server acted since
    // (Session.beforeTouch, Session.fresh): an app that opens another by itself
    // after it lets one touch by x,y reach that one; read justNow here if that must be closed, at a read per touch
    const screen = s.fresh ?? (await s.current());
    const before = s.shownApp ?? s.appId;
    const out =
      outsideApps(held.apps, screen.tree, s.device.platformScreen, input, before) ??
      (await homeTouched(s, screen, input, before));
    if (out)
      throw new ToolError(
        `${out.what}${held.not}`,
        'POLICY_DENIED',
        `${held.leave}; ${byPerson(held.allow(out.allow))}`,
      );
  };

/** What a person can do in place of a press by name, which no look at the screen can judge. */
const BY_NAME_AHEAD = `a press by name has no place on the screen to tell a power, emergency, erase or call control by: tap_element looks at the screen, and goes where it is an app's own; a person allows them ahead in this server's own command line: ${ALLOW_POWER}`;

/**
 * An element pressed by its words or id alone, as an iPhone's inspector does, may be any app's and any control: refused
 * where the server holds to an app, and by its words on a phone where they are those of a control left to a person; each
 * is asked of the person under `--ask`.
 */
async function pressedByName(policy: Policy, s: Session, name: string) {
  const held = heldTo(policy, s.openedApp);
  const [why, how] = held
    ? policy.apps.length > 0
      ? [`it may land outside the allowed apps (${policy.apps.join(', ')})`, held.allow(undefined)]
      : ['it may land outside the selected app', held.allow(undefined)]
    : [policy.allowHome ? undefined : 'it may leave the app', 'by starting it without --no-home'];
  if (why)
    throw new ToolError(
      `a press by name is off on this server: ${why}`,
      'POLICY_DENIED',
      byPerson(how),
    );
  if (powerAllowed(policy, s) || (!asksOf(policy) && !namesControl(name))) return;
  await approvePower(
    policy,
    s,
    `the element ${JSON.stringify(name)}, pressed by name with no look at what it is`,
    BY_NAME_AHEAD,
  );
}

/**
 * While a system alert stands over the app on the read an input is aimed by, one that would not land on the alert is
 * refused: the app under it takes no touch, a key or typing would go to the alert, and the iOS runner's XCTest answered
 * it by itself before such an input. A touch on the alert goes, `answer_alert`'s and one aimed at its button, and so
 * do the device's own buttons.
 */
async function underAlert(s: Session, input: Input) {
  if (!input.types && input.points.length === 0 && BUTTONS.has(input.key ?? '')) return;
  const screen = await s.current();
  const port = s.device.platformScreen;
  const asks = port.systemAlert(screen.tree, screen.elements);
  const t = screen.tree;
  // the home screen app read alone, as when the app under the alert has gone: the alert is a node of its one window
  const alone = !t.windows.some((_, i) => port.overApp(t, i));
  const onIt = (p: Point) =>
    port.overApp(t, windowAt(t, p) ?? -1) ||
    (alone &&
      t.nodes.some(
        (n) =>
          /^(Alert|Sheet)$/.test(n.c) &&
          p.x >= n.b[0] &&
          p.x <= n.b[2] &&
          p.y >= n.b[1] &&
          p.y <= n.b[3],
      ));
  if (!asks || (!input.types && input.points.length > 0 && input.points.every(onIt))) return;
  throw alertRefusal(asks, input.types ? 'typing' : input.key ? `the ${input.key} key` : 'a touch');
}

/** An input `how` would go, refused under a system alert by the alert's words and buttons. */
export const alertRefusal = (asks: SystemAlert, how: string) =>
  new ToolError(
    `${how} would reach a system alert, not the app, so nothing was sent: ${systemAsks(asks)}`,
    'NOT_FOUND',
  );

/**
 * The system alert an element aimed at on `screen` lies under, where one stands over the app and the element is the app's:
 * its middle may lie under the alert's own button, which the touch would then press.
 */
export function alertOver(port: PlatformScreen, screen: Screen, ref: string) {
  const asks = port.systemAlert(screen.tree, screen.elements);
  const pkg = screen.elements.find((e) => e.ref === ref)?.pkg;
  const t = screen.tree;
  // shortcut: in a read of the home screen app alone the app's elements carry its id too and pass here, where the point
  // guard still holds them off all but the alert's box; tell them by the alert's subtree if that read must be closed too
  return asks && !t.windows.some((w, i) => w.pkg === pkg && port.overApp(t, i)) ? asks : undefined;
}

/**
 * Every input of a session passes the allowed apps, the power guard, then a system alert, all by one read: what the home
 * screen app shows beside an alert and no read has, as Control Center, is the first two's.
 */
export const inputGuard = (policy: Policy): InputGuard => {
  const apps = appsGuard(policy);
  const power = powerGuard(policy);
  return async (s, input) => {
    if (input.named !== undefined) return pressedByName(policy, s, input.named);
    await apps(s, input);
    await power(s, input);
    await underAlert(s, input);
  };
};
