import { pause } from './call.js';
import type { InputEvent } from './mirror/port.js';

/** A finger's way down the screen, as fractions of it: from the top edge, or the middle of a home screen. */
export type SystemSwipe = { x: number; from: number; to: number; times?: number };

export const SYSTEM_SWIPES = {
  // inside the corner's curve, near the battery: past it a screen has nothing to touch
  controlCenter: { x: 0.84, from: 0.012, to: 0.55 },
  notifications: { x: 0.3, from: 0, to: 0.65 },
  spotlight: { x: 0.5, from: 0.35, to: 0.55 },
  quickSettings: { x: 0.5, from: 0, to: 0.6, times: 2 },
} satisfies Record<string, SystemSwipe>;

const STEPS = 10;
const STEP_MS = 16;
const APART_MS = 400;

/** The drag as a person's, event by event: what a window's control sends, and a device's mirror takes with no window. */
export async function swipeThrough(
  { x, from, to, times = 1 }: SystemSwipe,
  send: (e: InputEvent) => unknown,
) {
  for (let n = 0; n < times; n++) {
    await send({ kind: 'touch', p: 0, x, y: from });
    for (let i = 1; i <= STEPS; i++) {
      await pause(STEP_MS);
      await send({ kind: 'touch', p: 1, x, y: from + ((to - from) * i) / STEPS });
    }
    await send({ kind: 'touch', p: 2, x, y: to });
    if (n + 1 < times) await pause(APART_MS);
  }
}

/** How long a view's drag waits for the view: Control Center came a second after its drag, where it came late. */
const VIEW_COMES_MS = 3_000;

/**
 * A drag to a system view, done once the layout `read` gives has moved from the one it began on, or VIEW_COMES_MS on.
 * After an app's launch an iPhone 17 simulator on iOS 27.2 opened Control Center a second after the drag, when the
 * read that answered the press, quiet for 200 ms, still showed the screen under it. A read that fails waits for nothing.
 */
export async function dragUntilMoved(
  drag: () => Promise<unknown>,
  read: () => Promise<{ hash: string }>,
) {
  const layout = () =>
    read().then(
      (t) => t.hash,
      () => undefined,
    );
  const began = await layout();
  await drag();
  const end = Date.now() + VIEW_COMES_MS;
  while (began !== undefined && Date.now() < end && (await layout()) === began) await pause(40);
}

/** The same drag as one finger's path, for a device with no input of its own but its agent. */
export const swipePath = ({ x, from, to }: SystemSwipe, size: { w: number; h: number }) => [
  { x: x * size.w, y: from * size.h, t: 0 },
  { x: x * size.w, y: to * size.h, t: STEPS * STEP_MS },
];

/** The system's own views a person opens by name. */
export const SYSTEM_VIEWS = ['control_center', 'notification_center', 'spotlight'] as const;
export type SystemView = (typeof SYSTEM_VIEWS)[number];

/** A watch's Digital Crown, as press_key names it: pressed, or turned to scroll up or down. */
export const CROWN_WORDS = ['crown', 'crown_up', 'crown_down'] as const;
export type CrownWord = (typeof CROWN_WORDS)[number];
