import { dirname } from 'node:path';
import { must } from '@appdyno/core';
import { flagged, JOURNEY_ITERATIONS } from '@appdyno/ops';
import { MIN_BASELINE_RUNS } from '@appdyno/perf';
import {
  called,
  calledAt,
  checksAtEnd,
  failedLine,
  looksSecret,
  newer,
  noted,
  scenarioOf,
  sinceChange,
  twice,
  type Capability,
  type Path,
  type PathCall,
  type PathContext,
  type PathId,
  type PathState,
} from './path-checks.js';

const app = (c: PathContext) => (c.app ? { app: c.app } : {});
/** When each page the flight recorder kept in the goal's folder was saved. */
const flights = (s: PathState) =>
  Object.entries(s.files).flatMap(([f, at]) => (f.includes('-flight-') ? [at] : []));
const repro = (c: PathContext) => `${c.dir}/repro.flow`;

/**
 * A measure of the slowdown's scenario, kept for the gate; for a baseline, as many as it takes: a launch measures them
 * by itself with baseline, a scroll and a flow are measured that many times and then added.
 */
function measuring(c: PathContext, baseline: boolean): PathCall[] {
  const scenario = scenarioOf(c);
  if (scenario === 'launch')
    return [
      {
        tool: 'measure_performance',
        args: { metric: scenario, scenario, ...app(c), ...(baseline && { baseline }) },
      },
    ];
  const run: PathCall =
    scenario === 'scroll'
      ? { tool: 'measure_performance', args: { metric: scenario, scenario, ...app(c) } }
      : {
          tool: 'run_flow',
          args: { action: 'run', file: c.measure, iterations: JOURNEY_ITERATIONS, scenario },
        };
  if (!baseline) return [run];
  const add: PathCall = {
    tool: 'compare_performance',
    args: { action: 'baseline', scenario, last: MIN_BASELINE_RUNS, ...app(c) },
  };
  return [...Array<PathCall>(MIN_BASELINE_RUNS).fill(run), add];
}

const measured = (c: PathContext): Capability => {
  const scenario = scenarioOf(c);
  return scenario === 'launch' || scenario === 'scroll' ? scenario : 'journey';
};

const reproduceBug: Path = {
  id: 'reproduce_bug',
  title: 'Reproduce a bug',
  summary:
    'The calls in order to reproduce a bug: a fresh start, the last seconds kept, what is done recorded and replayed, one folder of evidence.',
  out: 'appdyno-repro',
  tools: ['ask_person', 'launch_app', 'record_session', 'capture_network', 'run_flow'],
  steps: [
    {
      id: 'start',
      title: 'Start from a known place',
      why: 'A bug that shows from a fresh start is one anyone can follow.',
      doneWhen: 'the app was started after the path began',
      calls: (c) => [{ tool: 'launch_app', args: { ...app(c), restart: true } }],
      pane: 'apps',
      act: 'Start It Again',
      needs: 'drive',
      done: (s) =>
        (s.open.found !== undefined &&
          s.device?.pid !== undefined &&
          s.device.pid !== s.open.found.pid) ||
        called(s, 'launch_app', { restart: true }) ||
        noted(s, 'start'),
    },
    {
      id: 'keep',
      title: 'Keep the last seconds',
      why: 'The flight recorder keeps the screen, frames and log from before the moment, and a network capture keeps the requests.',
      doneWhen: 'a flight recorder runs on this device',
      calls: (c) => [
        { tool: 'record_session', args: { kind: 'flight', action: 'start', dir: c.dir } },
        { tool: 'capture_network', args: { action: 'paths' } },
      ],
      act: 'Turn On the Flight Recorder',
      needs: 'flight',
      done: (s) => s.flying || noted(s, 'keep'),
    },
    {
      id: 'record',
      title: 'Record what you do',
      why: 'The steps become a flow that replays.',
      doneWhen: 'a recording is open',
      calls: () => [{ tool: 'run_flow', args: { action: 'record' } }],
      pane: 'flow',
      act: 'Record',
      needs: 'record',
      done: (s) => s.recording !== undefined || s.flow?.parsed !== undefined,
    },
    {
      id: 'do',
      title: 'Do it',
      why: 'By hand on the live window, or by the agent: the recording takes either.',
      doneWhen: 'the recording holds a step',
      person: true,
      done: (s) => (s.recording?.steps ?? s.flow?.parsed?.steps.length ?? 0) > 0,
    },
    {
      id: 'happened',
      title: 'It happened',
      why: 'A crash or a stall saves itself; anything else is saved when you say so.',
      doneWhen: 'a flight page was saved after the recording began',
      calls: () => [{ tool: 'record_session', args: { kind: 'flight', action: 'write' } }],
      act: 'It Happened',
      needs: 'flight',
      done: (s) =>
        newer(flights(s), calledAt(s, 'run_flow', { action: 'record' }) ?? s.open.steps.record?.at),
    },
    {
      id: 'save',
      title: 'Save the steps',
      why: 'The flow is what someone else runs to see it.',
      doneWhen: 'repro.flow is in the folder and reads as a flow',
      calls: (c) => [{ tool: 'run_flow', args: { action: 'stop', file: repro(c) } }],
      pane: 'flow',
      act: 'Save the Steps',
      needs: 'record',
      done: (s) => s.flow?.parsed !== undefined,
    },
    {
      id: 'replay',
      title: 'Does it happen again?',
      why: 'A replay that passes is a finding too: the folder says it did not reproduce.',
      doneWhen: 'a replay of repro.flow ran after it was saved',
      calls: (c) => [
        { tool: 'launch_app', args: { ...app(c), restart: true } },
        {
          tool: 'run_flow',
          args: { action: 'test', file: repro(c), to: `${c.dir}/replay`, retries: 0 },
        },
      ],
      act: 'Run It Again',
      needs: 'test',
      done: (s) => sinceChange(s).length > 0,
      said: (s) => {
        const r = sinceChange(s).at(-1);
        if (!r) return undefined;
        if (!r.passed) return `reproduced on replay: it failed${failedLine(r)}`;
        // an app that dies after the step that killed it leaves the run passed: the flight recorder's page says
        return newer(flights(s), r.began)
          ? 'the replay passed, and the flight recorder kept a page while it ran'
          : 'did not reproduce on replay';
      },
    },
    {
      id: 'bundle',
      title: 'Review and share',
      why: 'One page of the folder: what happened, the replay, the device and build, the steps, the moment, the log and the crash. Show what it holds before it goes to anyone.',
      doneWhen: 'the folder has its index.html',
      calls: (c) => [
        { tool: 'record_session', args: { kind: 'report', action: 'write', dir: c.dir } },
      ],
      act: 'Review and Share',
      done: (s) => 'index.html' in s.files,
    },
  ],
};

const checkSlowdown: Path = {
  id: 'check_slowdown',
  title: 'Did this change slow it down?',
  summary:
    "The calls in order to tell whether a new build is slower: the build before measured, the new one installed and measured, the gate's verdict and why.",
  out: 'appdyno-perf',
  tools: ['ask_person', 'measure_performance', 'run_flow', 'compare_performance'],
  steps: [
    {
      id: 'what',
      title: 'What to measure',
      why: 'A launch, a list scrolled, or a flow: the same before and after.',
      doneWhen: 'a measure is chosen',
      person: true,
      done: (s) => s.open.measure !== undefined,
    },
    {
      id: 'before',
      title: 'The build before',
      why: 'A kept baseline of an older build saves measuring it again.',
      doneWhen: 'the installed build was read, or a baseline is kept',
      pane: 'perf',
      done: (s) => s.open.found?.build !== undefined || s.perf?.baseline === true,
    },
    {
      id: 'measure-before',
      title: 'Measure the build before',
      why: 'Three runs make the baseline the next build is compared with.',
      doneWhen: 'a baseline is kept for this scenario',
      calls: (c) => measuring(c, true),
      pane: 'perf',
      needs: measured,
      done: (s) => s.perf?.baseline === true,
    },
    {
      id: 'install',
      title: 'Install the build after',
      why: "By hand, or by your agent with the build's file: the goal sees the new build by itself.",
      doneWhen: 'the installed build differs from the one the path found',
      calls: (c) => [
        {
          tool: 'ask_person',
          args: { reason: `Install the new build of ${c.app ?? 'the app'}, then say done` },
        },
      ],
      person: true,
      needs: 'install',
      done: (s) =>
        noted(s, 'install') ||
        (s.open.found?.build !== undefined &&
          s.device?.build !== undefined &&
          s.device.build !== s.open.found.build),
    },
    {
      id: 'measure-after',
      title: 'Measure the build after',
      why: 'The same scenario on the same device.',
      doneWhen: 'a run is kept after the new build was seen',
      calls: (c) => measuring(c, false),
      pane: 'perf',
      needs: measured,
      done: (s) => newer(s.perf?.runs, s.open.steps.install?.at),
    },
    {
      id: 'verdict',
      title: 'The verdict',
      why: 'Slower, fine, or could not decide, and why.',
      doneWhen: 'the gate answered after the new run',
      // the goal's app alone: another app's runs of the scenario, with no baseline of theirs, would leave it undecided
      calls: (c) => [
        {
          tool: 'compare_performance',
          args: { action: 'compare', scenario: scenarioOf(c), ...app(c) },
        },
      ],
      act: 'Compare',
      needs: 'gate',
      done: (s) => {
        const after = s.open.steps.install?.at;
        return (
          after !== undefined &&
          (noted(s, 'verdict', after) ||
            called(s, 'compare_performance', { action: 'compare' }, after))
        );
      },
      said: (s) => s.open.steps.verdict?.result,
    },
    {
      id: 'why',
      title: 'Find why',
      why: 'Only when it is slower: what the time went to.',
      doneWhen: 'a why answer is kept after the new build was seen',
      calls: (c) => [
        {
          tool: 'compare_performance',
          args: { action: 'why', scenario: scenarioOf(c), ...app(c) },
        },
      ],
      act: 'Find Why',
      optional: true,
      needs: 'gate',
      done: (s) => newer(s.perf?.why, s.open.steps.install?.at),
    },
  ],
};

const flowOf = (c: PathContext) => c.flow ?? 'flows/<name>.flow';

const makeRegressionTest: Path = {
  id: 'make_regression_test',
  title: 'Turn this flow into a regression test',
  summary:
    'The calls in order to make a recorded flow a regression test: in the project, no secrets, no fragile steps, a check at the end, two passes, the command for CI.',
  out: 'appdyno-test',
  tools: ['ask_person', 'run_flow', 'check_element'],
  steps: [
    {
      id: 'place',
      title: 'Put it in the project',
      why: 'A test lives beside the code it tests.',
      doneWhen: "the flow is in a git repository's folder and reads as a flow",
      calls: (c, s) =>
        s?.flow ? [] : [{ tool: 'run_flow', args: { action: 'save', file: flowOf(c) } }],
      pane: 'flow',
      needs: 'record',
      done: (s) => s.flow?.parsed !== undefined && s.flow.inRepository,
    },
    {
      id: 'secrets',
      title: 'No secrets in the file',
      why: 'Typed into a password field, a literal is a secret in the repository.',
      doneWhen: 'no step types a literal that looks like a secret',
      person: true,
      done: (s) => s.flow?.parsed !== undefined && looksSecret(s.flow.parsed).length === 0,
      said: (s) => s.flow?.parsed && looksSecret(s.flow.parsed).join(', '),
    },
    {
      id: 'fragile',
      title: 'No fragile steps',
      why: 'A step picked by index, coordinates or a running app breaks on the next layout.',
      doneWhen: 'no step is flagged, or each one kept was kept after the last change',
      pane: 'flow',
      act: 'Keep Them',
      done: (s) =>
        s.flow?.parsed !== undefined &&
        (flagged(s.flow.parsed).length === 0 || noted(s, 'fragile', s.flow.at)),
      said: (s) => s.flow?.parsed && flagged(s.flow.parsed).join('; '),
    },
    {
      id: 'check',
      title: 'It checks something',
      why: 'A flow with no check passes whatever the app shows: find what proves it worked, and write it as an assert line at the end.',
      toAgent:
        'A flow with no check passes whatever the app shows: find what proves it worked with check_element, and write it as an assert line at the end.',
      doneWhen: 'an assert or a visual step comes after the last action',
      pane: 'flow',
      needs: 'drive',
      done: (s) => s.flow?.parsed !== undefined && checksAtEnd(s.flow.parsed),
    },
    {
      id: 'clean',
      title: 'Start and end clean',
      why: 'A flow that starts signed in needs a setup file, or a fresh line.',
      doneWhen: 'the flow has a fresh or setup line, or this was looked at',
      optional: true,
      pane: 'flow',
      act: 'Leave It So',
      done: (s) =>
        s.flow?.parsed?.fresh !== undefined ||
        s.flow?.parsed?.setupFile !== undefined ||
        noted(s, 'clean'),
    },
    {
      id: 'twice',
      title: 'It passes twice',
      why: 'Nothing is a test until it passed twice from a cold start.',
      doneWhen: 'the last two runs since the flow changed both passed',
      calls: (c) =>
        [1, 2].map((n) => ({
          tool: 'run_flow' as const,
          args: { action: 'test', file: flowOf(c), to: `${c.dir}/run-${n}`, retries: 0 },
        })),
      act: 'Run Twice',
      needs: 'test',
      done: (s) => twice(s) === 'stable',
      said: (s) => {
        const was = twice(s);
        const failed = sinceChange(s).findLast((r) => !r.passed);
        return was && failed ? `${was}${failedLine(failed)}` : was;
      },
    },
    {
      id: 'ci',
      title: 'Hand it to CI',
      why: 'The same command a pipeline runs.',
      doneWhen: 'the command was taken',
      command: (c) => [
        'appdyno',
        'test',
        c.flow ? dirname(c.flow) : 'flows',
        '--retries',
        '1',
        '--fail-on-flaky',
      ],
      act: 'Copy',
      person: true,
      done: (s) => noted(s, 'ci'),
    },
  ],
};

/** The three paths, in the order the hub shows them. */
export const paths: readonly Path[] = [reproduceBug, checkSlowdown, makeRegressionTest];

export const pathOf = (id: PathId) =>
  must(
    paths.find((p) => p.id === id),
    id,
  );
