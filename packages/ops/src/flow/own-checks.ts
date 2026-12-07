import {
  baselineLine,
  pause,
  selectIn,
  type AppNotification,
  type ScreenElement,
} from '@appdyno/core';
import type { BaselineSummary } from '@appdyno/protocol';
import { AUDIT_GATE, selectorLine, type FlowStep } from '@appdyno/flows';
import { notificationsOf } from '../notifications.js';
import { noApp } from '../policy.js';
import type { Session } from '../session.js';
import { ToolError, type ToolResult } from '../tool.js';
import { REPLAY_WAIT_MS } from './op-call.js';

/** Between two reads of a clipboard, or of the notifications, that do not hold what a step waits for. */
const CLIPBOARD_GAP_MS = 250;

/**
 * The checks a run makes itself, by a read of the device and no tool: how many elements a selector names, and what the
 * clipboard holds; and a wait, which reads nothing. No tool's answer is their verdict, so no tool's schema grows by them.
 */
export const checkedHere = (st: FlowStep) =>
  (st.action === 'assert' && st.args.check === 'count') ||
  (st.action === 'clipboard' && st.args.text === undefined) ||
  st.action === 'notification' ||
  st.action === 'wait';

/**
 * A `notification` step: the app shows one whose title or text has `contains=`, waited for as an `assert` is, else it
 * fails naming what the app shows.
 */
async function notified(s: Session, want: string, ms: number, clean: (text: string) => string) {
  const app = s.appId;
  if (!app) throw noApp();
  const has = (n: AppNotification) =>
    !n.dismissed && [n.title, n.text].some((w) => w?.includes(want));
  const until = Date.now() + ms;
  let shown = (await notificationsOf(s, app, clean)).notifications;
  while (!shown.some(has) && Date.now() < until) {
    await pause(CLIPBOARD_GAP_MS);
    shown = (await notificationsOf(s, app, clean)).notifications;
  }
  if (shown.some(has)) return;
  const now = shown.filter((n) => !n.dismissed).map((n) => JSON.stringify(n.title ?? ''));
  throw new ToolError(
    `${app} shows no notification with ${JSON.stringify(clean(want))}${now.length > 0 ? `: it shows ${now.join(', ')}` : ': it shows none'}`,
    'CHECK_FAILED',
  );
}

/** A count that `equals=`, or `min=` and `max=`, allow. */
const countFits = (a: FlowStep['args'], n: number) =>
  a.equals !== undefined
    ? n === Number(a.equals)
    : n >= ((a.min as number | undefined) ?? 0) && n <= ((a.max as number | undefined) ?? Infinity);

const countWanted = (a: FlowStep['args']) =>
  a.equals !== undefined
    ? String(a.equals)
    : [
        ...(a.min !== undefined ? [`at least ${String(a.min)}`] : []),
        ...(a.max !== undefined ? [`at most ${String(a.max)}`] : []),
      ].join(' and ');

/**
 * Such a check, waited for as an `assert` is: it holds, or the step fails saying what the device held, a secret in it
 * hidden.
 */
export async function checkHere(
  s: Session,
  st: FlowStep,
  clean: (text: string) => string,
  line: (e: ScreenElement, among?: ScreenElement[]) => string,
) {
  const a = st.args;
  if (st.action === 'wait') return pause(a.ms as number);
  const ms = (a.timeoutMs as number | undefined) ?? REPLAY_WAIT_MS;
  if (st.action === 'assert') {
    const sel = st.selector ?? {};
    const { screen } = await s.until((x) => countFits(a, selectIn(x.list, sel).length), ms);
    if (!screen) throw new ToolError('the screen could not be read to count on', 'CHECK_FAILED');
    const hits = selectIn(screen.list, sel);
    if (countFits(a, hits.length)) return;
    throw new ToolError(
      clean(
        `${hits.length} elements match ${selectorLine(sel)}, not ${countWanted(a)}${
          hits.length > 0
            ? `: ${hits
                .slice(0, 5)
                .map((e) => line(e, hits))
                .join('; ')}`
            : ''
        }`,
      ),
      'CHECK_FAILED',
    );
  }
  if (st.action === 'notification') return notified(s, String(a.contains), ms, clean);
  const want = String(a.equals ?? a.contains);
  const holds = (held: string | undefined) =>
    held !== undefined && (a.equals !== undefined ? held === want : held.includes(want));
  const until = Date.now() + ms;
  let held = await s.device.getClipboard();
  while (!holds(held) && Date.now() < until) {
    await pause(CLIPBOARD_GAP_MS);
    held = await s.device.getClipboard();
  }
  if (holds(held)) return;
  throw new ToolError(
    `the clipboard ${held === undefined ? 'is empty' : `holds ${JSON.stringify(clean(held))}`}: it ${a.equals !== undefined ? 'is not' : 'has no'} ${JSON.stringify(clean(want))}`,
    'CHECK_FAILED',
  );
}

type Found = {
  id?: string;
  outcome?: string;
  confidence?: string;
  class?: string;
  criteria?: string[];
  message: string;
  label?: string;
  baseline?: string;
};

/**
 * Whether a finding counts against an audit step's `max=`: `all` every one, `certain` the failed WCAG ones that are,
 * `likely` those too; against a baseline, only one neither in it nor waived.
 */
export const passesGate = (gate: string, f: Found) =>
  (f.baseline ?? 'new') === 'new' &&
  (gate === 'all' ||
    (f.class === 'wcag' &&
      f.outcome === 'failed' &&
      (f.confidence === 'certain' || (gate === 'likely' && f.confidence === 'likely'))));

/**
 * An `audit` step's verdict on what the audit found: more findings past its gate, every finding unless given, than
 * `max=` allows, 0 unless given, fail it, and so does an audit the device stopped at its limit, whose count is not
 * known. Against a baseline it says what the file said: the step's line has it where it passed.
 */
export function auditWithin(st: FlowStep, answered: ToolResult) {
  const { issues, truncated, observedAll, baseline } = answered.data as {
    issues: Found[];
    truncated: boolean;
    observedAll?: boolean;
    baseline?: BaselineSummary;
  };
  const max = (st.args.max as number | undefined) ?? 0;
  const gate = (st.args.gate as string | undefined) ?? AUDIT_GATE;
  const counted = issues.filter((f) => passesGate(gate, f));
  // the list holds the gate's findings first, the new ones first against a baseline, so one cut while they still came
  // has more; a device cut, any number more
  const cut =
    observedAll === false ||
    (truncated && ((gate === 'all' && !baseline) || counted.length === issues.length));
  const said = baseline && baselineLine(baseline, '--update-baselines');
  if (!cut && counted.length <= max) return said;
  const what =
    gate === 'all'
      ? 'findings'
      : `failed ${gate === 'likely' ? 'certain or likely' : 'certain'} findings`;
  const found = counted.slice(0, 5).map((f) => {
    const words = f.label ? ` ${JSON.stringify(f.label)}` : '';
    return `${f.id ?? ''} ${f.criteria?.join(',') ?? ''} ${f.message}${words}`.trim();
  });
  // one line, as a count's is: a run's verdict and JUnit keep a failure's first line alone
  throw new ToolError(
    `${counted.length}${cut ? ' or more (more not shown)' : ''} ${baseline ? 'new ' : ''}${what}, and this step allows ${max}${found.length > 0 ? `: ${found.join('; ')}` : ''}${said ? `; ${said}` : ''}`,
    'CHECK_FAILED',
  );
}
