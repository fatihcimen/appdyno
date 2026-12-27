import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { safeName, type NetworkEntry, type Screen } from '@appdyno/core';
import {
  BROKEN,
  FAULTS,
  stepLine,
  took,
  type Fault,
  type FaultCase,
  type RunResult,
  type StepEvent,
} from '@appdyno/flows';
import type { ServerContext } from '../context.js';
import { ONE } from '../network-body.js';
import { captures, readCapture } from '../network-capture.js';
import { requestsFrom } from '../network-check.js';
import { captureDetail } from '../network-detail.js';
import { ruleId } from '../network-rules.js';
import { placeOf } from '../network-list.js';
import { addressOf, startOf, stepOfAction, tieByTime, tiesOf } from '../network-ties.js';
import type { Session } from '../session.js';
import { ToolError } from '../tool.js';
import { judged, linesOf, type Judged } from './fault-judge.js';
import { leftOut, named } from './fault-scope.js';
import { countedOf } from './lane.js';
import type { FlowRunner, ReplayOptions } from './runner.js';
import { fileRunner, type Around, type FileOptions, type FileRun } from './test-file.js';
import { served } from './test-network.js';
import type { RunItem } from './test-plan.js';
import { endpointOf } from './test-shapes.js';

/** The endpoints a sweep takes of each file where the run names no budget: those its first screens need. */
export const FAULT_BUDGET = 3;
/** The most a budget may be: each is four more goes of the file. */
export const MOST_FAULT_BUDGET = 50;
/** How long a request that times out is held first: a spinner's time, and the sweep's own kept short. */
export const TIMEOUT_HOLD_MS = 2_000;
/** A JSON body cut short, as a connection lost midway leaves one. */
const CUT_BODY = '{"appdyno":';
/** The file of a fault's rule, in its case's folder: the go's evidence, and what a run of it alone takes. */
const FAULT_RULES = 'fault.rules';

/**
 * What a sweep refuses before the run begins: a budget out of its range; another network of each file's, as a
 * scenario's, a recording's or a replay's, or a measure, beside its faults; more than one device.
 */
export function checkFaults(o: {
  faults?: number | undefined;
  devices: string[];
  parallel?: unknown;
  eachDevice?: boolean | undefined;
  scenarios?: string[] | undefined;
  network?: string | undefined;
  iterations?: number | undefined;
}) {
  if (o.faults === undefined) return;
  if (!Number.isInteger(o.faults) || o.faults < 1 || o.faults > MOST_FAULT_BUDGET)
    throw new ToolError(
      `--fault-budget is a whole number of endpoints from 1 to ${MOST_FAULT_BUDGET}: ${o.faults}`,
      'INVALID_ARGUMENT',
    );
  const other = o.scenarios
    ? '--scenarios'
    : o.network
      ? `--${o.network}-network`
      : o.iterations
        ? '--measure'
        : undefined;
  if (other)
    throw new ToolError(
      `--faults runs each file on a rule of its own a go: it goes without ${other}`,
      'INVALID_ARGUMENT',
    );
  if (o.devices.length > 1 || o.parallel || o.eachDevice || o.devices.some((d) => countedOf(d)))
    throw new ToolError(
      '--faults sweeps on one device: name one, or none for the default',
      'INVALID_ARGUMENT',
    );
}

/** An endpoint a file's clean go called, and what a fault's rule takes and answers of it. */
export type Endpoint = {
  /** As the network baseline keys one: `GET host/path`, a part that names one thing `{id}`. */
  key: string;
  method: string;
  /** The rule's request: its host and path, a part that names one thing `*`, any query. */
  request: string;
  /** The step that first called it, from 1. */
  step: number;
  /** The clean answer's status and Content-Type. */
  status: number;
  type?: string;
};

/** A step's call as the clean go timed it on this Mac: an action under it began within. */
type Span = { n: number; began: number; at: number };

/** A go of a sweep: the endpoint, the fault, its rule, and the clean go it is judged against. */
export type FaultItem = {
  endpoint: Endpoint;
  kind: Fault;
  rule: string;
  clean: RunResult;
  /** The lines of the clean go's screens: what stood there with no fault shows nothing of one. */
  had: readonly string[];
};

/**
 * The endpoints of a server's own answers among `entries`, in the order they were first called: none a rule made, no
 * picture. Each is under the step whose action began it, by `began` (a request's id to its action's start), or the
 * first step where none did, as the app called it before any, long after one, or at regular intervals. `id`: a request of it.
 */
export function endpointsOf(
  entries: readonly NetworkEntry[],
  began: ReadonlyMap<number, number>,
  spans: readonly Span[],
) {
  const first = new Map<string, Endpoint & { id?: number }>();
  const ordered = entries
    .filter((e) => served(e) && !placeOf(e.url ?? '').image)
    .sort((a, b) => startOf(a) - startOf(b));
  for (const e of ordered) {
    const { host, path } = addressOf(e.url);
    const request = `${host}${path
      .split('/')
      .map((p) => (ONE.test(p) ? '*' : p))
      .join('/')}`;
    const method = e.method ?? 'GET';
    if (first.has(`${method} ${request}`)) continue;
    const at = e.id === undefined ? undefined : began.get(e.id);
    const i = at === undefined ? -1 : stepOfAction(spans, at);
    first.set(`${method} ${request}`, {
      key: endpointOf(e),
      method,
      request,
      step: spans[i]?.n ?? spans[0]?.n ?? 1,
      status: e.status ?? 200,
      ...(e.id !== undefined && { id: e.id }),
    });
  }
  return [...first.values()];
}

/**
 * A fault as a rule, a mock step's words after `mock`: a 500; no network; no answer, after `TIMEOUT_HOLD_MS` held; the
 * clean answer's status and Content-Type, so that the app reads it as it would, with a JSON body cut short.
 */
export function faultRule(e: Endpoint, kind: Fault) {
  const does: Record<Fault, Record<string, string | number>> = {
    '500': { status: 500 },
    offline: { fail: 'offline' },
    timeout: { fail: 'timeout', delayMs: TIMEOUT_HOLD_MS },
    'cut-json': { status: e.status, body: CUT_BODY, type: e.type ?? 'application/json' },
  };
  const args = { request: e.request, method: e.method, ...does[kind] };
  return stepLine({ action: 'mock', line: 0, flags: [], args }).replace(/^mock /, '');
}

/** What a fault's rule sent, for its evidence: a line of what it answers with, where it answers. */
const sentBy = (e: Endpoint, kind: Fault) =>
  kind === 'cut-json'
    ? `answered ${e.status}, Content-Type: ${e.type ?? 'application/json'}, with a cut JSON body`
    : kind === '500'
      ? 'answered 500 with no body'
      : kind === 'offline'
        ? 'failed as with no network'
        : `no answer: held ${TIMEOUT_HOLD_MS / 1_000} s at least, then timed out`;

/**
 * The endpoints the clean go called, past the request `after`, by the capture its run started or found, and what it
 * called besides. Its requests not read is an error, as a file that called nothing to sweep reads the same without it.
 */
async function calledBy(
  ctx: ServerContext,
  s: Session,
  after: number | undefined,
  spans: readonly Span[],
  budget: number,
) {
  const { serial } = s.device;
  const c = captures.read(serial);
  const unread = (why: string) =>
    new ToolError(
      `its clean go passed, and the requests it made could not be read, so no fault was tried: ${why}`,
      'AGENT_UNAVAILABLE',
      'run it again; capture_network list says whether a capture runs',
    );
  if (!c?.handle) throw unread('no capture ran at its end');
  const read = await readCapture(s, c, true).catch((e: unknown) => {
    throw unread((e as Error).message);
  });
  if (!read) throw unread("another appdyno server keeps this device's capture");
  tieByTime(serial, c.since, read.entries);
  const began = new Map(
    tiesOf(serial)
      .filter((t) => t.since === c.since)
      .flatMap((t) => t.requests.map((r) => [r.id, t.at] as const)),
  );
  const own = read.entries.filter((e) => (e.id ?? -1) > (after ?? -1));
  const all = endpointsOf(own, began, spans);
  const detail = captureDetail(s, c);
  const endpoints = await Promise.all(
    all.slice(0, budget).map(async ({ id, ...e }): Promise<Endpoint> => {
      const d = id === undefined ? undefined : await detail(id).catch(() => undefined);
      const type = Object.entries(d?.responseHeaders ?? {}).find(([k]) =>
        /^content-type$/i.test(k),
      )?.[1];
      return type ? { ...e, type } : e;
    }),
  );
  return {
    endpoints,
    past: all.slice(budget).map((e) => e.key),
    left: leftOut(own, new Set(all.map((e) => e.key))),
  };
}

/** A file whose clean go passed, as the sweep keeps it until its goes run. */
type Learned = {
  file: string;
  label: string;
  ms: number;
  clean: RunResult;
  had: readonly string[];
  endpoints: Endpoint[];
  /** Those it called past the budget. */
  past: string[];
  /** What it called that no sweep takes, a line each reason. */
  left: string[];
};

/**
 * Why a flow that held says nothing of its fault: no request since `after` met its rule, as an answer the app kept from
 * the clean go is not asked for again. None where one did.
 */
async function unmet(s: Session, after: number | undefined, rule: string) {
  const c = captures.read(s.device.serial);
  const read = c?.handle && (await readCapture(s, c, true).catch(() => undefined));
  if (!read) return "this go's requests could not be read";
  const id = ruleId(rule);
  return read.entries.some((e) => e.rule === id && (e.id ?? -1) > (after ?? -1))
    ? undefined
    : 'the app did not ask for it in this go';
}

/** A judgement as a line says it. */
const saidOf = (j: Judged) =>
  `${j.outcome}${j.step === undefined ? '' : ` at step ${j.step}`}${j.shows ? `: ${j.shows}` : ''}`;

/**
 * A run's fault sweep on one device. Each go, the clean one too, stops the app before its rules are set and starts it
 * after, so that none begins on what the one before left. `learn`: a file's clean go, run under the probe with its
 * steps timed, which once it passed keeps the endpoints it called, `budget` at most. `items`: the goes of the files
 * learned since, each a fault of an endpoint, its rule in a `.rules` file in its case's folder, which the go starts
 * with as a scenario's; the plan said once, with the least it takes at the clean goes' pace, and what the rest may take
 * once a go is done. `run`: a go, with no retry and no line of its own. `watch`: what a go's run leaves, and the go's
 * case once judged against its clean go.
 */
export function faultSweep(
  ctx: ServerContext,
  runner: FlowRunner,
  o: FileOptions & { artifacts: string; budget: number },
  log: (line: string) => void,
) {
  let learned: Learned[] = [];
  /** The goes the plan said, how many are done, and when the first began: what the rest may take, said once. */
  let pace: { goes: number; done: number; began: number; past: string[] } | undefined;
  /** Why a file that ran is not swept, by its label, and what it called: a retry that passed takes its out. */
  const unswept = new Map<string, { why: string; left: string[] }>();
  return {
    learn:
      (s: Session, file: string, label: string): Around =>
      async (go, run) => {
        const spans: Span[] = [];
        const had = new Set<string>();
        const from = await requestsFrom(s).catch(() => undefined);
        const onStep = async (e: StepEvent) => {
          if (e.phase === 'before') spans.push({ n: e.n, began: Date.now(), at: Infinity });
          else {
            const span = spans.findLast((x) => x.n === e.n);
            if (span) span.at = Date.now();
          }
          // the screen the step was read on, as it was read: no read of the device is made for it
          for (const line of s.fresh ? linesOf(s.fresh) : []) had.add(line);
          await go.onStep?.(e);
        };
        const t0 = Date.now();
        const clean = await run({
          ...go,
          bodies: true,
          network: go.network ?? {},
          onStep,
          startFresh: true,
        });
        const ms = Date.now() - t0;
        if (!clean.passed) {
          unswept.set(label, { why: 'its clean go failed', left: [] });
          return clean;
        }
        const seen = await calledBy(ctx, s, from?.(), spans, o.budget);
        if (seen.endpoints.length === 0)
          unswept.set(label, {
            why: "its clean go called no server's own endpoint that ended",
            left: seen.left,
          });
        else {
          unswept.delete(label);
          learned.push({ file, label, ms, clean, had: [...had], ...seen });
        }
        return clean;
      },

    items(device: string): (RunItem & { fault: FaultItem })[] {
      const now = learned;
      learned = [];
      for (const [label, { why, left }] of unswept) {
        log(`  ${label}: not swept, as ${why}`);
        for (const line of left) log(`  ${label}: not swept, ${line}`);
      }
      unswept.clear();
      if (now.length === 0) return [];
      const endpoints = now.reduce((n, l) => n + l.endpoints.length, 0);
      const goes = endpoints * FAULTS.length;
      // the clean go's time, its start's included, is the least a go takes: one that fails waits on its step besides
      const ms = now.reduce((n, l) => n + l.ms * l.endpoints.length * FAULTS.length, 0);
      const past = now.flatMap((l) => l.past);
      log(
        `sweeping ${now.length} ${now.length === 1 ? 'file' : 'files'}: ${endpoints} ${endpoints === 1 ? 'endpoint' : 'endpoints'} × ${FAULTS.length} faults, ${goes} more goes, at least ${took(ms)} at the clean ${now.length === 1 ? "go's" : "goes'"} pace${past.length > 0 ? `; ${past.length} more past the budget of ${o.budget} a file, which --fault-budget raises` : ''}`,
      );
      for (const l of now) {
        log(`  ${l.label}: ${named(l.endpoints.map((e) => e.key))}`);
        for (const line of [
          ...(l.past.length ? [`past the budget: ${named(l.past)}`] : []),
          ...l.left,
        ])
          log(`  ${l.label}: not swept, ${line}`);
      }
      pace = { goes, done: 0, began: Date.now(), past: [...new Set(past)] };
      return now.flatMap((l) =>
        l.endpoints.flatMap((endpoint) =>
          FAULTS.map((kind) => {
            const label = `${l.label}@${kind} ${endpoint.key}`;
            const rule = faultRule(endpoint, kind);
            const from = join(o.artifacts, safeName(device), safeName(label), FAULT_RULES);
            mkdirSync(dirname(from), { recursive: true });
            writeFileSync(
              from,
              `# ${kind} on ${endpoint.key}: ${sentBy(endpoint, kind)}\n${rule}\n`,
            );
            return {
              file: l.file,
              label,
              scenario: { name: `${kind} ${endpoint.key}`, from },
              fault: { endpoint, kind, rule, clean: l.clean, had: l.had },
            };
          }),
        ),
      );
    },

    // a go's own lines are the sweep's to say, once judged: what it could not put back or clean up, it says
    run: fileRunner(ctx, runner, { ...o, retries: 0 }, (line) => {
      if (/^\s+(?:CLEANUP|TEARDOWN) FAILED /.test(line)) log(line);
    }),

    watch({ endpoint, kind, rule, clean, had }: FaultItem, s: Session | undefined) {
      let result: RunResult | undefined;
      let screen: Screen | undefined;
      let missed: string | undefined;
      const around: Around = async (go: ReplayOptions, run) => {
        const from = s && (await requestsFrom(s).catch(() => undefined));
        result = await run({
          ...go,
          startFresh: true,
          failedOn: (_f, left) => {
            screen = left;
          },
        });
        if (s && result.passed) missed = await unmet(s, from?.(), rule);
        return result;
      };
      const judge = (ran: FileRun, label: string): FileRun => {
        const came: Judged = result
          ? judged(clean, result, endpoint.step, screen, had)
          : { outcome: 'not run' };
        const j: Judged =
          came.outcome === 'held' && missed ? { outcome: 'not run', shows: missed } : came;
        const fault: FaultCase = {
          endpoint: endpoint.key,
          kind,
          rule,
          outcome: j.outcome,
          ...(j.step !== undefined && { step: j.step }),
          ...(j.shows && { shows: j.shows }),
        };
        const broken = BROKEN.has(j.outcome);
        log(
          `  ${broken ? 'BROKEN' : j.outcome === 'not run' ? 'NOT RUN' : 'ok'} ${label}: ${saidOf(j)}`,
        );
        if (pace) {
          const { goes, began, past } = pace;
          const left = goes - ++pace.done;
          const ms = Date.now() - began;
          if (pace.done === 1 && left > 0)
            log(
              `  about ${took(ms * left)} more for the ${left} ${left === 1 ? 'go' : 'goes'} left, at the first go's pace`,
            );
          if (left === 0)
            log(
              `swept ${goes} goes in ${took(ms)}${past.length ? `; past the budget, and not swept: ${named(past)}` : ''}`,
            );
        }
        // a go that could not run keeps its own failure: the sweep could not judge it
        if (!result) return { ...ran, fault };
        const out = [`${kind} on ${endpoint.key}: ${saidOf(j)}`, `rule: ${rule}`, ran.out]
          .filter(Boolean)
          .join('\n');
        const last = ran.attempts.at(-1);
        const was = last?.failure;
        const outcome = broken ? ('failed' as const) : ('passed' as const);
        const failure = broken && {
          ...was,
          message: `${saidOf(j)}, with ${kind} on ${endpoint.key}`,
          detail: was ? `${was.message}\n${was.detail}` : 'the flow passed',
        };
        const { failure: _, ...kept } = last ?? { n: 1, ms: ran.ms, evidence: {} };
        return {
          ...ran,
          outcome,
          attempts: [{ ...kept, outcome, ...(failure && { failure }) }],
          out,
          fault,
        };
      };
      return { around, judge };
    },
  };
}
