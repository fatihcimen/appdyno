import { withShownWords, type ActOptions, type Screen } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import type { Answers, ReadMode } from './answers.js';
import type { ServerContext } from './context.js';
import type { Session } from './session.js';
import { STALE_HINT, ToolError } from './tool.js';
import { NEEDS_NO_LOOK } from './keys.js';
import { LOOKS_ONLY, Step } from './step-schemas.js';
import { scrollingFor } from './scroll.js';
import { checksFor } from './checks.js';
import { pastKeyboard } from './keyboard.js';
import { aim, missed, NO_MATCH_HINT, pick, refusedOn, wordsOf, type Aim } from './targets.js';
import { wentAgain } from './between.js';
import { ALERT_OPEN, alertInFront } from './noticed.js';
import { onTheScreen, stepOnDevice, windowSize, type Done, type Kit } from './step-call.js';

export { NO_MATCH_WAIT_MS } from './targets.js';

/** What every step passes through on its way to the device (the recorder), which may add a line to what it says it did. */
export type StepSeam = <T extends { done: string }>(
  s: Session,
  st: Step,
  run: () => Promise<T>,
) => Promise<T>;

/** What a refusal says to do in place of a read of the screen, where it holds the screen itself. */
const WITH_SCREEN: Record<string, string> = {
  [STALE_HINT]: 'the screen now is above: act on what it shows',
  [NO_MATCH_HINT]:
    'the screen now is above; use swipe_screen with until if it may be further along a list',
};

/** A refusal's hint where the refusal holds the screen itself: it sends nobody to read it. */
export function hintWithScreen(hint: string | undefined, s?: Session, screen?: Screen) {
  const looked = hint && (WITH_SCREEN[hint] ?? hint.replace(', or read the screen', ''));
  // what a touch or a wait looked for under a system alert is under it: the alert is answered first
  return looked !== hint && s && screen && alertInFront(s, screen) ? ALERT_OPEN : looked;
}

/** One step's device call and the action around it, shared by the tools that act on a target. */
export function stepsFor(
  ctx: ServerContext,
  { act, clean, settleRead, left }: Answers,
  through: StepSeam,
) {
  const words = wordsOf(clean);
  const { line, offer } = words;
  const target = async (s: Session, a: Aim, patient = false, typing = false) => {
    const t = await pastKeyboard(s, a, () => aim(s, a, words, typing), patient);
    // a ref is named by its words at the touch: where those are not the ones it was shown with, which the answer's diff
    // is against, both are said, as an old screen's ref read as if the touch had renamed it
    const was = a.ref ? s.refWords.get(a.ref) : undefined;
    return a.ref && was !== undefined
      ? { ...t, name: withShownWords(t.name, a.ref, clean(was)) }
      : t;
  };
  const scrolling = scrollingFor({
    windowSize,
    line,
    pick: (hits, sel, sent) => pick(hits, sel, line, sent),
    offer,
    clean,
  });
  const checks = checksFor({ ctx, clean, line, offer });
  /** What a wait that ran out says: the nearest of what it waited to show, and what to do next. */
  const missing: Kit['missing'] = (s, screen, a) => {
    const why = a.gone
      ? { over: '', said: '' }
      : missed(s, screen, a.selector?.text ?? a.selector?.id, words);
    return {
      over: why.over,
      said: `${a.seen ? wentAgain(screen, clean) : ''}${why.said}`,
      hint: why.hint ?? 'call again to wait longer, or read the screen',
    };
  };
  const kit: Kit = { policy: ctx.policy, settleRead, target, scrolling, checks, missing };

  /** One step's device call. `patient`: in a sequence, a ref may need a moment to come. */
  const step = (s: Session, st: Step, opts: ActOptions, patient = false) =>
    through(s, st, async () => {
      if (!LOOKS_ONLY.has(st.action) && !(st.action === 'press_key' && NEEDS_NO_LOOK.has(st.key)))
        await s.beforeTouch();
      // a selector names what is there at the touch: one the device refused before it went, as another window came in
      // front since the read it was found on, is looked for again on the screen in front, once
      return stepOnDevice(kit, s, st, opts, patient).catch((e: unknown) => {
        const inFront = e instanceof DeviceError && e.code === 'STALE' && !e.sent;
        if (!inFront || !('selector' in st && st.selector) || ('ref' in st && st.ref)) throw e;
        return stepOnDevice(kit, s, st, opts, patient);
      });
    });

  /**
   * A refusal for an element that is not there, with the screen that is: a stale ref or a selector with no match would
   * else cost a read of the screen and a turn before the next try.
   */
  const withScreen = async (s: Session, e: unknown, read: ReadMode) => {
    if (!(e instanceof ToolError) || read === 'none') return e;
    if (e.code !== 'STALE' && e.code !== 'NOT_FOUND') return e;
    // the read a target's refusal was decided on, which it agrees with; else a fresh read, as what the device refused
    // the touch for may be what the last read does not show
    const screen = refusedOn(e) ?? (await s.read().catch(() => undefined));
    if (!screen) return e;
    return new ToolError(
      `${e.message}\n${left(s, screen, read)}`,
      e.code,
      hintWithScreen(e.hint, s, screen),
      e.dispatched,
    );
  };

  const one = async (s: Session, st: Step, read: ReadMode) => {
    let done = '';
    let found = false;
    let seen = false;
    let back: Done['back'];
    let at: Done['at'];
    return act(
      s,
      read,
      async (o) => {
        const x = await step(s, st, o);
        done = x.done;
        found = x.found === true;
        seen = x.seen === true;
        back = x.back;
        at = x.at;
        return x.r;
      },
      () => done,
      () => found,
      (x) => back?.(x) ?? true,
      () => at,
      () => seen,
    ).catch(async (e: unknown) => {
      throw await withScreen(s, e, read);
    });
  };

  const { checkNow, waitFor } = checks;
  const { holdsStill } = scrolling;
  return {
    target,
    windowSize,
    onTheScreen,
    step,
    one,
    checkNow,
    waitFor,
    holdsStill,
    line,
    missing,
  };
}

export type Steps = ReturnType<typeof stepsFor>;
