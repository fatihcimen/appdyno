import {
  type Selector as SelectorOf,
  type Screen,
  comparedWith,
  must,
  sleep,
  throwIfCancelled,
  type ActOptions,
  asArgs,
} from '@appdyno/core';
import { DeviceError, type ActResult, type Point, type TextResult } from '@appdyno/protocol';
import type { Answers } from './answers.js';
import { noteTouch } from './activity.js';
import type { Session } from './session.js';
import { ToolError } from './tool.js';
import { backFromAlert } from './noticed.js';
import type { Policy } from './policy.js';
import { byLayout, LEAVES_APP, NOTHING_TO_READ, readBack, SHORTCUT_LEAVES } from './keys.js';
import { mayLeave, pressOther } from './press-other.js';
import { LONG_PRESS_MS, Step, keyPress, showSelector } from './step-schemas.js';
import type { scrollingFor } from './scroll.js';
import { typingAsIs } from './conditions-change.js';
import { selectorOf, type checksFor } from './checks.js';
import { shownSize } from './shown-size.js';
import type { aim, Aim, Aimed } from './targets.js';
import { dragPath, swipeLine, swipeMs } from './gesture-paths.js';

const DRAG_HOLD_MS = 150;

export async function windowSize(s: Session) {
  const w =
    (await s.current()).window ??
    (s.device.hello && { w: s.device.hello.screen.w, h: s.device.hello.screen.h });
  if (!w)
    throw new ToolError('the screen size is unknown: give x, y and distance', 'INVALID_ARGUMENT');
  return w;
}

/**
 * A point past the screen's edge reaches nothing, and the answer would still say it was made. Measured by
 * the larger of what the tree shows and what the device said when opened: a phone turned since, or two apps
 * side by side, make either one too small alone, and a point on the screen is never refused.
 */
export async function onTheScreen(s: Session, points: Partial<Point>[]) {
  const named = points.filter((p) => p.x !== undefined || p.y !== undefined);
  if (named.length === 0) return;
  const known = [(await s.current()).window, s.device.hello?.screen].filter((z) => z !== undefined);
  if (known.length === 0) return;
  const w = Math.max(...known.map((z) => z.w));
  const h = Math.max(...known.map((z) => z.h));
  const off = named.find((p) => (p.x ?? 0) >= w || (p.y ?? 0) >= h);
  if (off)
    throw new ToolError(
      `${off.x ?? ''},${off.y ?? ''} is off the screen, which is ${w}x${h}`,
      'INVALID_ARGUMENT',
      undefined,
      false,
    );
}

/**
 * What a step did: the device's answer, said in words, and whether a scroll to an element found what it looked for; `back`: what
 * the screen after a touch that closed a system alert waits for (`backFromAlert`); `at`: where a tap went.
 */
export type Done = {
  r: ActResult | TextResult;
  done: string;
  found?: boolean;
  /** It saw its own change, which the read it compares with was made after. */
  seen?: boolean;
  back?: ((x: Screen) => boolean) | undefined;
  at?: Point;
  /** What a wait found its element on. */
  screen?: Screen;
};

/** A touch's options, compared with the read a selector found each of its targets on. */
const aimedOn = (opts: ActOptions, ...targets: (Aimed | undefined)[]): ActOptions =>
  comparedWith(opts, ...targets.map((t) => t?.on));

/** A touch at `at` on the screen just read: on a system alert, what its answer waits for. */
const closes = (s: Session, at: Point) => (s.fresh ? backFromAlert(s, s.fresh, at) : undefined);

/** What one step's call takes from the steps around it. */
export type Kit = {
  policy: Policy;
  settleRead: Answers['settleRead'];
  target: (s: Session, a: Aim, patient?: boolean, typing?: boolean) => ReturnType<typeof aim>;
  scrolling: ReturnType<typeof scrollingFor>;
  checks: ReturnType<typeof checksFor>;
  missing: (
    s: Session,
    screen: Screen,
    a: { gone: boolean; selector?: SelectorOf | undefined; seen?: boolean },
  ) => { over: string; said: string; hint: string };
};

/** A screen a step only looked at, as the device's answer when the action asked for its tree. */
const treeIfAsked = (opts: ActOptions, screen: Screen): ActResult =>
  opts.read === 'tree' ? { tree: screen.tree } : {};

async function typeText(
  policy: Policy,
  s: Session,
  st: Extract<Step, { action: 'type_text' }>,
  at: Point | undefined,
  opts: ActOptions,
): Promise<Done> {
  // a simulator types a US keyboard's text by its helper's keys, anything else by its runner, which it may wait
  // for: a typing by keys that the runner's start ended meanwhile is no wait, and takes no 3 s
  // a simulator's keyboard would rewrite the text as it is typed and once its field loses the focus: its corrections
  // are put off before the first key, while the device touches the field where it does that itself
  const settled = typingAsIs(s);
  // heard by the device before its first key, and below
  settled.catch(() => undefined);
  const waited = s.device.agentUp ? undefined : Date.now();
  const n = Array.from(st.text).length;
  s.does(`typed (${n} characters)`);
  const r = await s.device
    .typeText(st.text, {
      ...(at && { at }),
      ready: settled,
      replace: st.replace ?? false,
      submit: st.submit ?? false,
      // a listed secret goes by no clipboard, which another app, a keyboard's history or a sync would read
      ...(policy.secrets.some((x) => x !== '' && st.text.includes(x)) && { secret: true }),
      ...opts,
    })
    .catch((e: unknown) => {
      // text that may have gone may have gone in part, as keys typed one by one: typed again, it would follow it
      if (e instanceof DeviceError && e.sent)
        e.message += `; part of the text may be in the field: read it, and type with ${asArgs({ replace: true })}`;
      // a typing at a target touches it first, for the focus: what that touch did is the screen's to say
      if (at && e instanceof DeviceError && e.code === 'NO_FOCUS')
        throw new ToolError(
          'no editable field has the focus',
          'NO_FOCUS',
          'its touch found no field: give type_text the ref of one',
          'unknown',
        );
      throw e;
    });
  const asIs = await settled;
  const started =
    waited !== undefined && s.device.agentUp && Date.now() - waited >= 3_000
      ? `, after the runner's start: ${((Date.now() - waited) / 1000).toFixed(1)} s`
      : '';
  // iOS takes keys with no field reporting the focus (a hidden field does not): with no keyboard, nothing took them
  if (!at && r.verified === false && r.tree && !s.device.platformScreen.keyboardOpen(r.tree))
    throw new ToolError(
      'no editable field has the focus: tap the field first (or give type_text a ref)',
      'NO_FOCUS',
      undefined,
      true,
    );
  // keys no field reported the focus for, and no field read back: nothing says they were typed into anything
  if (r.noFocus && r.verified !== true)
    return {
      r,
      done: `sent the keys of ${n} characters${st.submit ? ' and Enter' : ''}, but no field reported the keyboard focus and none read back holds them: read the screen for where they went${started}${asIs ? `; ${asIs}` : ''}`,
    };
  // never the text asked (it may be a phone number or a code); what a field holds instead is the screen's, but a secret's
  const other = r.landed === undefined ? '' : `: ${JSON.stringify(r.landed)}`;
  const read =
    r.verified === false
      ? `, the field read back holds other text${other}`
      : r.verified === undefined
        ? ', not read back'
        : '';
  return {
    r,
    done: `typed (${n} characters${st.submit && r.submitted !== false ? ', submitted' : ''}${read}${r.submitted === false ? ', so it was not submitted' : ''}${started})${r.verified === true ? '' : byLayout(r.layout)}${asIs ? `; ${asIs}` : ''}`,
  };
}

/** An app goes 0.9 to 1.8 s after home on a simulator, at load 7 to 40, and some 0.2 s after it on an emulator. */
const LEAVES_MS = 5_000;
const LEFT_LOOK_MS = 50;

/**
 * Home, pressed for an answer that reads nothing: once the app in front at the press has left, as a read just after it
 * showed that app still, and a touch would have landed in it. An answer with a screen has waited by its own settle.
 */
async function homeOnceLeft(s: Session, press: () => Promise<void>) {
  const front = () => s.device.foreground().catch(() => undefined);
  const was = await front();
  await press();
  if (!was || s.device.platformScreen.homeScreen?.(was)) return '';
  const end = Date.now() + LEAVES_MS;
  while ((await front()) === was) {
    if (Date.now() >= end) return `, but ${was} is still in front ${LEAVES_MS / 1000} s after`;
    throwIfCancelled('press_key');
    await sleep(LEFT_LOOK_MS);
  }
  return '';
}

async function pressKey(
  { policy, settleRead }: Kit,
  s: Session,
  st: Extract<Step, { action: 'press_key' }>,
  opts: ActOptions,
): Promise<Done> {
  const other = await pressOther(policy, settleRead, s, st);
  if (other) return { r: treeIfAsked(opts, other.screen), done: other.done };
  const { key, modifiers } = must(keyPress(st.key), `the key ${st.key}`);
  if (LEAVES_APP.has(key) || (modifiers.length > 0 && SHORTCUT_LEAVES.has(key)))
    mayLeave(policy, s, st.key);
  // a back that leaves the app is the person's leaving too; one that stays is undone by the app in front again
  else if (key === 'back') s.leftTheApp();
  const dark = NOTHING_TO_READ.has(key);
  const quiet = { settle: false, read: 'none' } as const;
  const count = st.count ?? 1;
  s.does(`pressed ${st.key}`);
  const pressed: ActResult[] = [];
  const press = async () => {
    for (let i = 1; i < count; i++) {
      pressed.push(await s.device.key(key, quiet, modifiers));
      // a call refused meanwhile, as its app died, presses no more
      throwIfCancelled('press_key');
    }
    pressed.push(await s.device.key(key, dark ? quiet : opts, modifiers));
  };
  const alone = key === 'home' && modifiers.length === 0 && opts.read !== 'tree';
  const stays = alone ? await homeOnceLeft(s, press) : await press().then(() => '');
  return {
    r: must(pressed.at(-1), 'the last press'),
    done: `pressed ${st.key}${count > 1 ? ` ${count} times` : ''}${stays}${dark ? ' (the screen was not read)' : ''}${readBack(st.key, key, pressed)}`,
  };
}

/** Where the platform types blind: with no field holding the focus and no keyboard up, no key is sent. */
async function focusFirst(s: Session) {
  const port = s.device.platformScreen;
  if (!port.typesBlind) return;
  const takes = (x: Screen) =>
    x.elements.some((e) => e.focused && e.editable) || port.keyboardOpen(x.tree);
  // a field the app focused by itself since the last read counts: that read is taken again before a refusal
  if (!takes(await s.justNow()) && !takes(await s.read()))
    throw new DeviceError('NO_FOCUS', 'no editable field has the focus');
}

/** What a step does on the device, by its kind. */
export async function stepOnDevice(
  kit: Kit,
  s: Session,
  st: Step,
  opts: ActOptions,
  patient: boolean,
): Promise<Done> {
  const { target, scrolling, checks } = kit;
  await onTheScreen(s, [st as Partial<Point>, ...('to' in st ? [st.to] : [])]);
  switch (st.action) {
    case 'tap': {
      const t = await target(s, st, patient);
      const screen = shownSize(s.device.hello?.screen, s.fresh?.window);
      if (screen) noteTouch(s.device.serial, t.point.x / screen.w, t.point.y / screen.h);
      const back = await closes(s, t.point);
      const done = s.does(`tapped ${t.name}`);
      return {
        r: await s.device.tap(t.point, aimedOn(opts, t)),
        done,
        back,
        at: t.point,
      };
    }
    case 'long_press': {
      const t = await target(s, st, patient);
      const back = await closes(s, t.point);
      const done = s.does(`long-pressed ${t.name}`);
      return {
        r: await s.device.longPress(t.point, st.durationMs ?? LONG_PRESS_MS, aimedOn(opts, t)),
        done,
        back,
      };
    }
    case 'double_tap': {
      const t = await target(s, st, patient);
      const back = await closes(s, t.point);
      const done = s.does(`double-tapped ${t.name}`);
      return {
        r: await s.device.act({ kind: 'doubleTap', ...t.point }, aimedOn(opts, t)),
        done,
        back,
      };
    }
    case 'drag': {
      const from = await target(s, st, patient);
      const to = await target(s, st.to);
      const done = s.does(`dragged ${from.name} to ${to.name}`);
      return {
        r: await s.device.act(
          {
            kind: 'gesture',
            pointers: [
              dragPath(from.point, to.point, st.durationMs ?? 500, st.holdMs ?? DRAG_HOLD_MS),
            ],
          },
          aimedOn(opts, from, to),
        ),
        done,
      };
    }
    case 'swipe': {
      const t = st.ref || st.selector ? await target(s, st, patient) : undefined;
      if (st.exact) {
        if (st.distance === undefined)
          throw new ToolError('exact needs distance', 'INVALID_ARGUMENT');
        return scrolling.scrollBy(s, { ...st, ...t?.point, distance: st.distance });
      }
      const { from, to } = swipeLine(await windowSize(s), { ...st, ...t?.point });
      const done = s.does(`swiped (${st.direction})`);
      return {
        r: await s.device.swipe(from, to, st.durationMs ?? swipeMs(st.direction), aimedOn(opts, t)),
        done,
      };
    }
    case 'type_text': {
      const t =
        st.ref || st.selector || st.x !== undefined
          ? await target(s, st, patient, true)
          : undefined;
      if (!t) await focusFirst(s);
      return typeText(kit.policy, s, st, t?.point, aimedOn(opts, t));
    }
    case 'press_key':
      return pressKey(kit, s, st, opts);
    case 'wait_for': {
      const w = await checks.waitFor(s, st);
      const what = st.ref ?? showSelector(selectorOf(st.selector) ?? {});
      if (!w.met) {
        const why = kit.missing(s, w.screen, { ...st, seen: !!w.seen });
        throw new ToolError(
          `${why.over}${what} ${st.gone ? 'still there' : 'not shown'} after ${st.timeoutMs} ms${why.said}`,
          'CHECK_FAILED',
          why.hint,
        );
      }
      return {
        r: treeIfAsked(opts, w.screen),
        done: `${what} ${st.gone ? 'gone' : 'shown'}`,
        screen: w.screen,
      };
    }
    case 'assert': {
      const c = await checks.checkNow(s, st);
      return { r: treeIfAsked(opts, c.screen), done: c.done };
    }
    case 'scroll_to':
      return scrolling.scrollTo(s, st);
  }
}
