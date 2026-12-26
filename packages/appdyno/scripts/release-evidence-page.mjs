// The evidence as a page a person reads: the release's and `show`'s.

/**
 * @typedef {import('./release-evidence-rules.mjs').Evidence} Evidence
 * @typedef {import('./release-evidence-rules.mjs').Run} Run
 * @typedef {import('./release-evidence-rules.mjs').Soak} Soak
 * @typedef {import('./release-evidence-rules.mjs').Mcp} Mcp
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
  const mb = (/** @type {string} */ of, /** @type {[number, number] | undefined} */ m) =>
    m ? `, ${of} ${m[0]} to ${m[1]} MB` : '';
  const mcp = (/** @type {Mcp | undefined} */ k) =>
    k
      ? `${soak(k)}${mb('server', k.serverMb)}${mb('agent', k.agentMb)}, ${k.over} of ${k.judged} budgets over, ${k.leftBehind} left behind`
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
        'one MCP server',
      ],
      ...e.runs.map((r) => [
        ...[r.device, r.os, r.host.xcode, r.host.macOS, r.at.slice(0, 10), r.suites.length],
        ...[sum(r, 'passed'), sum(r, 'failed'), sum(r, 'skipped')],
        ...(r.night
          ? [`${soak(r.night.soak)}, run earlier`, mcp(r.night.mcp)]
          : [soak(r.soak), mcp(r.mcp)]),
      ]),
    ]),
    ...e.runs.flatMap((r) => [
      `## ${r.device}, ${r.os}`,
      // a run of a later commit whose changes since are in the docs alone
      ...(r.commit && r.commit !== e.commit ? [`Run on commit \`${r.commit}\`.`] : []),
      ...(r.gate
        ? [
            `The steps before the devices passed on ${r.gate.commit === (r.commit ?? e.commit) ? 'this commit' : `commit \`${r.gate.commit}\``} in the run of ${r.gate.at}.`,
          ]
        : []),
      ...((r.gate ?? r).hosted
        ? [
            `Its lint, types and unit tests passed on GitHub, in run ${String((r.gate ?? r).hosted?.run)}.`,
          ]
        : []),
      ...(r.night
        ? [
            `The soak ran earlier, at ${r.night.at}, on ${r.night.commit === (r.commit ?? e.commit) ? 'this commit' : `commit \`${r.night.commit}\`, of the same product files`}.`,
          ]
        : []),
      table([
        ['suite', 'passed', 'failed', 'skipped', 'seconds'],
        ...r.suites.map((s) => [s.file, s.passed, s.failed, s.skipped, s.seconds]),
      ]),
      ...(r.reruns?.length
        ? [
            'Run alone after the sweep: a suite that failed in it, or whose file changed since. The sweep keeps its own result above.',
            table([
              ['run alone', 'commit', 'at', 'result', 'seconds'],
              ...r.reruns.map((x) => [
                x.of,
                (x.commit ?? r.commit ?? e.commit).slice(0, 12),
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
