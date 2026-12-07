import { relative, resolve } from 'node:path';
import { BASELINE_FILE } from '@appdyno/core';
import {
  AUDIT_GATE,
  type Flag,
  type FlowSelector,
  type FlowStep,
  selectorLine,
} from '@appdyno/flows';
import type { Point } from '@appdyno/protocol';
import type { Session } from '../session.js';
import type { Step } from '../step-schemas.js';
import { type Aim, type Size, stepOf, unrecorded } from './aim.js';
import { passesGate } from './own-checks.js';
import { projectRoot } from './prepare.js';

/** A target as the flat form the ops take. */
export type Target = { ref?: string; x?: number; y?: number; selector?: FlowSelector };

type Args = Record<string, unknown>;

const text = (v: unknown) => v as string | undefined;

/**
 * What a flow had no step for, each as the step that replays it. What stays unrecorded is what no line could say for a
 * person to read and mend: fingers' own paths, and a script run in a page.
 */

/** A push that was sent; a call with no type and nothing to send listed what the device takes, and sent nothing. */
export function pushStep(a: Args, data: Args): FlowStep | undefined {
  const sent = a.data as Record<string, string> | undefined;
  // a line's `data=` is a name up to its first `=`: a name that holds one has no line that reads back as it
  if (Object.keys(sent ?? {}).some((k) => k.includes('='))) return unrecorded('send_push');
  if (data.types) return undefined;
  return stepOf(
    'push',
    {},
    {
      // a title or body alone went as an alert, and is written as what it went as
      type: text(a.type) ?? 'alert',
      app: text(a.app),
      title: text(a.title),
      body: text(a.body),
      image: text(a.image),
      data: sent && Object.entries(sent).map(([k, v]) => `${k}=${v}`),
      payload: text(a.payload),
    },
  );
}

/** A click in a web view: a page's id is this session's, so a click on the page that was showing finds the one showing then. */
export const webClickStep = (a: Args, data: Args) =>
  stepOf(
    'web_click',
    {},
    { css: text(a.selector), page: a.page === data.page ? undefined : text(a.page) },
  );

/** A baseline as a flow names it, from the project's root, where a replay finds it; none where it is the project's own. */
function baselineWords(given: unknown) {
  if (typeof given !== 'string') return undefined;
  const near = relative(projectRoot(process.cwd()), resolve(given));
  return near === BASELINE_FILE ? undefined : near.startsWith('..') ? resolve(given) : near;
}

/**
 * An audit: what it found then is no standard, so the step keeps the count its gate would fail on, flagged for a person
 * to set; the same count a replay's verdict takes, of the new findings alone against a baseline, none once it wrote one.
 * The gate is written with the count, the one a step that names none has, so that the count stays that gate's whatever
 * a later version takes for a step with none.
 */
export const auditStep = (a: Args, data: Args) =>
  stepOf(
    'audit',
    { flags: ['review'] },
    {
      types: (a.types as string[] | undefined)?.join(','),
      standard: a.standard as string | undefined,
      settings: (a.settings as string[] | undefined)?.join(','),
      baseline: baselineWords(a.baseline),
      gate: AUDIT_GATE,
      max: (data.issues as Parameters<typeof passesGate>[1][]).filter((f) =>
        passesGate(AUDIT_GATE, f),
      ).length,
    },
  );

/**
 * A drag's record: from its target, named as a tap's is, in a straight line to where it was let go. That is an element
 * where the agent named one a selector finds alone, else a point, which holds for this size of screen as a tap's does.
 */
export async function dragRecord(
  aim: (s: Session, t: Target) => Promise<Aim>,
  size: (s: Session) => Promise<Size | undefined>,
  s: Session,
  st: Extract<Step, { action: 'drag' }>,
) {
  const from = await aim(s, st);
  const end = st.to.x !== undefined && st.to.y !== undefined ? undefined : await aim(s, st.to);
  const drop = end?.selector && !end.flags?.length ? selectorLine(end.selector) : undefined;
  const { x, y } = st.to;
  const point = drop
    ? undefined
    : (end?.element ?? (x !== undefined && y !== undefined ? { x, y } : undefined));
  const screen = point && (await size(s));
  return () =>
    dragStep(from, drop ?? point, { holdMs: st.holdMs, durationMs: st.durationMs, screen });
}

/**
 * A drag as its step: from its target in a straight line to `to`, an element's selector words or a point, which holds
 * for a screen of `screen`'s size alone and is flagged so. An agent's drag and a person's in a window are written alike.
 */
export function dragStep(
  from: Aim,
  to: string | Point | undefined,
  o: { holdMs?: number | undefined; durationMs?: number | undefined; screen?: Size | undefined },
) {
  const point = typeof to === 'object' ? to : undefined;
  const line = typeof to === 'object' ? `${String(to.x)},${String(to.y)}` : to;
  if (!(from.selector || from.args) || !line)
    return unrecorded('swipe_screen to, of an element gone from the screen');
  const flags: Flag[] = [
    ...new Set<Flag>([...(from.flags ?? []), ...(point ? ['coordinates' as const] : [])]),
  ];
  return stepOf(
    'drag',
    { ...from, flags },
    {
      to: line,
      holdMs: o.holdMs,
      durationMs: o.durationMs,
      ...(point && o.screen && { screen: `${o.screen.w}x${o.screen.h}` }),
    },
  );
}
