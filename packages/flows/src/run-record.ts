import { median, RunAudit } from '@appdyno/core';
import { z } from 'zod';
import { FaultCase } from './fault-record.js';
import type { TestCase, TestSuite } from './junit.js';

/** Where a failed attempt ended: what a line of a report says, and the whole of it for whoever reads the one failure. */
const Failure = z.object({
  message: z.string(),
  detail: z.string(),
  line: z.number().int().optional(),
  n: z.number().int().optional(),
  step: z.string().optional(),
  code: z.string().optional(),
  file: z.string().optional(),
  phase: z.enum(['setup', 'teardown']).optional(),
  /** The screen at the failure, as text, its secrets hidden. */
  screen: z.string().optional(),
});

/** What a failed attempt left, each a path under the run's folder. */
const Evidence = z.object({
  shot: z.string().optional(),
  shotMarked: z.string().optional(),
  tree: z.string().optional(),
  video: z.string().optional(),
  log: z.string().optional(),
  crash: z.string().optional(),
  har: z.string().optional(),
});
export type Evidence = z.infer<typeof Evidence>;

const Case = z.object({
  /** A device's serial, as `devices` has it. */
  device: z.string(),
  /** The file as the run was given it, and its path under the folder all of the run's files share. */
  file: z.string(),
  label: z.string(),
  outcome: z.enum(['passed', 'failed', 'flaky', 'not_run']),
  ms: z.number(),
  /** Waited for a device. */
  queuedMs: z.number().optional(),
  app: z
    .object({ id: z.string(), version: z.string().optional(), build: z.string().optional() })
    .optional(),
  /** What this tool had changed on the device when the file's first step ran, and the setup files that ran before it. */
  start: z.object({
    changed: z.record(z.string(), z.string()),
    setup: z.array(z.string()).optional(),
  }),
  attempts: z.array(
    z.object({
      n: z.number().int(),
      outcome: z.enum(['passed', 'failed']),
      ms: z.number(),
      failure: Failure.optional(),
      evidence: Evidence,
    }),
  ),
  /** Of the last attempt. */
  steps: z
    .array(
      z.object({
        n: z.number().int(),
        line: z.number().int(),
        step: z.string(),
        ms: z.number(),
        settledMs: z.number().optional(),
        id: z.string().optional(),
      }),
    )
    .optional(),
  /** The last attempt's steps as a report shows them. */
  out: z.string().optional(),
  teardown: z.object({ ok: z.boolean(), failed: z.array(z.string()) }).optional(),
  /** What was to be cleaned up after each go at the file and was not, the project's cleanup command among it. */
  cleanup: z.object({ ok: z.boolean(), failed: z.array(z.string()) }).optional(),
  /** Why it did not run, where a file before it on its device was not put back after and nothing else says. */
  why: z.string().optional(),
  /** The last attempt's accessibility audits, at its audit steps and under an `audit each` line: `a11y.json`'s. */
  a11y: z.array(RunAudit).optional(),
  /**
   * The last attempt's JSON answers where they changed shape from the project's network baseline, a line each, as
   * `GET host/path: response.total was number, now string`: a warning, which fails nothing.
   */
  drift: z.array(z.string()).optional(),
  /** A go of a fault sweep: the endpoint and the fault it ran with, and what came of it against the clean go. */
  fault: FaultCase.optional(),
  /**
   * A measured file's scenario, and what the gate said of the run it kept: `pass`, `regression` or `inconclusive`; where
   * it was measured again, how many goes were judged pooled, and what measuring again did or why it was not done.
   */
  measured: z
    .object({
      scenario: z.string(),
      outcome: z.string(),
      reasons: z.array(z.string()).optional(),
      goes: z.number().int().optional(),
      remeasured: z.string().optional(),
    })
    .optional(),
  /** The command that runs this file alone on this device: never a value of a param or a secret. */
  rerun: z.string(),
  /** The names whose values `rerun` leaves out: set in the environment or an env file. */
  needs: z.array(z.string()).optional(),
});
export type RunCase = z.infer<typeof Case>;

/** What a run's folder holds, for whoever is about to send it to someone. */
export const Contents = z.object({
  shots: z.number().int(),
  /** Of `shots`, those painted over somewhere. */
  painted: z.number().int(),
  videos: z.number().int(),
  trees: z.number().int(),
  logs: z.number().int(),
  crashes: z.number().int(),
  hars: z.number().int(),
  bytes: z.number().int(),
  secretsListed: z.number().int(),
  /** The kinds a copy was made without. */
  without: z.array(z.string()).optional(),
});
export type Contents = z.infer<typeof Contents>;

const Device = z.object({
  serial: z.string(),
  name: z.string(),
  platform: z.string(),
  os: z.string(),
  model: z.string().optional(),
  virtual: z.boolean(),
  pool: z.boolean().optional(),
  bootMs: z.number().optional(),
  lane: z.number().int().optional(),
  /** A device service's session, and its own page of it, with its video and logs. */
  session: z.object({ service: z.string(), id: z.string(), page: z.string() }).optional(),
  /** A lane's device: its own processes' resident memory in MB, at the start of its files, at the peak and at the end. */
  memMb: z.object({ start: z.number(), peak: z.number(), end: z.number() }).optional(),
  /** Read from the device once, as the run opened it. */
  conditions: z.record(z.string(), z.string()),
});

/** One test run, whole: what `run.json` holds, and what the page, the verdict, JUnit and a pull request's text are made from. */
export const RunRecord = z.object({
  schema: z.literal(1),
  id: z.string(),
  began: z.string(),
  ended: z.string(),
  verdict: z.enum(['PASS', 'FAIL']),
  /** A line a reason, when it failed. */
  why: z.array(z.string()),
  /** As it was run, a param's value left out. */
  command: z.array(z.string()),
  shard: z.object({ i: z.number().int(), n: z.number().int() }).optional(),
  tool: z.object({ version: z.string() }),
  host: z.object({
    os: z.string(),
    arch: z.string(),
    /** The tools the run's devices were driven through, each by its name with its version, as their drivers say them. */
    tools: z.record(z.string(), z.string()).optional(),
    load1: z.number(),
  }),
  repo: z
    .object({
      commit: z.string(),
      branch: z.string().optional(),
      dirty: z.boolean(),
      remote: z.string().optional(),
    })
    .optional(),
  ci: z
    .object({ provider: z.string(), runUrl: z.string().optional(), pr: z.string().optional() })
    .optional(),
  devices: z.array(Device),
  cases: z.array(Case),
  /**
   * The files it had left to run as it was written, each `cart.flow on emulator-5554`: none once it has ended. A record
   * of an earlier version has no such list, and cannot say whether its run ended.
   */
  left: z.array(z.string()).optional(),
  /** Every file a split was made of, by its label, whichever shard it fell to. */
  split: z.array(z.string()).optional(),
  /** The measured files the gate could not decide, which the verdict alone does not say: none where it could. */
  undecided: z.array(z.string()).optional(),
  /** What is said beside the verdict, which stays what it was. */
  notes: z.array(z.string()).optional(),
  contents: Contents,
});
export type RunRecord = z.infer<typeof RunRecord>;

export const FLAKY_FAILS = 'failed by --fail-on-flaky';

/** A run whose file was refused what it would do, as a person's no to a fresh clear: it ran nothing it was there for. */
export const refusedRun = (r: RunRecord) =>
  r.cases.some((c) => c.attempts.at(-1)?.failure?.code === 'PERMISSION_REQUIRED');

/** A measured file a busy host kept from running: what the gate could not decide, and no failure of the file's. */
export const unmeasured = (c: RunCase) =>
  c.outcome === 'not_run' && c.measured?.outcome === 'inconclusive';

/**
 * What the gate said of a measured file, as each report of the run says it: its first reason, and what measuring it
 * again did.
 */
export const gateSaid = (m: NonNullable<RunCase['measured']>) =>
  `${m.reasons?.[0] ?? m.scenario}${m.remeasured ? `; ${m.remeasured}` : ''}`;

/** How many cases ended each way. */
export const tally = (cases: RunCase[]) => {
  const of = (o: RunCase['outcome']) => cases.filter((c) => c.outcome === o).length;
  return {
    passed: of('passed'),
    flaky: of('flaky'),
    failed: of('failed'),
    notRun: of('not_run'),
    teardowns: cases.filter((c) => c.teardown && !c.teardown.ok).length,
    cleanups: cases.filter((c) => c.cleanup && !c.cleanup.ok).length,
  };
};

/** The files a run ended before, as a reason says them: the first by name, as `left` in the record has every one. */
export const stoppedBefore = ([first = 'its first file', ...rest]: string[]) =>
  `stopped before ${first}${rest.length > 0 ? ` and ${rest.length} more` : ''}`;

/**
 * A run's verdict: FAIL for a case that failed or did not run, a flaky one under `failOnFlaky`, a teardown or a cleanup
 * that failed (the next file started from what it left), a measured file the gate calls slower, a file `left` to run, or
 * any of `also`, as a shard that never ran. A measured file a busy host kept from running fails nothing: the gate could not decide it.
 */
export function verdictOf(
  cases: RunCase[],
  { failOnFlaky = false, also = [] as string[], left = [] as string[] } = {},
): Pick<RunRecord, 'verdict' | 'why'> {
  const t = tally(cases);
  const notRun = t.notRun - cases.filter(unmeasured).length;
  const slower = cases.filter((c) => c.measured?.outcome === 'regression').length;
  const why = [
    ...(t.failed > 0 ? [`${t.failed} failed`] : []),
    ...(notRun > 0 ? [`${notRun} not run`] : []),
    ...(slower > 0 ? [`${slower} measured slower`] : []),
    ...(failOnFlaky && t.flaky > 0 ? [`${FLAKY_FAILS}: ${t.flaky} flaky`] : []),
    ...(t.teardowns > 0 ? [`${t.teardowns} teardown failed`] : []),
    ...(t.cleanups > 0 ? [`${t.cleanups} cleanup failed`] : []),
    ...(left.length > 0 ? [stoppedBefore(left)] : []),
    ...also,
  ];
  return { verdict: why.length > 0 ? 'FAIL' : 'PASS', why };
}

/** The measured files the gate could not decide, as a reason names a file. */
export const undecidedIn = (cases: RunCase[]) =>
  cases
    .filter((c) => c.measured?.outcome === 'inconclusive')
    .map((c) => `${c.label} on ${c.device}`);

/** A reason of a verdict that its cases give, which a merge says again of all the cases it holds. */
const OF_CASES = /^\d+ (?:failed|not run|measured slower|teardown failed|cleanup failed)$/;
/** The reasons of a verdict beside its cases, as a shard or a lane that never ran: a merge keeps them. */
export const besideCases = (why: string[]) =>
  why.filter((w) => !OF_CASES.test(w) && !w.startsWith(FLAKY_FAILS));

/** What each file took on an earlier run, in ms, by its name in the run: what a split by time reads. */
export const Timings = z.record(z.string(), z.number().nonnegative());
export type Timings = z.infer<typeof Timings>;

/** Each file's time in a run, the middle of its cases' where it ran on several devices: a case that did not run aside. */
export function timingsOf(r: RunRecord): Timings {
  const ran = r.cases.filter((c) => c.outcome !== 'not_run');
  const labels = [...new Set(ran.map((c) => c.label))];
  return Object.fromEntries(
    labels.map((l) => [l, Math.round(median(ran.filter((c) => c.label === l).map((c) => c.ms)))]),
  );
}

/** A failed attempt's files, the picture first: what a report attaches to its case. */
export const attachmentsOf = (e: Evidence) =>
  [e.shotMarked, e.shot, e.video, e.tree, e.log, e.crash, e.har].flatMap((f) => f ?? []);

/**
 * A measured file's gate as a case of its own, beside the file's, which stays what its steps came to: failed where the
 * gate calls it slower, skipped where it could not decide, and none where it passed.
 */
function gateCase(c: RunCase): TestCase[] {
  const m = c.measured;
  if (!m || unmeasured(c) || (m.outcome !== 'regression' && m.outcome !== 'inconclusive'))
    return [];
  const said = gateSaid(m);
  const all = [...(m.reasons ?? []), ...(m.remeasured ? [m.remeasured] : [])].join('\n');
  return [
    {
      name: `${c.label} (measure)`,
      ms: 0,
      ...(m.outcome === 'regression'
        ? { failure: { message: said, detail: all } }
        : { skipped: `inconclusive: ${said}`, ...(all && { out: all }) }),
    },
  ];
}

/**
 * The record as JUnit takes it: a suite per device, a case per file, one more each for a teardown and a cleanup that
 * failed, and one for a measured file's gate that did not pass. A file that did not run fails with why. A file a busy
 * host kept from being measured is skipped, not failed: the gate could not decide it. What else failed the run, with no
 * case of its own, fails as one: a shard that did not run or did not end in a suite `shards`, and the rest, as a file
 * `--fail-on-flaky` met, in a suite `run`. `pathOf` turns a path under the run's folder into the one a CI system finds the
 * file by.
 */
export function suitesOf(r: RunRecord, pathOf: (under: string) => string): TestSuite[] {
  const beside = r.why.filter((w) => !OF_CASES.test(w));
  const suite = (name: string, why: string[]) =>
    why.length > 0
      ? [{ name, cases: why.map((w) => ({ name: w, ms: 0, failure: { message: w, detail: w } })) }]
      : [];
  return [
    ...suite(
      'shards',
      beside.filter((w) => w.startsWith('shard ')),
    ),
    ...suite(
      'run',
      beside.filter((w) => !w.startsWith('shard ')),
    ),
    ...deviceSuites(r, pathOf),
  ];
}

/** A suite per device, a case per file and those beside it. */
export function deviceSuites(r: RunRecord, pathOf: (under: string) => string): TestSuite[] {
  const names = [...new Set(r.cases.map((c) => c.device))];
  const sessionOf = (device: string) => r.devices.find((d) => d.serial === device)?.session;
  return names.map((device) => ({
    name: device,
    cases: r.cases
      .filter((c) => c.device === device)
      .flatMap((c): TestCase[] => {
        const busy = unmeasured(c);
        const session = sessionOf(device);
        // what kept a busy host's file from running is no failed attempt, nor a retried one
        const failed = busy
          ? []
          : c.attempts.flatMap((a) =>
              a.failure ? [{ evidence: a.evidence, failure: a.failure }] : [],
            );
        const last = c.outcome === 'failed' || c.outcome === 'not_run' ? failed.at(-1) : undefined;
        const plain = ({ message, detail }: z.infer<typeof Failure>) => ({ message, detail });
        const retried = failed.filter((a) => a !== last).map((a) => plain(a.failure));
        const failure = last
          ? plain(last.failure)
          : c.why && { message: `not run: ${c.why}`, detail: c.why };
        // a change of shape fails nothing and skips nothing: it is said where the case's output is read
        const drift = (c.drift ?? []).map((d) => `drift: ${d}`);
        const out = [c.out, ...drift].filter(Boolean).join('\n');
        return [
          {
            name: c.label,
            ms: c.ms,
            ...(failure && { failure }),
            ...(busy && c.measured && { skipped: `inconclusive: ${gateSaid(c.measured)}` }),
            ...(retried.length > 0 && { retried }),
            ...(out && { out }),
            properties: {
              'appdyno.device': c.device,
              ...(session && { 'appdyno.session': session.page }),
              ...(r.repo && { 'appdyno.commit': r.repo.commit }),
              ...(r.shard && { 'appdyno.shard': `${r.shard.i}/${r.shard.n}` }),
              'appdyno.rerun': c.rerun,
            },
            attachments: failed.flatMap((a) => attachmentsOf(a.evidence)).map(pathOf),
          },
          ...gateCase(c),
          ...(['teardown', 'cleanup'] as const).flatMap((part) => {
            const left = c[part]?.failed ?? [];
            return left[0] === undefined
              ? []
              : [
                  {
                    name: `${c.label} (${part})`,
                    ms: 0,
                    failure: { message: left[0], detail: left.join('\n') },
                  },
                ];
          }),
        ];
      }),
  }));
}
