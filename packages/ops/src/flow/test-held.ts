import { join } from 'node:path';
import { progressAs, safeName } from '@appdyno/core';
import { besideCases, mergeRecords, tally, verdictOf, type RunRecord } from '@appdyno/flows';
import type { ErrorCode } from '@appdyno/protocol';
import type { ServerContext } from '../context.js';
import { refused, reply, ToolError } from '../tool.js';
import type { FlowRunner, ReplayOptions } from './runner.js';
import { readFlow, stepsOf } from './shared.js';
import { under } from './test-lanes.js';
import { clearReports, contentsOf } from './test-record.js';
import { checkTest, endOf, recordOf, runTests, type TestOptions } from './test-run.js';

/**
 * The devices `run_flow` runs on at once, by serial: each one this server holds, by its serial or the name use_device
 * gave it, or a connected one by its serial, held then as a tool's device is at its first use, and each once. A measured
 * flow is refused, as two measured at once would spoil each other's numbers, and so are baselines saved, as two devices
 * would write one file, and any other device, naming those held: nothing runs before every one is known.
 */
export async function heldDevices(ctx: ServerContext, devices: string[], measured: boolean) {
  if (measured)
    throw new ToolError(
      "a measured flow runs on one device at a time: two at once would spoil each other's numbers",
      'INVALID_ARGUMENT',
      'measure it on each device in turn, with device',
    );
  if (ctx.options.updateBaselines)
    throw new ToolError(
      'a run on several devices saves no baselines: two devices would write one file',
      'INVALID_ARGUMENT',
      'save them on one device, with device',
    );
  const serials: string[] = [];
  for (const d of devices) serials.push(await ctx.holdings.reach(d));
  const twice = serials.find((s, k) => serials.indexOf(s) !== k);
  if (twice)
    throw new ToolError(`${twice} is named twice: each device runs it once`, 'INVALID_ARGUMENT');
  for (const serial of serials) await ctx.holdings.holdOn(serial);
  return serials;
}

/** A device as a line of the answer names it: by the name it is held by, with its serial. */
const named = (ctx: ServerContext, serial: string) => {
  const as = ctx.holdings.nameOf(serial);
  return as ? `${as} (${serial})` : serial;
};

/**
 * `fn` on each device at the same time, inside that device's call, so that all it calls finds that device's session,
 * its progress led by the device's name: how each ended, once all have.
 */
const onEach = <T>(ctx: ServerContext, serials: string[], fn: (serial: string) => Promise<T>) =>
  Promise.all(
    serials.map((serial) =>
      ctx.holdings
        .onDevice(serial, () => progressAs(named(ctx, serial), () => fn(serial)))
        .then(
          (value) => ({ serial, value }),
          (e: unknown) => ({ serial, error: e as Error }),
        ),
    ),
  );

/**
 * Every file on each of `serials` at the same time, a run on each in the server's own session of it, in a folder named
 * for the device under the run's: one record, one verdict and one page in the run's folder. A device whose run could
 * not begin fails the run, saying why.
 */
export async function runHeld(
  ctx: ServerContext,
  runner: FlowRunner,
  o: TestOptions,
  serials: string[],
) {
  checkTest(o);
  const log = o.log ?? (() => undefined);
  const dirOf = (serial: string) => safeName(ctx.holdings.nameOf(serial) ?? serial);
  const base = recordOf(ctx, o);
  clearReports(o.artifacts, o);
  const ends = await onEach(ctx, serials, (serial) =>
    runTests(ctx, runner, {
      ...o,
      devices: [],
      artifacts: join(o.artifacts, dirOf(serial)),
      report: false,
      log: (line) => log(`[${named(ctx, serial)}] ${line}`),
    }),
  );
  const parts = ends.flatMap((e) => ('value' in e ? [under(dirOf(e.serial), e.value.record)] : []));
  const why = ends.flatMap((e) =>
    'error' in e ? [`${named(ctx, e.serial)} ran nothing: ${e.error.message}`] : [],
  );
  const merged = mergeRecords([base, ...parts], { allowMixed: true });
  const tools = Object.assign({}, ...parts.map((p) => p.host.tools ?? {})) as Record<
    string,
    string
  >;
  const r: RunRecord = {
    ...merged,
    // what the parts said beside their cases, as a shard that never ran, stays
    ...verdictOf(merged.cases, {
      failOnFlaky: o.failOnFlaky === true,
      also: [...new Set([...besideCases(merged.why), ...why])],
    }),
    left: merged.left ?? [],
    host: { ...merged.host, ...(Object.keys(tools).length > 0 && { tools }) },
    contents: contentsOf(o.artifacts, merged.cases, ctx.policy.secrets.length),
  };
  return endOf(r, o, log);
}

/** A line a device of a run, under the name it is held by: what its files came to. */
export function deviceLines(ctx: ServerContext, r: RunRecord, serials: string[]) {
  return serials.map((serial) => {
    const cases = r.cases.filter((c) => c.device === serial);
    const t = tally(cases);
    return `${named(ctx, serial)}: ${cases.length > 0 ? verdictOf(cases).verdict : 'FAIL'}: ${t.passed} passed, ${t.flaky} flaky, ${t.failed} failed${t.notRun > 0 ? `, ${t.notRun} not run` : ''}`;
  });
}

/**
 * A flow on each of `serials` at the same time, in the server's own session of each: its verdict on all of them, then a
 * line a device, with what one failed on under its name. Refused where any failed or left what it could not clean up.
 */
export async function replayHeld(
  ctx: ServerContext,
  runner: FlowRunner,
  file: string,
  o: ReplayOptions,
  serials: string[],
) {
  const ends = await onEach(ctx, serials, async () =>
    runner.run(await ctx.session(), readFlow(file, ctx.policy), file, o).catch(refused),
  );
  /** Each device's line, and why it failed the run where it did: as a refusal of that device alone would say it. */
  const said = ends.map((e): { line: string; refusal?: ToolError } => {
    const name = named(ctx, e.serial);
    if ('error' in e) {
      const { message } = e.error;
      const refusal = e.error instanceof ToolError ? e.error : new ToolError(message, 'INTERNAL');
      return { line: `${name}: ${message}`, refusal };
    }
    const r = e.value;
    const left = [runner.teardownText(file, r), ...(r.cleanup ?? [])].filter(Boolean);
    if (r.failure) {
      const { code, hint } = r.failure;
      const line = [`${name}: ${runner.failureText(file, r.failure)}`, ...left].join('\n');
      return { line, refusal: new ToolError(line, (code ?? 'NOT_FOUND') as ErrorCode, hint) };
    }
    const line = [`${name}: passed: ${stepsOf(r.steps.length)}`, ...left].join('\n');
    const hint = 'the next run starts from what was left: put that right first';
    return left.length > 0
      ? { line, refusal: new ToolError(line, 'CHECK_FAILED', hint) }
      : { line };
  });
  const lines = said.map((x) => x.line);
  const failed = said.flatMap((x) => x.refusal ?? []);
  const [first] = failed;
  if (first)
    throw new ToolError(
      [`failed on ${String(failed.length)} of ${String(serials.length)} devices`, ...lines].join(
        '\n',
      ),
      first.code,
      first.hint,
    );
  return reply([`passed on ${String(serials.length)} devices`, ...lines].join('\n'), {
    done: 'passed',
  });
}
