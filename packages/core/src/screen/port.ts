import type { AuditType, Tree } from '@appdyno/protocol';
import type { AlertAction, AlertButton, AlertWords, SystemAlert } from './alert.js';
import type { Rect, UiElement } from './elements.js';

/** What the app shows over its own screen, keeping the rest from a read and a touch: its kind, where, and how it closes. */
export type Overlay = {
  kind: string;
  rect: Rect;
  close: string;
  /** As tall as it gets, with nothing of the app beside it: as good as a page of its own. Set only when true. */
  whole?: true;
};

/** What only a platform knows about what its screen shows. */
export type PlatformScreen = {
  /** What of this platform's audit is about contrast: a type it does not have refuses the whole audit. */
  readonly contrastAudits: readonly AuditType[];
  /** The unit an accessibility rule measures sizes in, WCAG2ICT's reading of the CSS px: points or dp. */
  readonly sizeUnit: 'pt' | 'dp';
  /** How far a finger may go, in tap units, and still be a touch to the system. `density`: the agent's `screen.density`. */
  touchSlop(density?: number): number;
  /** The words an element draws, where its text is not them, as a switch's value; absent: its text. */
  readonly wordsDrawn?: (e: UiElement) => string | undefined;
  /** The system alert on the screen, whatever it asks. */
  systemAlert(tree: Tree, elements: UiElement[]): SystemAlert | undefined;
  /** The window `w` of the tree is one a person uses over the app in front, and no app of its own: a keyboard, a system alert, a chooser. */
  overApp(tree: Tree, w: number): boolean;
  /**
   * The window `w` of the tree is a system window that comes and goes over the apps, as a banner or the notification
   * shade, and no bar, keyboard or anything always there: what a read says as a window's `overlay`.
   */
  systemOverlay?(tree: Tree, w: number): boolean;
  /** What this screen wants of a person, as `personNeeded` names it: a prompt that is no alert as well. */
  personPrompt(tree: Tree, elements: UiElement[]): string | undefined;
  /** The button of a system permission prompt for `action`; undefined when no such prompt is up. */
  alertButton(
    elements: UiElement[],
    action: AlertAction,
    words?: AlertWords,
  ): AlertButton | undefined;
  keyboardOpen(tree: Tree): boolean;
  /** Where the on-screen keyboard is, in tap units; undefined when it is not open or does not say. */
  keyboardArea(tree: Tree): Rect | undefined;
  /**
   * What the status bar takes at the top of the screen, in tap units, for what compares pixels: its clock moves.
   * `density` is the agent's `screen.density` as this platform means it: dots per inch, or a scale.
   */
  statusBand(tree: Tree, density?: number): number;
  /**
   * An element that is none of the app's, and neither is what it holds, but for the app's own. `front`: the app, when
   * it is on the screen.
   */
  notTheApp(el: UiElement, front: string | undefined): boolean;
  /** The system's own: what it holds stays out whoever names it. */
  isSystemUi(el: UiElement): boolean;
  /** A navigation bar can stand beside the window in landscape, so that its largest root is not at the origin. */
  readonly barBesideWindow: boolean;
  /** The screen when no root tells it; undefined: nothing is left out for being off it. */
  windowByBars(elements: UiElement[]): Rect | undefined;
  /** An untyped element with no words of its own is listed when an id names it. */
  readonly listsByIdAlone: boolean;
  /** An element whose words name only its kind, as a bar's that names it by its type, and nothing of its own. */
  kindWords?(el: UiElement): boolean;
  /** A web page's heading where the tree tells it by other than its flag. */
  heading?(el: UiElement): boolean;
  /**
   * Whether a web element's words are the page's own to be seen, and no description of what it stands over, as a title
   * or a language: by default, where it has a text.
   */
  pageWords?(el: UiElement): boolean;
  /**
   * The bars across the screen's top, by index: above one the status bar takes a touch, and the bar takes one on what of
   * its own screen lies under it; on iOS either scrolls a list to its top. None where the tree does not tell.
   */
  topBars?(elements: UiElement[]): number[];
  /**
   * The lists the tree gives longer than they are drawn, by index, each with the box they are drawn in: a row past its
   * end is not on the screen, and a touch there falls outside the list.
   */
  cutLists?(elements: UiElement[]): Map<number, Rect>;
  /**
   * What the platform calls a scrollable by its type alone and holds nothing past its box, by index, where a finger
   * drawn over it presses what it ends on: an alert's buttons, a short menu. The elements are those `cutLists` cut.
   */
  nothingPast?(tree: Tree, elements: UiElement[]): number[];
  /** What of the app's own tree the on-screen keyboard is, by the elements that hold it: Android's is a window apart. */
  keyboardParts?(elements: UiElement[]): number[];
  /**
   * Keys typed with no field focused may focus one and the rest land in it, with nothing read back to tell: typing waits
   * for a focused field or a keyboard, where the platform's own typing would not say that nothing took it.
   */
  readonly typesBlind?: boolean;
  /** An actionable tap that changed nothing is watched for a late reaction by the device itself: else by the host. */
  readonly watchesTaps?: boolean;
  /** What a launch that starts the app shows may come in bulk after its screen held still, as a first-run sheet. */
  readonly lateAfterLaunch?: boolean;
  /**
   * What a launch's or a link's settle asks of each read, where the layout digest alone does not tell: a new one for
   * each settle, as it learns from the reads it is shown.
   */
  settling?(): Settling;
  /**
   * A web view an action brought up whose page has yet to come, by the screen before the action and the one now: a link
   * or a launch waits for it until WEB_PAGE_MS from its start, as a touch's own settle does, and an answer it never
   * reached says so. `unread`: some nodes of `now` could not be read, and one of them may be the web view.
   */
  pageToCome?(before: Tree['nodes'], now: Tree['nodes'], unread?: boolean): boolean;
  /** The app's own sheet or dialog over the rest of its screen; a system alert is `systemAlert`'s. */
  overlay?(tree: Tree, elements: UiElement[]): Overlay | undefined;
  /**
   * The app's own windows under a sheet or a dialog of its own, by their place in the tree's windows: what they show
   * takes no touch, and a read leaves it out, as the platform does once the sheet has come in.
   */
  heldBelow?(tree: Tree, elements: UiElement[]): number[];
  /**
   * The tree tells no drawing order, but gives a panel's words after what the panel is drawn over (`laterOver`), as iOS's
   * does: whether the element at `i` may be one such or lie under one, as what a bar holds, seen through, does not.
   */
  inOrder?(elements: UiElement[], i: number): boolean;
  /** The app that shows the home screen, where a tap on an icon opens another app. */
  homeScreen?(pkg: string): boolean;
};

/** A platform's word on the reads of a screen settling after a launch or a link. */
export type Settling = {
  /**
   * What says the screen is not yet what it will show, as a spinner that turns: its id or label, '' where it has neither;
   * undefined where nothing does.
   */
  turning(t: Tree): string | undefined;
  /**
   * `next`, read from `readAt` to `now`, differs from `prev` under one part only, which has moved by itself long enough
   * to be no reason to wait, as a carousel: that part, as an answer names it; else undefined.
   */
  moving(prev: Tree, next: Tree, readAt: number, now: number): string | undefined;
  /**
   * The band of the screen, from its top to its bottom, that the part `moving` named lies in, while it is known: what
   * changes there changes by itself, so a link's answer compares the screens beside it.
   */
  band?(): readonly [number, number] | undefined;
};

/** What makes a tree a screen: its platform's rules, and the app it is read for. */
export type ScreenOptions = { port: PlatformScreen; appId?: string };
