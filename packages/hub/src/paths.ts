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
const changed = (was: string | undefined, now: string | undefined) =>
  was !== undefined && now !== undefined && now !== was;
const repro = (c: PathContext) => `${c.dir}/repro.flow`;

/**
 * A measure of the slowdown's scenario, kept for the gate; for a baseline, as many as it takes: a launch measures them
 * by itself with baseline, a scroll and a flow are measured that many times and then added. `anew`: they take the place
 * of the baseline kept already, which was another build's.
 */
function measuring(c: PathContext, baseline: boolean, anew = false): PathCall[] {
  const scenario = scenarioOf(c);
  const add: PathCall = {
    tool: 'compare_performance',
    args: {
      ...{ action: 'baseline', scenario, last: MIN_BASELINE_RUNS, ...app(c) },
      ...(anew && { replace: true }),
    },
  };
  if (scenario === 'launch' && baseline && !anew)
    return [
      {
        tool: 'measure_performance',
        args: { metric: scenario, scenario, ...app(c), baseline },
      },
    ];
  const run: PathCall =
    scenario === 'launch' || scenario === 'scroll'
      ? { tool: 'measure_performance', args: { metric: scenario, scenario, ...app(c) } }
      : {
          tool: 'run_flow',
          args: { action: 'run', file: c.measure, iterations: JOURNEY_ITERATIONS, scenario },
        };
  if (!baseline) return [run];
  return [...Array<PathCall>(MIN_BASELINE_RUNS).fill(run), add];
}

const measured = (c: PathContext): Capability => {
  const scenario = scenarioOf(c);
  return scenario === 'launch' || scenario === 'scroll' ? scenario : 'journey';
};

const reproduceBug: Path = {
  id: 'reproduce_bug',
  title: 'Reproduce a bug',
  shown: 'Catch a Bug',
  summary:
    'The calls in order to reproduce a bug: a fresh start, the last seconds kept, what is done recorded and replayed, one folder of evidence.',
  out: 'appdyno-repro',
  tools: ['ask_person', 'launch_app', 'record_session', 'capture_network', 'run_flow'],
  steps: [
    {
      id: 'start',
      title: 'Start from a known place',
      why: 'Anyone can repeat a bug that shows after a fresh start.',
      doneWhen: 'the app was started after the goal began',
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
      why: 'The flight recorder keeps the screen, frames and log from just before the bug. A network capture keeps the requests.',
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
      why: 'The steps become a flow you can replay.',
      doneWhen: 'a recording is open',
      calls: () => [{ tool: 'run_flow', args: { action: 'record' } }],
      pane: 'flow',
      act: 'Record',
      needs: 'record',
      done: (s) => s.recording !== undefined || s.flow?.parsed !== undefined,
    },
    {
      id: 'do',
      title: 'Make the bug happen',
      why: 'Use the live window yourself, or let the agent do it. Both are recorded.',
      doneWhen: 'the recording holds a step',
      person: true,
      done: (s) => (s.recording?.steps ?? s.flow?.parsed?.steps.length ?? 0) > 0,
    },
    {
      id: 'happened',
      title: 'It happened',
      why: 'A crash or a stall is saved by itself. Any other bug is saved when you say that it happened.',
      doneWhen: 'the flight recorder saved a page after the recording began',
      calls: () => [{ tool: 'record_session', args: { kind: 'flight', action: 'write' } }],
      act: 'It Happened',
      needs: 'flight',
      done: (s) =>
        newer(flights(s), calledAt(s, 'run_flow', { action: 'record' }) ?? s.open.steps.record?.at),
    },
    {
      id: 'save',
      title: 'Save the steps',
      why: 'Anyone can run this flow to see the bug.',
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
      why: 'If the replay passes, the bug did not happen again, and the folder says so.',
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
      why: 'One page shows what happened, the replay, the device and build, the steps, the log and the crash. Look through it before you send it to anyone.',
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
  shown: 'Did the App Get Slower?',
  summary:
    "The calls in order to tell whether a new build is slower: the build before measured, the new one installed and measured, the gate's verdict and why.",
  out: 'appdyno-perf',
  tools: ['ask_person', 'measure_performance', 'run_flow', 'compare_performance'],
  steps: [
    {
      id: 'what',
      title: 'What to measure',
      why: 'Choose a launch, scrolling or a flow. Both builds are measured the same way.',
      doneWhen: 'a measure is chosen',
      person: true,
      done: (s) => s.open.measure !== undefined,
    },
    {
      id: 'before',
      title: 'The old build',
      why: 'With a baseline already saved, the old build need not be measured again.',
      doneWhen: 'the installed build was read, or a baseline is kept',
      pane: 'perf',
      done: (s) => s.open.found?.build !== undefined || s.perf?.baseline === true,
    },
    {
      id: 'measure-before',
      title: 'Measure the old build',
      why: 'Three runs make the baseline that the new build is compared with.',
      doneWhen: 'a baseline is kept for this scenario',
      calls: (c, s) => measuring(c, true, s?.perf?.baseline),
      pane: 'perf',
      act: 'Measure the Old Build',
      needs: measured,
      done: (s) => s.perf?.baseline === true,
    },
    {
      id: 'install',
      title: 'Install the new build',
      why: "Install it yourself, or give your agent the build's file. The goal notices the new build by itself.",
      doneWhen: 'the app was installed again after the goal found it',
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
        // a comparison that installs both itself puts the old one there too
        (!s.open.builds &&
          (changed(s.open.found?.build, s.device?.build) ||
            // the same version again, as a build made while working on it often is
            changed(s.open.found?.installed, s.device?.installed))),
    },
    {
      id: 'measure-after',
      title: 'Measure the new build',
      why: 'The same measure on the same device.',
      doneWhen: 'a run is kept after the new build was seen',
      calls: (c) => measuring(c, false),
      pane: 'perf',
      act: 'Measure the New Build',
      needs: measured,
      done: (s) => newer(s.perf?.runs, s.open.steps.install?.at),
    },
    {
      id: 'verdict',
      title: 'The result',
      why: 'Says whether the app got slower, or why that cannot be decided.',
      doneWhen: 'the new runs were compared with the baseline',
      // the goal's app alone: another app's runs of the scenario, with no baseline of theirs, would leave it undecided
      calls: (c, s) => {
        // all that was measured of the new build, no more than the old one's: one run alone is what it takes by itself
        const after = s?.open.steps.install?.at ?? Infinity;
        const runs = (s?.perf?.runs ?? []).filter((at) => at > after).length;
        const last = Math.min(runs, MIN_BASELINE_RUNS);
        return [
          {
            tool: 'compare_performance',
            args: {
              ...{ action: 'compare', scenario: scenarioOf(c), ...app(c) },
              ...(last > 1 && { last }),
            },
          },
        ];
      },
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
      why: 'Only if it got slower: shows where the time goes.',
      doneWhen: 'a cause was looked for after the new build was seen',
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
  shown: 'Turn a flow into a regression test',
  summary:
    'The calls in order to make a recorded flow a regression test: in the project, no secrets, no fragile steps, a check at the end, two passes, the command for CI.',
  out: 'appdyno-test',
  tools: ['ask_person', 'run_flow', 'check_element'],
  steps: [
    {
      id: 'place',
      title: 'Add it to the project',
      why: 'Keep the test in the same repository as the code it tests.',
      doneWhen: "the flow is in a git repository's folder and reads as a flow",
      calls: (c, s) =>
        s?.flow ? [] : [{ tool: 'run_flow', args: { action: 'save', file: flowOf(c) } }],
      pane: 'flow',
      needs: 'record',
      done: (s) => s.flow?.parsed !== undefined && s.flow.inRepository,
    },
    {
      id: 'secrets',
      title: 'Remove sensitive values',
      why: 'A password written in the flow can be read by everyone with the repository. Put a variable in its place.',
      doneWhen: 'no step types a value that looks like a secret',
      person: true,
      done: (s) => s.flow?.parsed !== undefined && looksSecret(s.flow.parsed).length === 0,
      said: (s) => s.flow?.parsed && looksSecret(s.flow.parsed).join(', '),
    },
    {
      id: 'fragile',
      title: 'Fix unreliable steps',
      why: "A step that depends on coordinates, an item's order or an app already open can fail next time. Change it, or keep it if you are sure.",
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
      title: 'End with a check',
      why: 'A flow with no check passes whatever the app shows. Find what proves that it worked, and write it as an assert line at the end.',
      toAgent:
        'A flow with no check passes whatever the app shows. Find what proves that it worked with check_element, and write it as an assert line at the end.',
      doneWhen: 'an assert or a visual step comes after the last action',
      pane: 'flow',
      needs: 'drive',
      done: (s) => s.flow?.parsed !== undefined && checksAtEnd(s.flow.parsed),
    },
    {
      id: 'clean',
      title: 'Start from a clean state',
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
      title: 'Pass twice in a row',
      why: 'Run the test twice and confirm that both runs pass.',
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
      title: 'Add it to CI',
      why: 'Copy the command, and run it in your pipeline.',
      doneWhen: 'the command was copied',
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
