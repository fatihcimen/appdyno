import {
  anchorsOf,
  AuditGate,
  LOCALE_LANGUAGE,
  must,
  reportProgress,
  runAuditOf,
  runFindingOf,
  sameScreen,
  sizeUnitOf,
  variantFindings,
  type RunAudit,
  type Swept,
} from '@appdyno/core';
import { AUDIT_GATE, stepsInOrder, type Flow, type FlowStep, type RunResult } from '@appdyno/flows';
import type { AuditType, Standard, SweepVariant } from '@appdyno/protocol';
import { keptAsIs } from '../a11y-sweep.js';
import { evaluatedOf, lastAudit, OBSERVED_MAX } from '../audit-scan.js';
import { auditOfScreen } from '../audit-screens.js';
import type { Session } from '../session.js';
import { ToolError, type Op, type ToolResult } from '../tool.js';
import { opCall, type StepPlace } from './op-call.js';
import { auditWithin } from './own-checks.js';
import type { ReplayOptions } from './runner.js';

/**
 * What a run keeps of its audits: each as answered, and the screen it was of, in order; the screens an `audit each`
 * line audited, by layout; that line once read. `locale`: the language a run starts its flow in again, whose audits are
 * the run's own, to compare with the run's in the app's own language.
 */
export type Audits = {
  audits: RunAudit[];
  swept: Swept[];
  seen: Set<string>;
  each?: FlowStep;
  locale?: SweepVariant;
};

type Place = StepPlace & Audits;
type Ended = NonNullable<RunAudit['sweep']>['ran'][number]['outcome'];
type Back = { restored: string[]; notRestored: string[] };
/** A go at a flow, its audits kept in `audits`: a run in another language is one. */
type Go = (
  s: Session,
  flow: Flow,
  file: string,
  o: ReplayOptions,
  audits: Audits,
) => Promise<RunResult>;

/** An audit of a run in another language: no baseline file was matched with its findings, and no gate counted them. */
const unmatched = ({ baseline: _, gate: _gate, ...a }: RunAudit): RunAudit => a;

/** An audit the tool answered, kept with the screen it was of: `after`, the step whose new screen `audit each` took. */
function keep(s: Session, st: FlowStep, at: Place, t0: number, after?: number) {
  const last = lastAudit.get(s);
  if (!last) return;
  // the screen audited, not one a sweep's settings left a read of
  const { screen } = last;
  at.seen.add(screen);
  at.swept.push(last.swept);
  at.audits.push(
    runAuditOf(last.scan, {
      line: st.line,
      ...(st.file && { file: st.file }),
      ...(after !== undefined && { after }),
      screen,
      ms: Date.now() - t0,
      gate: AuditGate.catch(AUDIT_GATE).parse(st.args.gate),
    }),
  );
}

/**
 * A run's audits: each kept as the tool answered it, an `audit each` line's on every new screen, and the flow started
 * again in each pseudo-language its audit steps ask for.
 */
export function runAudits(
  ops: () => Record<string, Op>,
  opInput: (name: string, args: Record<string, unknown>, where: string) => Record<string, unknown>,
  clean: (s: string) => string,
) {
  /** In another language, an audit is the run's own, of the screen alone: compared after, and failing no step. */
  const ownAudit = async (s: Session, st: FlowStep, at: Place, t0: number, after?: number) => {
    const types = (st.args.types as string | undefined)?.split(',') as AuditType[] | undefined;
    const { r, screen } = await auditOfScreen(s, () =>
      s.device.audit({ ...(types && { types }), maxIssues: OBSERVED_MAX }),
    );
    const judged = await evaluatedOf(s, r, screen, {
      standard: st.args.standard as Standard | undefined,
      types,
      clean,
      // the language's own rules find more than the audit did
      sweep: true,
    });
    at.seen.add(screen.hash);
    at.swept.push(judged);
    at.audits.push(
      runAuditOf(judged.scan, {
        line: st.line,
        ...(st.file && { file: st.file }),
        ...(after !== undefined && { after }),
        screen: screen.hash,
        ms: Date.now() - t0,
      }),
    );
  };

  /** Under an `audit each` line, the screen a step led to, audited once by its layout as if that line stood here. */
  const auditEach = async (s: Session, st: FlowStep, at: Place) => {
    const each = must(at.each, 'an audit each line');
    const now = await s.current();
    if (at.seen.has(now.hash)) return;
    at.seen.add(now.hash);
    const t0 = Date.now();
    if (at.locale) {
      await ownAudit(s, each, at, t0, st.line);
      return undefined;
    }
    const [name, args] = opCall(each, at);
    const answered = await must(ops()[name], `the op ${name}`).handler(
      opInput(name, args, `audit each, line ${String(each.line)}`),
    );
    keep(s, each, at, t0, st.line);
    try {
      const said = auditWithin(each, answered);
      return said && `audit each (line ${String(each.line)}): ${said}`;
    } catch (e) {
      if (!(e instanceof ToolError)) throw e;
      throw new ToolError(
        `audit each (line ${String(each.line)}) on the screen this step led to: ${e.message}`,
        e.code,
        e.hint,
      );
    }
  };

  /**
   * The flow started again in each pseudo-language its audit steps ask for, right to left or long, and its audits
   * compared one by one with the run's own: what the language's rules find there, which fails no step. A screen of one
   * run is another's by its place among the audits and by half its anchors. The app's own language is put back after.
   */
  const languages = async (
    s: Session,
    flow: Flow,
    file: string,
    o: ReplayOptions,
    mine: Audits,
    go: Go,
  ) => {
    const steps = stepsInOrder(flow, 1, s.device.platform);
    const asked = [
      ...new Set(
        steps
          .filter((st) => st.action === 'audit')
          .flatMap((st) => String(st.args.settings ?? '').split(',')),
      ),
    ].filter((x): x is keyof typeof LOCALE_LANGUAGE => x in LOCALE_LANGUAGE);
    const out: RunAudit[] = [];
    const first = mine.audits[0];
    const by = {
      platform: s.device.platform,
      app: s.appId,
      words: sizeUnitOf(s.device).words,
      clean,
    };
    // a measure of each step, a test's progress and what a failure leaves are the run's own, not its run in another
    // language's
    const { onStep: _step, progress: _progress, evidence: _evidence, ...again } = o;
    for (const setting of asked) {
      const variant = { setting, value: LOCALE_LANGUAGE[setting] };
      const said = (outcome: Ended, why: string, back: Back = { restored: [], notRestored: [] }) =>
        first &&
        out.push({
          ...unmatched(first),
          issues: [],
          sweep: { ran: [{ ...variant, outcome, why }], ...back },
        });
      if (!steps.some((st) => st.action === 'launch')) {
        said('not-set', `the flow starts no app: a launch line would start it in ${variant.value}`);
        continue;
      }
      // the project's cleanup is handed one run's printed values
      if (steps.some((st) => st.action === 'prepare')) {
        said('not-set', 'its prepare steps would run again');
        continue;
      }
      reportProgress(`${setting} ${variant.value}: the flow again`);
      const theirs: Audits = { audits: [], swept: [], seen: new Set(), locale: variant };
      const back = await keptAsIs(s, ['locale'], s.appId);
      let failed: string | undefined;
      try {
        const r = await go(s, flow, file, again, theirs);
        if (!r.passed) failed = (r.failure?.message ?? 'it did not pass').split('\n')[0];
      } catch (e) {
        failed = (e as Error).message;
      }
      const put = await back();
      if (failed) {
        said('failed', `the flow in ${variant.value}: ${failed}`, put);
        continue;
      }
      mine.audits.forEach((a, k) => {
        const base = mine.swept[k];
        const v = theirs.swept[k];
        if (!base || !v) return;
        const same = sameScreen(anchorsOf(base.elements), anchorsOf(v.elements));
        const found = same ? variantFindings(base, { ...v, variant }, by) : [];
        out.push({
          ...unmatched(a),
          ms: theirs.audits[k]?.ms ?? 0,
          issues: found.map(runFindingOf),
          sweep: { ran: [{ ...variant, outcome: same ? 'checked' : 'screen-changed' }], ...put },
        });
      });
    }
    return out;
  };

  /** A step of a run in another language that is the run's own: an audit, of the screen alone; a picture, none. */
  const inLanguage = async (s: Session, st: FlowStep, at: Place, t0: number) => {
    if (st.action === 'audit') {
      await ownAudit(s, st, at, t0);
      if (st.args.each) at.each = st;
      return { actMs: Date.now() - t0 };
    }
    // a picture in another language is no baseline's, and the run's own pictures stay as it took them
    return st.action === 'visual' || st.action === 'screenshot' ? { actMs: 0 } : undefined;
  };

  /**
   * After a step: an audit step's answer kept and held to its gate, else the screen the step led to under an `audit
   * each` line; what a baseline file said, for the step's line.
   */
  const afterStep = async (
    s: Session,
    st: FlowStep,
    at: Place,
    t0: number,
    answered: ToolResult | undefined,
  ) => {
    if (st.action === 'audit' && answered) {
      keep(s, st, at, t0);
      if (st.args.each) at.each = st;
      return auditWithin(st, answered);
    }
    return at.each ? auditEach(s, st, at) : undefined;
  };

  /** A go at the flow and, after a pass that was not measured, a go in each language its audit steps ask for. */
  const goAndAgain = async (s: Session, flow: Flow, file: string, o: ReplayOptions, go: Go) => {
    const mine: Audits = { audits: [], swept: [], seen: new Set() };
    const result = await go(s, flow, file, o, mine);
    // a measured go is timed, and runs again only as its measure asks
    if (!result.passed || o.onStep) return result;
    const more = await languages(s, flow, file, o, mine, go);
    if (more.length) result.a11y = [...(result.a11y ?? []), ...more];
    return result;
  };

  return { inLanguage, afterStep, goAndAgain };
}
