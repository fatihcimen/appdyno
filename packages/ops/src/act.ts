import { alertAnswer, onLine } from '@appdyno/core';
import { z } from 'zod';
import type { Answers, ReadMode } from './answers.js';
import { stepsOp } from './batch.js';
import type { ServerContext } from './context.js';
import { ActionOut } from './schemas.js';
import { pinchPaths } from './gesture-paths.js';
import { keyboardGone } from './keyboard.js';
import { backFromAlert } from './noticed.js';
import type { Session } from './session.js';
import {
  A_KEY,
  AIM,
  AssertStep,
  Coord,
  Direction,
  isKey,
  KeyStep,
  MAX_TYPED,
  Read,
  ScrollStep,
  Selector,
  Target,
  TypeStep,
} from './step-schemas.js';
import type { Steps } from './steps.js';
import { ACT, defineOp, definePart, READ, reply, ToolError, type Op } from './tool.js';
import { HIDE_KEYBOARD, keyStep, swipeStep, tapStep, typeStep } from './touch.js';

const PINCH_MS = 400;

function tapScreenOp(ctx: ServerContext, { one }: Steps) {
  return defineOp({
    name: 'tap_screen',
    title: 'Tap',
    description:
      'Tap a target in place: ref, else selector, else x,y. count: 2 is a double tap; holdMs: a long press. A moving finger: swipe_screen; a system alert: answer_alert. Returns the screen after. Several matches refuse, listing refs; no match waits briefly, then refuses with the nearest labels.',
    words: {
      ...AIM,
      count: '2: a double tap',
      holdMs: 'a long press, 100 to 5000',
    },
    input: z
      .object({
        ...Target,
        count: z
          .number()
          .refine((c) => c === 1 || c === 2, '1, or 2 for a double tap')
          .optional(),
        holdMs: z.number().int().optional(),
        read: Read,
      })
      .strict(),
    output: ActionOut,
    annotations: ACT,
    step: tapStep,
    run: async ({ read, ...a }) => one(await ctx.session(), tapStep(a), read),
  });
}

type Point = { x?: number | undefined; y?: number | undefined };

function swipeScreenOp(
  ctx: ServerContext,
  { act }: Answers,
  { one, onTheScreen, windowSize }: Steps,
) {
  /** A pinch about a point, or the middle of the screen. */
  const pinch = async (s: Session, a: Point, scale: number, ms: number, read: ReadMode) => {
    await s.beforeTouch();
    await onTheScreen(s, [a]);
    const size = await windowSize(s);
    const c = { x: a.x ?? size.w / 2, y: a.y ?? size.h / 2 };
    const paths = pinchPaths(c, scale, ms, size);
    const r = await act(
      s,
      read,
      (o) => s.device.act({ kind: 'gesture', pointers: paths }, o),
      `pinched (×${scale})`,
    );
    // a photo or a map zooms its picture and keeps its elements: "no change" would read as nothing done
    if (r.data.changed !== false) return r;
    const note = 'a zoom may change only the picture: take_screenshot shows it';
    return {
      ...r,
      blocks: r.blocks.map((b, i) =>
        i === 0 && b.type === 'text' ? { ...b, text: `${b.text}\n${note}` } : b,
      ),
    };
  };
  /** Free paths, one per finger. */
  const paths = async (
    s: Session,
    fingers: { x: number; y: number; t: number }[][],
    read: ReadMode,
  ) => {
    if (fingers.length < 1 || fingers.length > 5 || fingers.some((p) => p.length < 1))
      throw new ToolError('pointers: 1 to 5 fingers, each with its points', 'INVALID_ARGUMENT');
    await s.beforeTouch();
    await onTheScreen(s, fingers.flat());
    return act(
      s,
      read,
      (o) => s.device.act({ kind: 'gesture', pointers: fingers }, o),
      `gesture (${fingers.length} finger${fingers.length > 1 ? 's' : ''})`,
    );
  };
  return defineOp({
    name: 'swipe_screen',
    title: 'Swipe, scroll, drag, pinch',
    description:
      "Swipe, scroll to an element, drag, pinch or draw a gesture. Give one of five: direction, a single swipe; until, swipes until that element shows, the way to reach a row off the screen; to, drags the target there with no flick; scale, a pinch; pointers, free paths. direction and to begin at the target (ref, else selector, else x,y); direction with none, at the middle. A touch in place is tap_screen's. Returns the screen after; until fails with NOT_FOUND at the list's end or after maxSwipes.",
    words: {
      ...AIM,
      direction: 'of the finger: up shows what is below',
      x: `${AIM.x}; until: the list there; scale: the middle`,
      until: 'a selector: { text: Settings }',
      maxSwipes: 'until: 1 to 50, default 10',
      distance: 'direction: 10 to 5000 tap units; default 40% of the screen',
      exact: 'direction: the content moves distance, no fling',
      to: 'the ref, selector or x,y to drag to',
      durationMs: 'of the move; default 300, to 500, scale 400',
      holdMs: 'to: hold first, 0 to 5000, as to lift a row',
      scale: '0.2 to 5: over 1 zooms in',
      pointers: '1 to 5 fingers, each [{ x, y, t }], t in ms',
    },
    input: z
      .object({
        direction: Direction.optional(),
        ...Target,
        until: Selector.optional(),
        maxSwipes: ScrollStep.shape.maxSwipes.unwrap().optional(),
        distance: z.number().optional(),
        exact: z.boolean().optional(),
        to: z.object(Target).strict().optional(),
        // the longest of the ways that take one: a swipe and a drag hold theirs to their own
        durationMs: z.number().int().min(50).max(10_000).optional(),
        holdMs: z.number().int().optional(),
        scale: z.number().min(0.2).max(5).optional(),
        pointers: z
          .array(z.array(z.object({ x: Coord, y: Coord, t: z.number().min(0) })))
          .optional(),
        read: Read,
      })
      .strict(),
    output: ActionOut,
    annotations: ACT,
    step: (a) => {
      const st = swipeStep(a);
      return typeof st === 'string' ? undefined : st;
    },
    run: async ({ read, ...a }) => {
      const st = swipeStep(a);
      const s = await ctx.session();
      if (st === 'scale') return pinch(s, a, a.scale ?? 1, a.durationMs ?? PINCH_MS, read);
      return st === 'pointers' ? paths(s, a.pointers ?? [], read) : one(s, st, read);
    },
  });
}

function typeTextOp(ctx: ServerContext, { one }: Steps) {
  return defineOp({
    name: 'type_text',
    title: 'Type text',
    description: `Type up to ${MAX_TYPED} characters of Unicode text into the focused field, or into a target, which is tapped and focused first: ref, else selector, else x,y. With no target and no field in focus it fails with NO_FOCUS. The text is added to what the field holds, unless replace: true. For one key, a shortcut, or to close the keyboard, use press_key. Returns the screen after.`,
    words: {
      ...AIM,
      text: 'at most 500 characters',
      replace: "in place of the field's text",
      submit: 'then press enter',
    },
    input: z.object({ ...TypeStep.omit({ action: true }).shape, read: Read }).strict(),
    output: ActionOut,
    annotations: ACT,
    step: typeStep,
    run: async ({ read, ...a }) => one(await ctx.session(), typeStep(a), read),
  });
}

function pressKeyOp(
  ctx: ServerContext,
  { summary, changing, afterChange }: Answers,
  { one }: Steps,
) {
  /** Closes the on-screen keyboard, or says the app keeps it. */
  const hideKeyboard = async (s: Session, read: ReadMode) => {
    const screen = await s.read();
    if (!s.device.platformScreen.keyboardOpen(screen.tree))
      return reply('no keyboard is open', summary('no keyboard is open'));
    const { was } = await changing(s, () => s.device.dismissKeyboard());
    if (!(await keyboardGone(s)))
      throw new ToolError(
        'the keyboard stayed open: the app keeps it there',
        'UNSUPPORTED',
        'press_key enter closes it where its return key does, and may submit the form; a number pad has none: tap what the app closes it with',
      );
    // the keyboard's going is the change, whether or not the app beneath it moved
    const r = await afterChange(s, { ...was, seen: true }, 'closed the keyboard', read);
    return { ...r, data: { ...r.data, closed: true } };
  };
  return defineOp({
    name: 'press_key',
    title: 'Press key',
    description: `Press a key or button: back, home, enter, delete, tab, escape, space, arrow_up/down/left/right, app_switch, volume_up/down, mute, siri, power, lock; or a letter or digit, held keys first, as command+a (Android: Ctrl). ${HIDE_KEYBOARD} closes the on-screen keyboard. control_center, notification_center and spotlight open those; home closes them. A watch takes crown, crown_up/down. power and lock may turn the screen off. Words are type_text's, a control on the screen tap_screen's. Returns the screen after.`,
    words: {
      key: 'one name, or held keys and one: command+shift+z',
      count: 'how many times, 1 to 100',
    },
    input: z
      .object({
        ...KeyStep.omit({ action: true }).shape,
        key: z
          .string()
          .refine(
            (k) => k.toLowerCase() === HIDE_KEYBOARD || isKey(k),
            `${A_KEY}; or ${HIDE_KEYBOARD}`,
          ),
        read: Read,
      })
      .strict(),
    output: ActionOut,
    annotations: ACT,
    step: keyStep,
    run: async ({ read, ...a }) => {
      const st = keyStep(a);
      const s = await ctx.session();
      return st ? one(s, st, read) : hideKeyboard(s, read);
    },
  });
}

function assertOp(ctx: ServerContext, { summary, clean, header }: Answers, { checkNow }: Steps) {
  return definePart({
    name: 'assert',
    // `full`: the screen the check was made on, after its line; a check changes nothing for a diff to say
    input: z
      .object({ ...AssertStep.omit({ action: true }).shape, full: z.boolean().optional() })
      .strict(),
    output: ActionOut,
    annotations: READ,
    run: async ({ full, ...a }) => {
      const s = await ctx.session();
      const { screen, done } = await checkNow(s, a);
      const said = full ? `${clean(done)}\n${header(screen)}` : clean(done);
      return reply(said, summary(clean(done), screen));
    },
  });
}

/** How an answer asked of no alert begins: the one refusal a flow's `alert` step passes, as a prompt comes once. */
export const NO_ALERT = 'no system alert is open';

function alertOp(ctx: ServerContext, { act, summary, clean }: Answers) {
  return defineOp({
    name: 'answer_alert',
    title: 'System alert',
    description:
      "Read or answer the open system alert, such as a permission prompt; an app's own dialog: tap_screen. No answer: its text and buttons, or that none is open. answer: a button's label to touch, or allow (least: once, else while using) or deny, in any language. Returns the screen after; NOT_FOUND when an answer finds no alert or no button, AMBIGUOUS when several match.",
    words: {
      answer: "a button's label, allow or deny; none: read it",
    },
    input: z.object({ answer: z.string().min(1).max(200).optional(), read: Read }).strict(),
    output: ActionOut,
    annotations: ACT,
    run: async ({ answer, read }) => {
      const s = await ctx.session();
      const screen = await s.read();
      const facts = s.device.platformScreen;
      const a = facts.systemAlert(screen.tree, screen.elements);
      if (!a) {
        const t = answer
          ? `${NO_ALERT}, so no button was touched (the app's own dialogs are not touched)`
          : `${NO_ALERT} (the app's own dialogs are not touched)`;
        // an answer asked for and not given; a question has its answer here
        if (answer) throw new ToolError(t, 'NOT_FOUND', undefined, false);
        return reply(t, summary(t));
      }
      const buttons = a.buttons.map((b) => JSON.stringify(clean(b.label))).join(', ');
      if (!answer) {
        const t = `system alert: ${a.texts.map((x) => onLine(clean(x))).join(' / ')}\nbuttons: ${buttons}`;
        return reply(t, { ...summary(t), alert: { ...a, texts: a.texts.map(clean) } });
      }
      const { hit, many } = alertAnswer(a, (x) => facts.alertButton(screen.elements, x), answer);
      if (!hit)
        throw new ToolError(
          many
            ? `${JSON.stringify(answer)} matches several buttons: ${buttons}`
            : `no button ${JSON.stringify(answer)} on the alert: ${buttons}`,
          many ? 'AMBIGUOUS' : 'NOT_FOUND',
        );
      const label = clean(hit.label);
      const r = await act(
        s,
        read,
        (o) => s.device.tap(hit, o),
        `answered the system alert: ${JSON.stringify(label)}`,
        undefined,
        await backFromAlert(s, screen, hit),
      );
      return { ...r, data: { ...r.data, answered: label } };
    },
  });
}

/** The tools that act on the screen, and the check that is a part of check_element. */
export function actOps(
  ctx: ServerContext,
  answers: Answers,
  steps: Steps,
  tools: () => Record<string, Op>,
) {
  return [
    tapScreenOp(ctx, steps),
    swipeScreenOp(ctx, answers, steps),
    typeTextOp(ctx, steps),
    pressKeyOp(ctx, answers, steps),
    stepsOp(ctx, answers, steps, tools),
    assertOp(ctx, answers, steps),
    alertOp(ctx, answers),
  ];
}
