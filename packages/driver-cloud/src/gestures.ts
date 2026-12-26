import type { ActParams, Point } from '@appdyno/protocol';

type Step = { x: number; y: number; t: number };

const TAP_MS = 50;
const BETWEEN_TAPS_MS = 100;
/** Points along a swipe: a finger that jumps from end to end in one move is taken for a fling. */
const SWIPE_STEPS = 10;

const at = ({ x, y }: Point, t: number): Step => ({ x, y, t });

const finger = (id: number, actions: unknown[]) => ({
  type: 'pointer',
  id: `finger${id}`,
  parameters: { pointerType: 'touch' },
  actions,
});

const moveTo = ({ x, y }: Point, duration: number) => ({
  type: 'pointerMove',
  duration,
  origin: 'viewport',
  x: Math.round(x),
  y: Math.round(y),
});

/** One finger down at the first point, along the others in their time, and up. */
const along = ([first, ...rest]: Step[]): unknown[] => {
  if (!first) return [];
  let t = first.t;
  return [
    ...(first.t > 0 ? [{ type: 'pause', duration: Math.round(first.t) }] : []),
    moveTo(first, 0),
    { type: 'pointerDown', button: 0 },
    ...rest.map((p) => {
      const duration = Math.max(0, Math.round(p.t - t));
      t = p.t;
      return moveTo(p, duration);
    }),
    { type: 'pointerUp', button: 0 },
  ];
};

const line = (from: Point, to: Point, ms: number): Step[] =>
  Array.from({ length: SWIPE_STEPS + 1 }, (_, i) => {
    const part = i / SWIPE_STEPS;
    return at(
      { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part },
      ms * part,
    );
  });

/** A touch as the body of one WebDriver actions request, however many fingers: https://www.w3.org/TR/webdriver2/#actions */
export function actionsOf(action: Exclude<ActParams, { kind: 'key' }>) {
  const held = (p: Point, ms: number) => along([at(p, 0), at(p, ms)]);
  switch (action.kind) {
    case 'tap':
      return { actions: [finger(1, held(action, TAP_MS))] };
    case 'doubleTap':
      return {
        actions: [
          finger(1, [
            ...held(action, TAP_MS),
            { type: 'pause', duration: BETWEEN_TAPS_MS },
            ...held(action, TAP_MS),
          ]),
        ],
      };
    case 'longPress':
      return { actions: [finger(1, held(action, action.durationMs))] };
    case 'swipe':
      return { actions: [finger(1, along(line(action.from, action.to, action.durationMs)))] };
    case 'gesture':
      return { actions: action.pointers.map((points, i) => finger(i + 1, along(points))) };
  }
}
