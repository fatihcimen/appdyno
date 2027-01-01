import {
  callSignal,
  inCall,
  must,
  openPath,
  PUSH_NOT_ALLOWED_HINT,
  PUSH_STOPPED_HINT,
  throwIfCancelled,
  type Device,
  type MirrorSession,
} from '@appdyno/core';
import {
  MIN_BASELINE_RUNS,
  NO_BASELINE,
  writeDashboard,
  type Noise,
  type Outcome,
} from '@appdyno/perf';
import {
  measureHistory,
  NOISE,
  readWith,
  roundsOf,
  VIRTUAL_CAUTION,
  type PastMeasure,
} from './history.js';
import { scenarioOf, type PathCall } from './path-checks.js';
import type { Run } from './path-run.js';
import { pathOn } from './path-state.js';
import {
  argumentsFor,
  byPerson,
  CHANGE_HINT,
  claim,
  CONNECTION_HINT,
  JOURNEY_ITERATIONS,
  loadInTheWay,
  type JourneyAnswer,
  measuredAgain,
  NO_ANSWER_HINT,
  NO_APP_HINT,
  opsFor,
  ownReach,
  perfLaunchOp,
  perfScrollOp,
  PROBE_HINT,
  release,
  ServerContext,
  ToolError,
  type ToolResult,
  WAITS_FOR_LOAD,
  WINDOW,
} from '@appdyno/ops';

/** What a window's pane says of a measure. */
export type MeasureWords = {
  title: string;
  value: string;
  detail: string;
  why: string;
  /** The tool itself found something in it: that a measure ran says nothing of how it came out. */
  flagged: boolean;
  /** What the gate made of a journey kept, and whether one more go could decide what it could not. */
  verdict?: Outcome;
  again?: boolean;
};

/** Where a journey measured once was kept, for Measure Again. */
export type JourneyKept = { file: string; app: string | undefined; scenario: string };

/** The real measures of a window: the ones an agent calls, kept with the same runs. */
export type WindowMeasures = {
  launch: (app: string, say: (line: string) => void) => Promise<MeasureWords>;
  scroll: (app: string, say: (line: string) => void) => Promise<MeasureWords>;
  /** A flow's journey, kept as any is: what a window says of it, and all of it for one to compare. */
  journey: (
    file: string,
    app: string | undefined,
    say: (line: string) => void,
  ) => Promise<{ said: MeasureWords; ran: JourneyAnswer }>;
  /** That journey once more, where more samples would decide what the gate could not, judged on both goes pooled. */
  again: (
    kept: JourneyKept,
    say: (line: string) => void,
  ) => Promise<MeasureWords | { title: string; detail: string }>;
  /**
   * The measures of a goal's step, made one after the other as an agent makes them, in one hold of the device: which run
   * it is at, where it takes several. `busy`: the Mac was too busy for them to be what the next build is held to.
   */
  goal: (
    calls: PathCall[],
    app: string | undefined,
    at: (run: Run) => void,
    say: (line: string) => void,
  ) => Promise<{ busy?: boolean }>;
  dashboard: () => Promise<void>;
  /** What was measured here before, for an app. */
  history: (app: string) => Promise<PastMeasure[]>;
};

/** What to do when a measure finds no app of the person's in front: an app, or nothing, as when the screen is off. */
export const MEASURE_YOURS =
  'A measure restarts the app it measures, so it measures only an app of yours: open one, then measure it.';
export const WAKE_AND_OPEN =
  'Wake the device if its screen is off, open one of your apps, then measure it.';

/** What a pane is told of a measure its Stop ended: it measured nothing, and nothing failed. */
export const MEASURE_STOPPED = { title: 'Measure stopped', detail: '', stopped: true };

/**
 * What a refusal of a measure, a link, a push or a condition says to do, in a person's words: a tool's hint is said to
 * whoever calls it, and here that is a person at a button. A hint not here is not shown, and the refusal's own words
 * stand alone.
 */
export const PERSON_HINTS = new Map([
  [
    PROBE_HINT,
    'Go back to the screen to measure, then measure once more: in-app frame capture stays in the app until it quits',
  ],
  [NO_ANSWER_HINT, 'The device did not answer. Try again.'],
  [CONNECTION_HINT, 'The device is not connected, or stopped answering. Try once more.'],
  [CHANGE_HINT, 'Nothing was done. Change it and try again.'],
  [NO_APP_HINT, "Give the app's id, as the Apps pane lists it."],
  [
    PUSH_NOT_ALLOWED_HINT,
    'Open the app and allow its notifications when it asks, then send again. Nothing can allow them on a simulator for it, and an app in front gets a push in its code all the same.',
  ],
  [
    PUSH_STOPPED_HINT,
    'Launch the app once, then send again: an app that was force-stopped takes no push.',
  ],
  [
    byPerson('by --allow-apps'),
    'The hub was started with a list of allowed apps that leaves this one out.',
  ],
  [
    byPerson('by --allow-urls'),
    'The hub was started with a list of allowed links that leaves this one out.',
  ],
]);

/** Whether a number is one to judge by: a line for the pane, and all of it for a look closer. */
const judged = (app: string, runs: string, data: { virtualDevice: boolean; noise: string[] }) => {
  // a mark is said where all of it is, and is no alarm on a line of its own, as on the dashboard
  const marks = data.noise.map((n) => NOISE[n] ?? n);
  const relative = data.virtualDevice ? [VIRTUAL_CAUTION] : [];
  return {
    detail: readWith(runs, data.noise as Noise[]),
    why: [app, runs, ...relative, ...marks].join(', '),
  };
};

/** What the gate could not decide, by the status its first reason begins with, in a person's words. */
export const UNDECIDED: Record<string, string> = {
  noisy: 'Could not judge: measured under load',
  mirrored: 'Could not judge: measured with a mirror running',
  overlap: 'Could not judge: its runs overlap too much to call it',
  'few-samples': 'Could not judge: too few samples',
  'steps-changed': "Could not judge: the flow's steps changed since its baseline",
  refused: 'Could not judge: its baseline does not apply',
  'no-baseline': 'Could not judge: no baseline yet',
};

/** A reason's status, and of `noisy` what stood behind it, as the gate words them (`compareMetric`). */
const undecidedBy = (reason: string) =>
  reason.includes(NO_BASELINE)
    ? 'no-baseline'
    : /^noisy .*: measured with mirrored: /.test(reason)
      ? 'mirrored'
      : /^noisy .*: past the floor, but the samples overlap/.test(reason)
        ? 'overlap'
        : (reason.split(' ', 1)[0] ?? '');

/** The gate's word on a journey kept: no regression, one, or what it could not decide and why. */
export const gateWords = ({
  outcome,
  reasons: [first = ''],
}: Pick<JourneyAnswer, 'outcome' | 'reasons'>) =>
  outcome === 'pass'
    ? 'No regression'
    : outcome === 'regression'
      ? 'Regression found'
      : (UNDECIDED[undecidedBy(first)] ?? 'Could not judge');

/** Why a person's Measure Again measured nothing: what the go before still holds is all there is. */
export const NOT_AGAIN = {
  cure: 'More samples would not decide what it could not',
  busy: 'The Mac stayed busy: measure again later',
};

/** What a launch says of each run a baseline takes, and what a baseline's answer says of the runs it did not take. */
const BASELINE_RUN = /^run (\d+) of the (\d+) a baseline takes/;
const RUN_AT = /^run (\d+) of (\d+)$/;
const LEFT_OUT = /(?:^|: |; )(?:not added, |stopped after \d)/m;
const NO_BASELINE_YET = /^not a baseline yet: /m;
const INCONCLUSIVE = 'inconclusive: ';

/** What a measure says it is at, for a person: an agent's line names what a baseline takes, and a step's action. */
const plainly = (line: string) =>
  line.replace(BASELINE_RUN, 'run $1 of $2').replace(/^(step \d+ of \d+): .*$/s, '$1');

export { WINDOW };

/**
 * Operations over a device already open in a window: a second driver object would be a second agent on it. `policy`:
 * the server's, unless what the window does is the person's own.
 */
export const windowContext = (ctx: ServerContext, device: Device, policy = ctx.policy) => {
  const own = new ServerContext(
    policy,
    [{ list: () => Promise.resolve([]), handles: (s) => s === device.serial, open: () => device }],
    {
      device: device.serial,
      storage: {
        measurements: ctx.measurementsDir,
        // the gate the window keeps is the open goal's, which an agent's server took up in its own folder
        get perf() {
          return pathOn(device.serial)?.perf ?? ctx.perfDir;
        },
      },
      tool: WINDOW,
    },
  );
  // a device the allow list let in by another of its names, as an AVD's, is let in here as the window was
  if (ctx.allowed(device.serial)) own.allowAs(device.serial);
  return own;
};

/**
 * A person's measure holds the device as an agent's session does, for as long as it runs. The window's own `stream`, where
 * it has one, pauses meanwhile: running, it is a mirror, and the gate can call nothing measured beside one slower.
 */
export function windowMeasures(
  ctx: ServerContext,
  device: Device,
  stream?: () => Pick<MirrorSession, 'pause' | 'resume'>,
): WindowMeasures {
  const { serial } = device;
  // a journey's file is one the person picked in the window, read where it is; no measure here writes where it is told
  const own = windowContext(ctx, device, ownReach(ctx.policy));
  const launch = perfLaunchOp(own);
  const scroll = perfScrollOp(own);

  const held = async <T>(say: (line: string) => void, work: () => Promise<T>) => {
    // a window has no way to share: its measure waits for the other to end
    await claim(serial, WINDOW, '');
    try {
      await stream?.().pause();
      // the pane's Stop reaches each call the measure makes, as an agent's cancel does
      const signal = callSignal();
      const progress = (line: string) => say(plainly(line));
      return await inCall({ progress, ...(signal && { signal }) }, work);
    } finally {
      // in no call: the picture goes on after this one, whose Stop would end each connect it makes from here on
      await inCall({}, () => Promise.resolve(stream?.().resume()));
      release(serial);
    }
  };
  const data = async <T>(r: Promise<ToolResult<T>>) => (await r).data;

  /** One go of a flow as a journey, measured once: measuring again is the person's to ask for. */
  const journeyGo = async (file: string, app: string | undefined) => {
    const flow = must(opsFor(own).run_flow, 'run_flow');
    const input = flow.input.parse({
      action: 'run',
      file,
      iterations: JOURNEY_ITERATIONS,
      remeasure: 0,
    });
    // a flow that names no app takes the one in front, so that two builds can run one file
    (await own.session()).select(app);
    return (flow.output.parse((await flow.handler(input)).data) as { journey?: JourneyAnswer })
      .journey;
  };

  /** A journey in a pane's words, with the gate's: `again`, where one more go could decide what it could not. */
  const journeyWords = (ran: JourneyAnswer, more: string[] = []): MeasureWords => {
    // a step that never settled is counted at its deadline: the whole took at least that
    const capped = ran.steps.some((x) => x.unsettled);
    const said = judged(ran.scenario, `median of ${ran.iterations}`, {
      virtualDevice: device.virtual,
      noise: ran.noise,
    });
    return {
      title: 'Flow',
      value:
        ran.totalMs === undefined
          ? 'not measured'
          : capped
            ? `at least ${Math.round(ran.totalMs)} ms`
            : `${Math.round(ran.totalMs)} ms`,
      flagged: ran.totalMs === undefined || capped,
      detail: [gateWords(ran), ...more, said.detail].join(', '),
      why: [said.why, ...ran.reasons].join('\n'),
      verdict: ran.outcome,
      // measured once and undecided, with no word on measuring again: more samples would decide it (`judgedAgain`)
      again: ran.outcome === 'inconclusive' && ran.remeasured === undefined,
    };
  };

  return {
    launch: async (app, say) => {
      // the open goal's slowdown, where a launch measures it: the person's measure is its step, kept under its scenario
      const goal = pathOn(serial);
      const input = launch.input.parse({
        app,
        ...(goal?.path === 'check_slowdown' &&
          scenarioOf(goal) === 'launch' && { scenario: 'launch' }),
      });
      const out = launch.output.parse(await held(say, () => data(launch.handler(input))));
      return {
        title: 'Cold launch',
        value: out.medianMs === undefined ? 'not measured' : `${out.medianMs} ms`,
        flagged: out.excessive === true,
        ...judged(app, `median of ${out.samples.length}`, out),
      };
    },
    scroll: async (app, say) => {
      // the window keeps what it measures to judge the next one by, as a baseline is kept
      const input = scroll.input.parse({ app, repeats: 3 });
      const out = scroll.output.parse(await held(say, () => data(scroll.handler(input))));
      const jank = out.jankMedianPercent;
      const ran = out.rounds.length;
      // a list that stopped moving ends the rounds early, after progress said each one asked for
      const asked = typeof input.repeats === 'number' ? input.repeats : ran;
      return {
        title: 'Scroll',
        value:
          jank === undefined ? 'too few frames' : `${Math.round(jank)}% jank, ${out.frozen} frozen`,
        flagged: out.findings.length > 0,
        ...judged(app, roundsOf(ran, asked), out),
      };
    },
    // measured once, as a pair of builds measures in turns
    journey: async (file, app, say) => {
      const ran = await held(say, () => journeyGo(file, app));
      if (!ran) throw new Error('that flow kept no journey');
      return { ran, said: journeyWords(ran) };
    },
    again: async ({ file, app, scenario }, say) => {
      const { last, failed, gate } = await held(say, async () =>
        measuredAgain(
          own,
          await own.session(),
          scenario,
          () => journeyGo(file, app),
          (go) => go !== undefined,
        ),
      );
      if (failed !== undefined) throw new Error('that flow kept no journey');
      if (!last)
        return {
          title: 'Not measured again',
          detail: gate.remeasured?.endsWith('passed') ? NOT_AGAIN.busy : NOT_AGAIN.cure,
        };
      return journeyWords({ ...last, ...gate }, ['measured again']);
    },
    goal: async (calls, app, at, say) => {
      const runs = calls.filter((c) => c.tool !== 'compare_performance').length;
      // a launch measures a baseline's runs by itself, and says each
      let run: Run = { at: 1, of: runs === 1 ? MIN_BASELINE_RUNS : runs };
      let waited = false;
      const begins = (next: Run) => {
        waited = false;
        at((run = next));
      };
      const heard = (line: string) => {
        say(line);
        const [, n, of] = (runs === 1 && RUN_AT.exec(line)) || [];
        if (n) begins({ at: Number(n), of: Number(of) });
        else if (line.startsWith(WAITS_FOR_LOAD)) {
          waited = true;
          at({ ...run, waits: true });
        }
      };
      return held(heard, async () => {
        (await own.session()).select(app);
        for (const [i, { tool, args }] of calls.entries()) {
          if (runs > 1 && i < runs) {
            throwIfCancelled();
            begins({ at: i + 1, of: runs });
            if (await loadInTheWay(own, await own.session())) return { busy: true };
            if (waited) begins(run);
          }
          const op = must(opsFor(own)[tool], tool);
          const { data, blocks } = await op.handler(argumentsFor(op, args));
          if (args.action !== 'baseline' && args.baseline !== true) continue;
          // what was kept is no baseline yet, or fewer runs than one takes: only a loud run is left out, or not begun
          const text = blocks.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n');
          if (LEFT_OUT.test(text)) return { busy: true };
          const short = data.failed === true || NO_BASELINE_YET.test(text);
          if (short) throw new Error(must(text.split('\n').at(-1), 'its last line'));
        }
        return {};
      }).catch((e: unknown) => {
        if (e instanceof ToolError && e.message.startsWith(INCONCLUSIVE)) return { busy: true };
        throw e;
      });
    },
    history: (app) => measureHistory(ctx.measurementsDir, app, serial),
    dashboard: async () => {
      const file = await writeDashboard(ctx.measurementsDir, ctx.perfDir);
      openPath(file);
    },
  };
}
