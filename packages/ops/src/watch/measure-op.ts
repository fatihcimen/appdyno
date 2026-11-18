import { join, resolve } from 'node:path';
import { safeName, stateDir } from '@appdyno/core';
import { z } from 'zod';
import type { ServerContext } from '../context.js';
import { measuredAlone } from '../perf/keep-run.js';
import { Scenario } from '../perf/shared.js';
import { checkApp } from '../policy.js';
import { ReportOut } from '../schemas.js';
import { definePart, DESTRUCTIVE, reply, ToolError } from '../tool.js';
import { inside } from '../writes.js';
import { startMeasure, type MeasureDone, type RunningMeasure } from './run.js';

/** A measure under way in this server: the host is its own until it stops, or ends by itself. */
type Held = {
  measure: RunningMeasure;
  release: () => void;
  held: Promise<unknown>;
  ends: NodeJS.Timeout;
  done?: Promise<MeasureDone>;
};

/** As long as one trace of Android's frames lasts: past it a forgotten measure ends and lets the host go. */
const MAX_MS = 3 * 3_600_000;

const AGENT_UP =
  "this server's agent is on the device: another UI test runner may be refused it; `appdyno measure` from a terminal measures with nothing on it";

/**
 * `record_session` `kind: measure`: the same passive watch as `appdyno measure`, begun and ended by calls, while a
 * person or a client runs the tests wherever they like. Nothing is run for anyone, and its marks come from the app's log.
 */
export function measureOps(ctx: ServerContext) {
  const running = new Map<string, Held>();

  const start = async (
    app: string | undefined,
    scenario: string | undefined,
    dir: string | undefined,
  ) => {
    if (ctx.options.storage?.remember)
      throw new ToolError(
        'its sources run in the process that keeps it, and a command ends here: `appdyno measure --until-stopped`',
        'UNSUPPORTED',
      );
    const open = ctx.openSession;
    const serial = open?.device.serial ?? (await ctx.defaultSerial());
    if (running.has(serial)) throw new ToolError(`a measure runs on ${serial}`, 'INVALID_ARGUMENT');
    const named = app ?? open?.appId ?? ctx.options.app;
    if (!named) throw new ToolError('name the app it watches: app', 'INVALID_ARGUMENT');
    const pkg = checkApp(ctx.policy, named);
    // the session's own driver where one is open: it reads the device the same way, and says whether its agent is up
    const device = open?.device ?? ctx.deviceFor(serial);
    const to = resolve(
      (dir ? inside(ctx.policy, dir) : undefined) ??
        join(
          stateDir(),
          'measures',
          `${safeName(serial)}-${new Date().toISOString().replace(/\W/g, '')}`,
        ),
    );
    let release: () => void = () => undefined;
    let taken: () => void = () => undefined;
    const free = new Promise<void>((r) => (release = r));
    const took = new Promise<void>((r) => (taken = r));
    const held = measuredAlone(ctx, async () => {
      taken();
      await free;
    });
    await Promise.race([took, held]);
    const measure = await startMeasure(ctx, device, {
      app: pkg,
      dir: to,
      marks: 'log',
      ...(scenario && { scenario }),
    }).catch((e: unknown) => {
      release();
      throw e;
    });
    // shortcut: a server that ends first leaves it unwritten, and its trace on the device ends within MAX_MS
    const ends = setTimeout(() => void finish(serial).catch(() => undefined), MAX_MS);
    ends.unref();
    running.set(serial, { measure, release, held, ends });
    const t = [
      `measuring ${pkg} on ${serial} with nothing of this tool's on it, into ${to}: run the tests, then stop`,
      ...(device.agentUp ? [AGENT_UP] : []),
    ].join('\n');
    return reply(t, { done: t, dir: to });
  };

  /** Its end, written once, whether a call or its time ended it; the host goes with it. */
  const finish = (serial: string) => {
    const now = running.get(serial);
    if (!now) throw new ToolError('no measure runs here', 'NOT_FOUND');
    now.done ??= now.measure.stop().finally(() => {
      clearTimeout(now.ends);
      now.release();
    });
    return now.done;
  };

  const stop = async () => {
    // the device the call names, else the one measured: a measure may run on a device beside the selected one
    const named = ctx.currentSerial;
    const serial = named !== undefined && running.has(named) ? named : [...running.keys()][0];
    if (serial === undefined || (running.size > 1 && serial !== named))
      throw new ToolError(
        running.size
          ? `measures run on ${[...running.keys()].join(', ')}: name one with device`
          : 'no measure runs here',
        running.size ? 'INVALID_ARGUMENT' : 'NOT_FOUND',
      );
    const done = await finish(serial).finally(() => running.delete(serial));
    const t = [done.line, ...done.files].join('\n');
    return reply(t, { done: t, dir: done.dir, file: join(done.dir, 'index.html') });
  };

  return [
    definePart({
      name: 'measure',
      input: z
        .object({
          action: z.enum(['start', 'stop']),
          app: z.string().max(200).optional(),
          scenario: Scenario,
          dir: z.string().max(1_000).optional(),
        })
        .strict(),
      output: ReportOut,
      annotations: DESTRUCTIVE,
      run: ({ action, app, scenario, dir }) =>
        action === 'start' ? start(app, scenario, dir) : stop(),
    }),
  ];
}
