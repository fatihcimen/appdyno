import {
  alertButtonOf,
  alertOf,
  packageOf,
  personNeeded,
  type PlatformScreen,
} from '@appdyno/core';
import type { Tree } from '@appdyno/protocol';
import { pageToCome } from './web-page.js';

const INPUT_METHOD_WINDOW = 2;
const SYSTEM_WINDOW = 3;
const SYSTEM_UI = 'com.android.systemui';
const SYSTEM_DIALOGS =
  /^(android|com\.(google\.)?android\.(permissioncontroller|packageinstaller))$/;
const PERMISSION_PACKAGES = /^com\.(google\.)?android\.permissioncontroller$/;
/** The share sheet from Android 14 on, an app of its own; before it the chooser is `android`'s. */
const SHARE_SHEET = 'com.android.intentresolver';
/** The buttons that grant, the least first: only this time, while using the app, allow, and all where a picker is the other. */
const ALLOWS = ['_one_time', '_foreground_only', '', '_all'].map(
  (grant) => new RegExp(`:id/permission_allow${grant}_button$`),
);
const DENY = /:id\/permission_deny(_and_dont_ask_again)?_button$/;
const STATUS_BAND_DP = 56;
/**
 * The notification shade's views. Its window shows quick settings, the shade pulled down, and a heads-up banner, where
 * an Android 37 emulator read it at the banner's place alone with all its views; the status bar's window has none.
 */
const SHADE_VIEWS =
  /^com\.android\.systemui:id\/(notification_panel|notification_stack_scroller|qs_frame)$/;
/**
 * The status bar's own views. Up to Android 10 the shade was a view of the status bar's window, so that window may hold
 * the shade's views as well; it is the bar, always there, until it takes the focus as the shade is pulled down.
 */
const STATUS_BAR_VIEWS = /^com\.android\.systemui:id\/status_bar(_container)?$/;
const APP_WINDOW = 1;
/** Material's modal bottom sheet, in the app's own package: the scrim a touch outside closes it by, and the sheet. */
const SHEET_SCRIM = ':id/touch_outside';
const SHEET = ':id/design_bottom_sheet';
const CLOSES = 'close it (back, or a tap outside) or act in it';
// shortcut: a launcher by its package's name, as AOSP's, Pixel's, Samsung's and Xiaomi's are; ask the system for HOME when one is missed
const LAUNCHER = /launcher|^com\.miui\.home$/i;

/**
 * A window below the status bar that stands clear of the screen's sides, as a dialog's does, or of one, as a menu's under
 * its field, where it is the one app window listed, as a modal one is: in split screen another app's lies beside it, and
 * under one that takes only the touches on it the app's own is listed too. An activity's reaches both sides, or begins
 * where the bar ends.
 */
function floating(tree: Tree, w: Tree['windows'][number]) {
  const right = Math.max(...tree.windows.map((x) => x.b[2]));
  const bar = Math.max(
    0,
    ...tree.windows.flatMap((x) => (x.type === SYSTEM_WINDOW && x.b[1] === 0 ? [x.b[3]] : [])),
  );
  const clear = [w.b[0] > 0, w.b[2] < right].filter(Boolean).length;
  const alone = !tree.windows.some((x) => x !== w && x.type === APP_WINDOW);
  return w.b[1] > bar && (clear === 2 || (clear === 1 && alone));
}

export const androidScreen: PlatformScreen = {
  /**
   * Its system windows that hold the focus, and its permission and chooser dialogs; a dialog of an app is the app's own.
   * Without the focus a system window asks nothing: a maker's edge panel handle, always there, or a toast.
   */
  systemAlert(tree, elements) {
    const pkgs = new Set(
      tree.windows.flatMap((w) =>
        w.pkg &&
        w.pkg !== SYSTEM_UI &&
        ((w.type === SYSTEM_WINDOW && w.focused) || SYSTEM_DIALOGS.test(w.pkg))
          ? [w.pkg]
          : [],
      ),
    );
    return alertOf(
      elements.filter((e) => e.pkg && pkgs.has(e.pkg)),
      (e) => !!e.clickable,
    );
  },

  /** A keyboard, and what `systemAlert` reads as an alert: a system dialog, a focused system window but the bars'. */
  overApp(tree, i) {
    const w = tree.windows[i];
    return (
      !!w &&
      (w.type === INPUT_METHOD_WINDOW ||
        w.pkg === SHARE_SHEET ||
        SYSTEM_DIALOGS.test(w.pkg ?? '') ||
        (w.type === SYSTEM_WINDOW && w.focused && !!w.pkg && w.pkg !== SYSTEM_UI))
    );
  },

  /**
   * What comes and goes over the app: the notification shade's window, which shows a heads-up banner, the shade and quick
   * settings, by its views; a panel of the system UI's that takes the focus, as a dialog of its; and a system dialog. The
   * bars, the keyboard and a maker's handle at the screen's side, always there, take none.
   */
  systemOverlay(tree, i) {
    const w = tree.windows[i];
    if (!w) return false;
    if (w.pkg === SYSTEM_UI) {
      const holds = (views: RegExp) => tree.nodes.some((n) => n.w === i && views.test(n.id ?? ''));
      return (
        w.type === SYSTEM_WINDOW && (w.focused || (holds(SHADE_VIEWS) && !holds(STATUS_BAR_VIEWS)))
      );
    }
    return (
      w.type !== INPUT_METHOD_WINDOW && w.pkg !== SHARE_SHEET && androidScreen.overApp(tree, i)
    );
  },

  /**
   * By the ids of every view, which name the app that drew it; by the words of a system alert, but the permission
   * controller's: a permission prompt is answered as one, and the controller's own pages speak of passwords in passing.
   */
  personPrompt(tree, elements) {
    const asks = tree.windows.some((w) => PERMISSION_PACKAGES.test(w.pkg ?? ''))
      ? undefined
      : androidScreen.systemAlert(tree, elements);
    return personNeeded(
      asks,
      elements.flatMap((e) => e.identifier ?? []),
    );
  },

  /**
   * A permission controller's allow or deny button, by id, in any language: of the buttons that grant, the least the
   * dialog offers, whatever their order on it.
   */
  // shortcut: ids of the stock permission controller; add an OEM's when a device shows another
  alertButton(elements, action) {
    const by = (id: RegExp) =>
      elements.find((e) => {
        const own = e.identifier ?? '';
        const pkg = /^([\w.]+):id\//.exec(own)?.[1] ?? '';
        return !!e.rect && PERMISSION_PACKAGES.test(pkg) && id.test(own);
      });
    if (action === 'deny') return alertButtonOf(by(DENY));
    for (const grant of ALLOWS) {
      const hit = by(grant);
      if (hit) return alertButtonOf(hit);
    }
    return undefined;
  },

  contrastAudits: ['contrast', 'imageContrast'],
  sizeUnit: 'dp',
  // ViewConfiguration's 8 dp
  touchSlop: (density = 160) => Math.ceil((8 * density) / 160),

  keyboardOpen: (tree) => tree.windows.some((w) => w.type === INPUT_METHOD_WINDOW),

  /** The window's bounds, which are the keyboard's: the nodes in it span the whole screen. */
  keyboardArea(tree) {
    const b = tree.windows.find((w) => w.type === INPUT_METHOD_WINDOW)?.b;
    return b && { x: b[0], y: b[1], width: b[2] - b[0], height: b[3] - b[1] };
  },

  /** The first app window's top when it leaves room for the bar, else a tall bar's height. */
  statusBand(tree, density = 160) {
    const app = tree.windows.find((w) => w.type === 1 && w.b[1] > 0);
    return app ? app.b[1] : Math.round((STATUS_BAND_DP * density) / 160);
  },

  /**
   * By resource id: the system UI's, and another package's while the app is in front, but for a system dialog and what
   * the app's own windows hold: the bubble over chosen text has its maker's ids there, and takes the touch.
   */
  notTheApp(el, front) {
    const pkg = packageOf(el.identifier);
    if (pkg === undefined || el.prompt) return false;
    if (pkg === SYSTEM_UI) return true;
    if (!front || pkg === front || el.pkg === front || pkg === 'android') return false;
    return !SYSTEM_DIALOGS.test(el.pkg ?? '');
  },

  isSystemUi: (el) => packageOf(el.identifier) === SYSTEM_UI,

  barBesideWindow: true,

  windowByBars: () => undefined,

  listsByIdAlone: false,

  /** In the app's active window: Material's modal bottom sheet by its ids, else a dialog by its window. */
  overlay(tree, elements) {
    const w = tree.windows.find((x) => x.type === APP_WINDOW && x.active);
    if (!w?.pkg || SYSTEM_DIALOGS.test(w.pkg) || w.pkg === SHARE_SHEET) return undefined;
    const own = elements.filter((e) => e.pkg === w.pkg);
    const sheet = own.find((e) => e.identifier?.endsWith(SHEET))?.rect;
    if (sheet && own.some((e) => e.identifier?.endsWith(SHEET_SCRIM)))
      return { kind: 'bottom sheet', rect: sheet, close: CLOSES };
    const [l, t, r, b] = w.b;
    return floating(tree, w)
      ? { kind: 'dialog', rect: { x: l, y: t, width: r - l, height: b - t }, close: CLOSES }
      : undefined;
  },

  homeScreen: (pkg) => LAUNCHER.test(pkg),

  /**
   * The app's windows under the active one where that holds its sheet or dialog: on Android 17 the page a sheet opens
   * over was read beside the sheet as it came in, and a touch found its button there.
   */
  heldBelow(tree, elements) {
    const top = tree.windows.find((w) => w.type === APP_WINDOW && w.active);
    if (!top || !androidScreen.overlay?.(tree, elements)) return [];
    return tree.windows.flatMap((w, i) =>
      w !== top && w.type === APP_WINDOW && w.pkg === top.pkg && w.layer < top.layer ? [i] : [],
    );
  },

  pageToCome,
};
