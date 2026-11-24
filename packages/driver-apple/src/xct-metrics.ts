import { callSignal, run, tracesDir, type Measured, type XctMetrics } from '@appdyno/core';
import { existsSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { xcodeEnv } from './simctl.js';
import { parseXctIssues, parseXctMetrics, xctReading } from './trace-parse.js';

/**
 * One `measure()` test of the runner's bundle in a run of its own, and what its result bundle holds. `launch`: what the
 * test's launches of the app carry, as every launch this tool makes does.
 */
export async function recordXctMetrics(
  udid: string,
  xctestrun: string,
  bundle: string,
  test: 'launch' | 'hitches',
  launch: { args: string[]; env: Record<string, string> },
): Promise<Measured<XctMetrics>> {
  const name = test === 'hitches' ? 'testHitches' : 'testLaunch';
  const dir = tracesDir();
  await mkdir(dir, { recursive: true });
  const resultBundle = join(dir, `xct-${test}-${Date.now()}.xcresult`);
  // with none named, each run leaves a folder of its own in Xcode's DerivedData
  const derived = `${resultBundle}.derived`;
  const failed = (why: string) =>
    new DeviceError(
      'UNSUPPORTED',
      `XCTest's ${test} metric: ${why}`,
      `the result bundle is at ${resultBundle}`,
    );
  const signal = callSignal();
  // a run XCTest failed may still hold the iterations it measured, as Xcode 26 fails one that lost an iteration
  const failure = await run(
    'xcodebuild',
    [
      'test-without-building',
      '-xctestrun',
      xctestrun,
      '-destination',
      `id=${udid}`,
      `-only-testing:Runner/PerfMetricsTests/${name}`,
      '-derivedDataPath',
      derived,
      '-resultBundlePath',
      resultBundle,
    ],
    {
      env: {
        ...xcodeEnv(),
        TEST_RUNNER_APPDYNO_METRICS_APP: bundle,
        TEST_RUNNER_APPDYNO_METRICS_ARGS: launch.args.join('\n'),
        TEST_RUNNER_APPDYNO_METRICS_ENV: Object.entries(launch.env)
          .map(([k, v]) => `${k}=${v}`)
          .join('\n'),
      },
      maxBuffer: 256 * 1024 * 1024,
      timeout: 600_000,
      ...(signal && { signal }),
    },
  )
    .then(
      () => undefined,
      (e: unknown) => {
        const { stdout, message } = e as { stdout?: string; message: string };
        return (stdout ?? message).trim().split('\n').slice(-3).join(' ').slice(0, 300);
      },
    )
    .finally(() => rm(derived, { recursive: true, force: true }));
  if (failure !== undefined && (signal?.aborted || !existsSync(resultBundle)))
    throw failed(failure);
  const results = (what: 'metrics' | 'tests') =>
    run(
      'xcrun',
      [
        'xcresulttool',
        'get',
        'test-results',
        what,
        '--path',
        resultBundle,
        ...(what === 'metrics' ? ['--test-id', `PerfMetricsTests/${name}()`] : []),
        '--compact',
      ],
      { env: xcodeEnv(), maxBuffer: 64 * 1024 * 1024, timeout: 60_000 },
    );
  // one at a time: the first read of a bundle makes its database, and a second at once failed with "DBError error 0"
  const { stdout } = await results('metrics');
  // what XCTest said is the why of a short reading, never a reason to lose it
  const issues = await results('tests').then(
    (t) => parseXctIssues(t.stdout),
    () => [],
  );
  const reading = xctReading(
    parseXctMetrics(stdout),
    issues.length || failure === undefined ? issues : [failure],
  );
  if ('why' in reading) throw failed(reading.why);
  return {
    value: { ...reading, resultBundle },
    raw: stdout,
    at: new Date().toISOString(),
    source: 'XCTest measure()',
  };
}
