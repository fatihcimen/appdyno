// The evidence as a page a person reads: the release's and `show`'s.

/**
 * @typedef {import('./release-evidence-rules.mjs').Evidence} Evidence
 * @typedef {import('./release-evidence-rules.mjs').Run} Run
 * @typedef {import('./release-evidence-rules.mjs').Soak} Soak
 */

/** @param {(string | number)[][]} rows */
const table = (rows) =>
  rows
    .flatMap((r, i) => [r, ...(i ? [] : [r.map(() => '---')])])
    .map((r) => `| ${r.join(' | ')} |`)
    .join('\n');

/**
 * The evidence as a page: each device, then each suite of it.
 * @param {Evidence} e
 */
export function page(e) {
  const sum = (/** @type {Run} */ r, /** @type {'passed' | 'failed' | 'skipped'} */ k) =>
    r.suites.reduce((n, s) => n + s[k], 0);
  const soak = (/** @type {Soak | undefined} */ k) =>
    k
      ? `${k.ratePct} % of ${k.calls} calls, ${k.minutes} min, ${k.passed ? 'passed' : 'failed'}`
      : '–';
  return [
    `# Release evidence: appdyno ${e.version}`,
    `Commit \`${e.commit}\`. Every suite each device takes, one file at a time, and the soak, run on a Mac by \`scripts/ci.sh --release-evidence\`.`,
    table([
      [
        'device',
        'OS',
        'Xcode',
        'macOS',
        'date',
        'suites',
        'tests passed',
        'failed',
        'skipped',
        'soak',
      ],
      ...e.runs.map((r) => [
        ...[r.device, r.os, r.host.xcode, r.host.macOS, r.at.slice(0, 10), r.suites.length],
        ...[sum(r, 'passed'), sum(r, 'failed'), sum(r, 'skipped'), soak(r.soak)],
      ]),
    ]),
    ...e.runs.flatMap((r) => [
      `## ${r.device}, ${r.os}`,
      ...(r.gate
        ? [`The steps before the devices passed on this commit in the run of ${r.gate.at}.`]
        : []),
      table([
        ['suite', 'passed', 'failed', 'skipped', 'seconds'],
        ...r.suites.map((s) => [s.file, s.passed, s.failed, s.skipped, s.seconds]),
      ]),
      ...(r.reruns?.length
        ? [
            'Run again alone after the sweep, once each. The sweep keeps its own result above.',
            table([
              ['run again', 'at', 'result', 'seconds'],
              ...r.reruns.map((x) => [
                x.of,
                x.at,
                x.suite
                  ? `${x.suite.passed} passed, ${x.suite.failed} failed, ${x.suite.skipped} skipped`
                  : x.soak
                    ? soak(x.soak)
                    : 'no result',
                x.suite?.seconds ?? x.steps.find((s) => s.step === 'soak')?.seconds ?? 0,
              ]),
            ]),
          ]
        : []),
    ]),
    '',
  ].join('\n\n');
}
