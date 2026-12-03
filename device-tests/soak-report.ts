import {
  drift,
  median,
  pastBudget,
  quantile,
  round1,
  stats,
  type Drift,
  type Stats,
} from './workspace.js';

/**
 * One call of the soak. `injected`: a fault the soak itself caused (a crash, an agent ended under the session), where
 * `ok` is whether appdyno reported it as it should; such calls are kept out of the success rate and the latencies.
 */
export type CallRecord = {
  cycle: number;
  scenario: string;
  tool: string;
  injected: boolean;
  ok: boolean;
  code?: string;
  ms: number;
  /** From the soak's start. */
  atMs: number;
  note?: string;
};

export type CycleRecord = {
  n: number;
  ms: number;
  order: string[];
  failed: number;
  /** Of the process that drives the device: this one through the library, the server's through MCP. */
  rssMb: number;
  heapMb?: number;
  /** The device's agent at the cycle's end, where one ran: an Android agent's PSS, a simulator runner's resident size. */
  agentMb?: number;
  agentPid?: number;
  /** What the driving process started and had not ended, and those processes' resident size together. */
  children?: number;
  childrenMb?: number;
};

export type Recoveries = {
  /** Agents (an iOS runner, the Android agent) started, the first included. */
  agentStarts: number;
  /** "another took its place": an agent this session had was found gone and replaced. */
  tookItsPlace: number;
  agentEndsInjected: number;
  /** Agent ends after which a new agent took the old one's place within the scenario. */
  agentEndsRecovered: number;
  crashesInjected: number;
  /** `launch_app` after the crash that has the app in front: started afresh, or brought there where Android started it. */
  crashRelaunches: number;
  /** The app found gone after a scenario that failed, and launched again. */
  unplannedRelaunches: number;
  /** A refusal that said the agent was stuck and restarted. */
  stuckRestarts: number;
};

export const noRecoveries = (): Recoveries => ({
  agentStarts: 0,
  tookItsPlace: 0,
  agentEndsInjected: 0,
  agentEndsRecovered: 0,
  crashesInjected: 0,
  crashRelaunches: 0,
  unplannedRelaunches: 0,
  stuckRestarts: 0,
});

export type Memory = { rssMb: number; heapMb: number };

export const memoryNow = (): Memory => {
  const m = process.memoryUsage();
  return { rssMb: Math.round(m.rss / 2 ** 20), heapMb: Math.round(m.heapUsed / 2 ** 20) };
};

export type SoakRun = {
  device: string;
  platform: 'ios' | 'android';
  seed: number;
  minutes: number;
  threshold: number;
  startedAt: string;
  endedAt: string;
  memory: { start: Memory; end: Memory; maxRssMb: number };
  calls: CallRecord[];
  cycles: CycleRecord[];
  recoveries: Recoveries;
  /** What drove the device, where not the library in this process: its memory is the cycles'. */
  through?: 'mcp';
  /** What the session left on this Mac or the device once closed, a line each: processes, ports, forwards, agents. */
  leftBehind?: string[];
};

export type ToolSummary = Stats & { calls: number; ratePct: number };

/** One measure of the run held to a bound; `passed` is not there where the run was too short to say. */
export type Budget = {
  what: string;
  unit: 'MB' | 'ms' | '';
  early?: number;
  late?: number;
  pct?: number;
  limit: string;
  passed?: boolean;
};

/** The first cycles are left out of every budget: caches fill, a runner is built into, the heap finds its size. */
export const WARM_CYCLES = 3;

/**
 * How far the last third of a run may be over its first, past both a share and a floor: set over what runs of 1.4.2
 * and 1.5.0 moved by themselves on a simulator and an emulator on 2026-12-02 (docs/reference/ci.md), and under what
 * the leak found that day moved, a runner 14 MB a round up.
 */
export const BUDGETS = {
  // a Node process's resident size steps with nothing kept: an MCP server's went 150 to 196 MB once in 20 minutes on
  // both versions while its heap snapshots stayed at 40 MB
  rss: { pct: 25, by: 80 },
  // the heap in use is read between collections: it moved 9 MB at most
  heap: { pct: 50, by: 25 },
  // an agent moved under 1 MB
  agent: { pct: 20, by: 15 },
  // a process more at the end than at the start is one started each cycle and not ended
  children: { pct: 0, by: 0.9 },
  // a call in its place moved 11 % at most, but for a read of whichever screen the shuffle left, 43 to 74 ms
  p50: { pct: 25, by: 50 },
  // a call's slowest times wait on the device's own animations and on this Mac's load: 25 % at most
  p95: { pct: 50, by: 100 },
};

/** A call with fewer samples than this after the warm-up is not judged: a third's p95 would be its one slowest. */
const TOOL_MIN_CALLS = 30;

/**
 * The p95 is judged over every call together, with at least this many a third: a place holds one call a cycle, 14 a
 * third of a 30 minute run, whose p95 is the slowest of them, so a read slow one time in six moved one from 229 to
 * 474 ms on 2026-12-03 as it came once in the first third and three times in the last; over its tool's places, five
 * of them in one third of 84 reads still made that third's p95.
 */
const P95_MIN_THIRD = 20;

const budget = (
  what: string,
  unit: Budget['unit'],
  d: Drift | undefined,
  limit: { pct: number; by: number },
): Budget => ({
  what,
  unit,
  limit: `+${limit.pct} % and +${limit.by}${unit && ` ${unit}`}`,
  ...(d && {
    early: round1(d.early),
    late: round1(d.late),
    pct: round1(d.pct),
    passed: !pastBudget(d, limit),
  }),
});

const present = (xs: (number | undefined)[]) => xs.filter((x): x is number => x !== undefined);

/**
 * Each call named by its place in its scenario, as `list: tap_screen #2`: a tool's taps of one round are as many
 * measures. Held as one, two taps of 450 and 735 ms had a median that went from 574 to 654 ms with neither any slower,
 * and a tap slow one time in twelve moved their p95 from 1138 to 2047 ms.
 */
const placed = (calls: CallRecord[]) => {
  const seen = new Map<string, number>();
  return calls.map((c) => {
    const key = `${c.cycle} ${c.scenario}: ${c.tool}`;
    const nth = (seen.get(key) ?? 0) + 1;
    seen.set(key, nth);
    return { ...c, place: `${c.scenario}: ${c.tool}${nth > 1 ? ` #${nth}` : ''}` };
  });
};

/**
 * The scenario before each call's own in its cycle, or the cycle before's last: what that one left, a keyboard up or a
 * turned screen, sets how long a call takes, as `list: tap_screen` took 770 to 860 ms after one scenario and 1570 to
 * 1720 ms after another on 2026-12-03, each the same from the run's start to its end.
 */
const after = (run: SoakRun) => {
  const orders = new Map(run.cycles.map((c) => [c.n, c.order]));
  return (c: CallRecord) => {
    const order = orders.get(c.cycle) ?? [];
    const at = order.indexOf(c.scenario);
    return (at > 0 ? order[at - 1] : orders.get(c.cycle - 1)?.at(-1)) ?? 'start';
  };
};

/**
 * Each call's time as a share of the median of its place's calls after the same scenario: the shuffle deals each third
 * its own mix of what came before, and a place's median went from 1214 to 1618 ms with neither of its times slower.
 * A run that grows grows in every share, as a share's median is the whole run's.
 */
const shares = (calls: (CallRecord & { place: string; before: string })[]) => {
  const medians = new Map(
    [...groupBy(calls, (c) => `${c.place} after ${c.before}`)].map(([k, cs]) => [
      k,
      median(cs.map((c) => c.ms)),
    ]),
  );
  return calls.map((c) => {
    const of = medians.get(`${c.place} after ${c.before}`) ?? 0;
    return of > 0 ? c.ms / of : 1;
  });
};

/** A drift of shares in a call's ms: each third's share times the median of its calls. */
const inMs = (d: Drift | undefined, ms: number): Drift | undefined =>
  d && { early: d.early * ms, late: d.late * ms, by: d.by * ms, pct: d.pct };

/**
 * The run's memory, each call's median in its place, and the p95 of every call together, the last third against the
 * first after the warm-up, each time held against those of its place after the same scenario.
 */
export function budgets(run: SoakRun): Budget[] {
  const cycles = run.cycles.filter((c) => c.n > WARM_CYCLES);
  const host = run.through === 'mcp' ? 'the MCP server' : 'the host process';
  const series: [string, Budget['unit'], (number | undefined)[], { pct: number; by: number }][] = [
    [`${host}, resident`, 'MB', cycles.map((c) => c.rssMb), BUDGETS.rss],
    [`${host}, heap in use`, 'MB', cycles.map((c) => c.heapMb), BUDGETS.heap],
    ["the device's agent", 'MB', cycles.map((c) => c.agentMb), BUDGETS.agent],
    [`processes ${host} started`, '', cycles.map((c) => c.children), BUDGETS.children],
  ];
  const out = series
    .filter(([, , xs]) => present(xs).length > 0)
    .map(([what, unit, xs, limit]) => budget(what, unit, drift(present(xs)), limit));
  const before = after(run);
  const plain = placed(run.calls)
    .filter((c) => c.cycle > WARM_CYCLES && !c.injected && c.ok)
    .map((c) => ({ ...c, before: before(c) }));
  for (const [place, calls] of [...groupBy(plain, (c) => c.place)].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const ms = median(calls.map((c) => c.ms));
    const d = calls.length >= TOOL_MIN_CALLS ? inMs(drift(shares(calls)), ms) : undefined;
    out.push(budget(`${place}, p50`, 'ms', d, BUDGETS.p50));
  }
  // the slowest of every call together, each as a share of its place's after the same scenario: a third of one place
  // holds 14 calls of a 30 minute run, and of one tool too few where one place of it is slow one time in six
  const d =
    plain.length >= 3 * P95_MIN_THIRD
      ? inMs(
          drift(shares(plain), (xs) => quantile(xs, 0.95)),
          median(plain.map((c) => c.ms)),
        )
      : undefined;
  out.push(budget('every call, p95', 'ms', d, BUDGETS.p95));
  if (run.leftBehind)
    out.push({
      what: `left behind${run.leftBehind.length ? `: ${run.leftBehind.join('; ')}` : ''}`,
      unit: '',
      limit: 'nothing',
      passed: run.leftBehind.length === 0,
    });
  return out;
}

export type SoakSummary = {
  /** Of the measured calls that were not faults put in. */
  ratePct: number;
  calls: number;
  failedCalls: number;
  passed: boolean;
  tools: Record<string, ToolSummary>;
  injected: Record<string, { calls: number; asExpected: number }>;
  /** Faults put in that appdyno did not report as it should: each fails the run too. */
  mismatches: CallRecord[];
  slow: (CallRecord & { medianMs: number })[];
  failures: CallRecord[];
  warmup: CallRecord[];
  cycles: Stats;
  budgets: Budget[];
};

const pct = (part: number, whole: number) =>
  whole ? Math.round((part / whole) * 10_000) / 100 : 100;

const groupBy = <T>(xs: T[], key: (x: T) => string) => {
  const out = new Map<string, T[]>();
  for (const x of xs) out.set(key(x), [...(out.get(key(x)) ?? []), x]);
  return out;
};

/** Cycle 0 is the warm-up: an agent's first start and a build's first launch are no session's latency. */
export function summarize(run: SoakRun): SoakSummary {
  const measured = run.calls.filter((c) => c.cycle > 0);
  const plain = measured.filter((c) => !c.injected);
  const failures = plain.filter((c) => !c.ok);
  const tools: Record<string, ToolSummary> = {};
  const slow: SoakSummary['slow'] = [];
  for (const [tool, calls] of [...groupBy(plain, (c) => c.tool)].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const failed = calls.filter((c) => !c.ok).length;
    const s = stats(
      calls.map((c) => c.ms),
      failed,
    );
    tools[tool] = { ...s, calls: calls.length, ratePct: pct(calls.length - failed, calls.length) };
    for (const c of calls) if (c.ms > 3 * s.p50) slow.push({ ...c, medianMs: s.p50 });
  }
  const injected: SoakSummary['injected'] = {};
  for (const [key, calls] of groupBy(
    measured.filter((c) => c.injected),
    (c) => `${c.scenario}: ${c.tool}`,
  ))
    injected[key] = { calls: calls.length, asExpected: calls.filter((c) => c.ok).length };
  const mismatches = measured.filter((c) => c.injected && !c.ok);
  const ratePct = pct(plain.length - failures.length, plain.length);
  const held = budgets(run);
  return {
    ratePct,
    calls: plain.length,
    failedCalls: failures.length,
    passed:
      ratePct >= run.threshold &&
      mismatches.length === 0 &&
      plain.length > 0 &&
      held.every((b) => b.passed !== false),
    tools,
    injected,
    mismatches,
    slow: slow.sort((a, b) => b.ms / Math.max(1, b.medianMs) - a.ms / Math.max(1, a.medianMs)),
    failures,
    warmup: run.calls.filter((c) => c.cycle === 0),
    cycles: stats(
      run.cycles.map((c) => c.ms),
      0,
    ),
    budgets: held,
  };
}

const cell = (s: string | undefined) => (s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ');
const table = (head: string[], rows: (string | number)[][]) =>
  [
    `| ${head.join(' | ')} |`,
    `|${head.map(() => '---').join('|')}|`,
    ...rows.map((r) => `| ${r.map((x) => cell(String(x))).join(' | ')} |`),
  ].join('\n');
const listed = (calls: CallRecord[], limit = 30) =>
  table(
    ['cycle', 'scenario', 'tool', 'code', 'ms', 'what'],
    calls
      .slice(0, limit)
      .map((c) => [c.cycle, c.scenario, c.tool, c.code ?? '', c.ms, c.note ?? '']),
  ) + (calls.length > limit ? `\n\n…and ${calls.length - limit} more, in soak.json` : '');

/** The device agent's memory at the first and the last cycle's end, and how many agents the cycles saw. */
function agentLine(run: SoakRun) {
  const seen = run.cycles.filter((c) => c.agentMb !== undefined);
  const pids = new Set(seen.map((c) => c.agentPid)).size;
  return seen.length
    ? `The device's agent: ${seen[0]?.agentMb ?? ''} MB at the first cycle's end, ${seen.at(-1)?.agentMb ?? ''} MB at the last, ${pids} ${pids === 1 ? 'process' : 'processes, each started after the one before it was ended'}.`
    : "The device's agent ran at no cycle's end.";
}

/** What a reviewer reads first; the JSON beside it holds every call. */
export function markdown(run: SoakRun, s: SoakSummary): string {
  const ranMin = (Date.parse(run.endedAt) - Date.parse(run.startedAt)) / 60_000;
  const r = run.recoveries;
  const faults = Object.values(s.injected);
  const asExpected = faults.reduce((n, f) => n + f.asExpected, 0);
  const put = faults.reduce((n, f) => n + f.calls, 0);
  return [
    `# Soak on ${run.device} (${run.platform})${run.through === 'mcp' ? ', one MCP server over stdio' : ''}`,
    '',
    `${run.startedAt} to ${run.endedAt}: ${ranMin.toFixed(1)} min of ${run.minutes} asked, ${run.cycles.length} cycles${run.through === 'mcp' ? '' : `, seed ${run.seed} (\`APPDYNO_SOAK_SEED=${run.seed}\` replays the order)`}.`,
    '',
    `**${s.passed ? 'Passed' : 'Failed'}.** ${s.ratePct} % of ${s.calls} calls succeeded, against ${run.threshold} %; of the faults put in, ${asExpected} of ${put} calls were reported as they should be.`,
    '',
    '## Each tool',
    '',
    'Calls that were not faults put in, after the warm-up.',
    '',
    table(
      ['tool', 'calls', 'failed', 'success %', 'p50 ms', 'p95 ms', 'max ms'],
      Object.entries(s.tools).map(([tool, t]) => [
        tool,
        t.calls,
        t.failed,
        t.ratePct,
        t.p50,
        t.p95,
        t.max,
      ]),
    ),
    '',
    '## Budgets',
    '',
    `The last third of the run against its first, after ${WARM_CYCLES} cycles of warm-up: memory by the median of each cycle's end, a call's median by its place in its scenario and the p95 of every call together, each time against those of its place after the same scenario. A measure fails past both its share and its floor; one with too few samples is not judged.`,
    '',
    table(
      ['what', 'first third', 'last third', 'change %', 'may grow by', ''],
      s.budgets.map((b) => [
        b.what,
        b.early ?? '',
        b.late ?? '',
        b.pct ?? '',
        b.limit,
        b.passed === undefined ? 'not judged' : b.passed ? 'ok' : 'FAILED',
      ]),
    ),
    '',
    '## Faults put in',
    '',
    table(
      ['scenario: call', 'calls', 'reported as it should'],
      Object.entries(s.injected).map(([k, v]) => [k, v.calls, v.asExpected]),
    ),
    '',
    '## Recoveries',
    '',
    table(
      ['what', 'count'],
      [
        ['agents started (the first included)', r.agentStarts],
        ['"another took its place"', r.tookItsPlace],
        [
          'agent ends put in / a new agent took its place',
          `${r.agentEndsInjected} / ${r.agentEndsRecovered}`,
        ],
        ['crashes put in / launched again', `${r.crashesInjected} / ${r.crashRelaunches}`],
        ['app gone after a failed scenario, launched again', r.unplannedRelaunches],
        ['stuck agent restarted', r.stuckRestarts],
      ],
    ),
    '',
    `## Slower than 3x the tool's median (${s.slow.length})`,
    '',
    s.slow.length
      ? table(
          ['cycle', 'scenario', 'tool', 'ms', 'median ms', 'what'],
          s.slow
            .slice(0, 30)
            .map((c) => [c.cycle, c.scenario, c.tool, c.ms, c.medianMs, c.note ?? '']),
        )
      : 'None.',
    '',
    `## Failures (${s.failures.length}) and faults not reported as they should be (${s.mismatches.length})`,
    '',
    s.failures.length + s.mismatches.length ? listed([...s.failures, ...s.mismatches]) : 'None.',
    '',
    '## The run',
    '',
    `Cycles: p50 ${s.cycles.p50} ms, p95 ${s.cycles.p95} ms, max ${s.cycles.max} ms. ${run.through === 'mcp' ? 'The MCP server' : 'The host process'}: ${run.memory.start.rssMb} MB resident at the start, ${run.memory.end.rssMb} MB at the end, ${run.memory.maxRssMb} MB at most${run.through === 'mcp' ? '' : `; heap ${run.memory.start.heapMb} MB to ${run.memory.end.heapMb} MB`}. ${agentLine(run)}`,
    '',
    `Warm-up (cycle 0, not counted): ${s.warmup.map((c) => `${c.tool} ${c.ok ? 'ok' : (c.code ?? 'failed')} ${c.ms} ms`).join(', ')}.`,
    '',
  ].join('\n');
}
