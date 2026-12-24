// What a release's long runs are held to: the soak and one MCP server's run beside it. No file and no tool is read here.

/**
 * @typedef {import('./release-evidence-rules.mjs').Facts} Facts
 * @typedef {import('./release-evidence-rules.mjs').Mcp} Mcp
 * @typedef {import('./release-evidence-rules.mjs').Run} Run
 * @typedef {import('./release-evidence-rules.mjs').Soak} Soak
 * @typedef {import('./release-evidence-rules.mjs').SoakFile} SoakFile
 * @typedef {import('./release-evidence-rules.mjs').Step} Step
 */

const SOAK_MINUTES = 30;
const SOAK_RATE = 99;
/** The minutes of one MCP server's long run that the soak's step makes beside the soak, with no fault put in. */
const MCP_MINUTES = 20;
/** The soak's own steps, which a rerun of the soak runs again with it. */
export const SOAK_STEPS = ['soak-fixture', 'soak'];

/** @param {Step[]} steps */
export const stepProblems = (steps) =>
  steps
    .filter((s) => s.exit !== 0)
    .map((s) => `step ${s.step} ${s.exit === null ? 'did not run' : `failed (exit ${s.exit})`}`);

/** @param {SoakFile} s @returns {Soak} */
export const soakOf = (s) => ({
  minutes: Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 6_000) / 10,
  asked: s.minutes,
  seed: s.seed,
  threshold: s.threshold,
  ratePct: s.summary.ratePct,
  calls: s.summary.calls,
  failedCalls: s.summary.failedCalls,
  mismatches: s.summary.mismatches.length,
  passed: s.summary.passed,
});

/**
 * One MCP server's long run as the evidence keeps it: the soak's numbers, how many of its budgets had enough samples
 * to be judged and how many were over, the server's and the device agent's memory in MB in the first third and the
 * last, and how many things it left behind. Its pass is the `soak` step's, which runs both.
 * @param {SoakFile} s @returns {Mcp}
 */
export const mcpOf = (s) => {
  const budgets = s.summary.budgets ?? [];
  const thirds = (/** @type {RegExp} */ what) => {
    const b = budgets.find((x) => what.test(x.what));
    return b?.early === undefined || b.late === undefined
      ? undefined
      : /** @type {[number, number]} */ ([b.early, b.late]);
  };
  const serverMb = thirds(/^the MCP server, resident$/);
  const agentMb = thirds(/^the device's agent$/);
  return {
    ...soakOf(s),
    judged: budgets.filter((b) => b.passed !== undefined).length,
    over: budgets.filter((b) => b.passed === false).length,
    ...(serverMb && { serverMb }),
    ...(agentMb && { agentMb }),
    leftBehind: s.leftBehind?.length ?? 0,
  };
};

/**
 * What a soak lacks, its own steps first: one whose step failed is no pass, whatever its file says.
 * @param {Step[]} steps
 * @param {Soak | undefined} k
 */
function soakProblems(steps, k) {
  const out = stepProblems(steps.filter((s) => SOAK_STEPS.includes(s.step)));
  if (!k) return [...out, 'no soak'];
  if (k.minutes < SOAK_MINUTES) out.push(`soak of ${k.minutes} min, under ${SOAK_MINUTES}`);
  if (k.threshold < SOAK_RATE) out.push(`soak held to ${k.threshold} %, under ${SOAK_RATE}`);
  if (!k.passed || k.ratePct < k.threshold || k.mismatches > 0 || k.calls === 0)
    out.push(
      `soak failed: ${k.ratePct} % of ${k.calls} calls, ${k.mismatches} faults not reported as they should be`,
    );
  return out;
}

/**
 * What one MCP server's long run lacks: the soak's step passes where its file skipped, as it does with
 * APPDYNO_SOAK_MCP_MINUTES at 0, or ran short, which judges no memory.
 * @param {Mcp | undefined} m
 */
function mcpProblems(m) {
  if (!m) return [`no MCP soak: the soak's step ran no ${MCP_MINUTES} minutes of one server`];
  const out = [];
  if (m.minutes < MCP_MINUTES) out.push(`MCP soak of ${m.minutes} min, under ${MCP_MINUTES}`);
  if (m.threshold < SOAK_RATE) out.push(`MCP soak held to ${m.threshold} %, under ${SOAK_RATE}`);
  if (!m.passed || m.calls === 0 || m.judged === 0 || m.over > 0 || m.leftBehind > 0)
    out.push(
      `MCP soak failed: ${m.calls} calls, ${m.judged} budgets judged, ${m.over} over, ${m.leftBehind} left behind`,
    );
  return out;
}

/**
 * What a device's long runs lack, the soak's and its MCP server's.
 * @param {Step[]} steps @param {Soak | undefined} k @param {Mcp | undefined} m
 */
export const longProblems = (steps, k, m) => [...soakProblems(steps, k), ...mcpProblems(m)];

/**
 * A run of the same device: its kind, its model and its OS, each read as its run began, while the device answered. A
 * sweep whose device was read as `unknown` is no sweep of the device a rerun reads, and stays so: a looser match would
 * let a rerun stand for another device's sweep.
 */
export const sameAs = (/** @type {Facts} */ f) => (/** @type {Run} */ r) =>
  r.kind === f.kind && r.device === f.device && r.os === f.os;
