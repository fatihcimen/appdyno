import { selectIn } from '@appdyno/core';
import type { FlowStep, RunFailure } from '@appdyno/flows';
import type { Answers } from '../answers.js';
import {
  appDeath,
  AppDied,
  diedHint,
  diedLine,
  diedUnder,
  type asStepBegan,
} from '../app-death.js';
import type { ServerContext } from '../context.js';
import type { Session } from '../session.js';
import { LOOKS_ONLY } from '../step-schemas.js';
import { checkedHere } from './own-checks.js';
import { keepEvidence } from './test-evidence.js';

/**
 * The app as the step began, and when the step before it began: a step that fails as the app is gone failed for its
 * death. `step`: the step under way, its values in, once it began.
 */
export type Was = ReturnType<typeof asStepBegan> & {
  since: number;
  began: number;
  step?: FlowStep;
};

/**
 * After a step that only looked, or waited, and passed: refused for the app's death where it died under the step or since
 * the one before. A step that acts asks this of its own answer. The launcher has no spinner and no error either, so a
 * wait for one to go passed on it, and the flow with it.
 */
export async function stillUp(s: Session, st: FlowStep, was: Was, clean: Answers['clean']) {
  if (!(LOOKS_ONLY.has(st.action) || checkedHere(st)) || !was.up || s.leftApp) return;
  const died = await appDeath(s, was.app, s.fresh?.foreground, was.pid, was.since, clean, true);
  if (died) throw new AppDied(diedLine(died), 'APP_NOT_RUNNING', diedHint(died));
}

/**
 * The failure's own moment, read before a teardown changes the screen it left: its screen, the app's death, the
 * evidence. The screen as it was read, where it could be.
 */
export async function seenAsItFailed(
  ctx: ServerContext,
  s: Session,
  f: RunFailure,
  was: Was & { ran: number },
  evidence: string | undefined,
  { header, clean, show }: Answers,
) {
  f.message = clean(f.message);
  const screen = await s.read().catch(() => undefined);
  if (screen) {
    show(s, screen);
    f.screen = header(screen);
  }
  const appDied =
    f.code === 'APP_NOT_RUNNING'
      ? undefined
      : await diedUnder(s, was.app, screen?.foreground, was.pid, was.since, clean, was.up);
  if (appDied)
    Object.assign(f, {
      message: `${f.message}\n${diedLine(appDied)}, by step ${f.n}`,
      code: 'APP_NOT_RUNNING',
      hint: diedHint(appDied),
    });
  // what the step named, where the screen still shows it: alone, or by its index among several; none of a count of many
  const sel = was.step?.selector;
  const hits = screen && sel ? selectIn(screen.list, sel) : [];
  const named =
    sel?.index === undefined ? (hits.length === 1 ? hits[0] : undefined) : hits[sel.index];
  if (evidence)
    f.saved = await keepEvidence(ctx, s, evidence, {
      screen,
      since: was.ran,
      clean,
      outline: named?.rect,
    });
  return screen;
}
