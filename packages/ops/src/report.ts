import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { safeName, stateDir } from '@appdyno/core';
import { z } from 'zod';
import type { ServerContext } from './context.js';
import { stepsOf } from './flow/shared.js';
import { checkApp, NO_APP_HINT, type Policy } from './policy.js';
import { journaled } from './report-journal.js';
import { openReports } from './report-state.js';
import { writeReport } from './report-write.js';
import { REPRO_FLOW } from './repro-page.js';
import { ReportOut } from './schemas.js';
import type { Session } from './session.js';
import {
  DEFAULT_FLIGHT_SECONDS,
  flightFolder,
  MAX_FLIGHT_SECONDS,
  MIN_FLIGHT_SECONDS,
  startFlight,
  type RunningFlight,
} from './timeline/flight.js';
import { startTimeline } from './timeline/run.js';
import { definePart, DESTRUCTIVE, reply, ToolError } from './tool.js';
import { inside } from './writes.js';
import { runnerOnly } from './runner-only.js';

/** Sources run in this process, so one that ends with the command has nothing to give. */
function stayingApp(ctx: ServerContext, s: Session, command: 'timeline' | 'flight') {
  if (!s.owner)
    throw new ToolError(
      `this runs in a process that stays, and a command ends here: \`appdyno ${command}\``,
      'UNSUPPORTED',
    );
  const app = checkApp(ctx.policy, s.appId ?? '');
  if (!app)
    throw new ToolError('select an app with use_device first', 'INVALID_ARGUMENT', NO_APP_HINT);
  return app;
}

async function startFlightOn(ctx: ServerContext, s: Session, dir: string | undefined) {
  if (s.flight)
    throw new ToolError(`a flight recorder runs on ${s.device.serial}`, 'INVALID_ARGUMENT');
  const asked = ctx.options.flightSeconds ?? DEFAULT_FLIGHT_SECONDS;
  const seconds = Math.max(MIN_FLIGHT_SECONDS, Math.min(asked, MAX_FLIGHT_SECONDS));
  const app = stayingApp(ctx, s, 'flight');
  const flight = await startFlight(ctx, s, app, seconds, dir && inside(ctx.policy, dir));
  s.keepFlight(flight);
  const on = `flight recorder on: the last ${seconds} s of ${app}, kept on a crash or a stall; record_session with kind flight and action stop ends it`;
  const t = flight.ended ? `${on}\n${flight.ended}` : on;
  return reply(t, { done: t, dir: dir ?? '' });
}

async function stopFlight(
  ctx: ServerContext,
  s: Session,
  flight: RunningFlight,
  dir: string | undefined,
) {
  await flight.stop();
  s.keepFlight();
  const t = [`flight recorder off, ${flight.saved.length} kept`, ...flight.saved].join('\n');
  // one stop ends all that `record_session` runs but a video: a report open beside the recorder is written with it
  if (!openReports.read(s.device.serial))
    return reply(t, { done: t, dir: '', saved: flight.saved });
  const r = await finishReport(ctx, s, 'stop', dir);
  const both = `${t}\n${r.data.done}`;
  return reply(both, { ...r.data, done: both, saved: flight.saved });
}

/** The flight recorder this session runs: one another process runs keeps its own, and is asked there. */
const ownFlight = (s: Session) => {
  if (s.flight) return s.flight;
  throw new ToolError(
    `no flight recorder runs in this session on ${s.device.serial}`,
    'NOT_FOUND',
    existsSync(flightFolder(s.device.serial))
      ? 'another process runs it: ask there, or stop it and start one here'
      : 'record_session with kind flight and action start begins one',
  );
};

/** `dir`: a folder of the caller's, made now, as a start makes its own. */
async function keepFlight(flight: RunningFlight, dir?: string) {
  if (dir) mkdirSync(dir, { recursive: true });
  const page = await flight.save(dir);
  const t = page ? `kept: ${page}` : 'a save is under way';
  return reply(t, { done: t, dir: dirname(page ?? ''), ...(page && { file: page }) });
}

/** Where a report goes that was not told. */
/** A folder named by the caller that already holds a page of its own is not written over: a reproduction's is its own. */
function ownFolder(dir: string | undefined, to: string) {
  if (dir && existsSync(join(to, 'index.html')) && !existsSync(join(to, REPRO_FLOW)))
    throw new ToolError(
      `${to} holds an index.html already: give a folder of its own`,
      'INVALID_ARGUMENT',
    );
}

const namedDir = (policy: Policy, serial: string, dir: string | undefined) =>
  resolve(
    (dir ? inside(policy, dir) : undefined) ??
      join(
        stateDir(),
        'reports',
        `${safeName(serial)}-${new Date().toISOString().replace(/\W/g, '')}`,
      ),
  );

async function startReport(
  ctx: ServerContext,
  s: Session,
  action: 'start' | 'timeline',
  dir: string | undefined,
) {
  // refused before a folder is made for it
  if (action === 'timeline') runnerOnly(s, 'record_session kind: timeline');
  const serial = s.device.serial;
  const open = openReports.read(serial);
  if (open)
    throw new ToolError(
      `a report is open on ${serial} since ${new Date(open.since).toISOString()}: stop it first`,
      'INVALID_ARGUMENT',
    );
  const app = action === 'timeline' ? stayingApp(ctx, s, 'timeline') : undefined;
  const to = namedDir(ctx.policy, serial, dir);
  ownFolder(dir, to);
  mkdirSync(to, { recursive: true });
  openReports.write(serial, { dir: to, since: Date.now(), owner: s.owner });
  const t = app
    ? await startTimeline(ctx, s, app, to).catch((e: unknown) => {
        openReports.remove(serial);
        throw e;
      })
    : `keeping steps for a report in ${to}`;
  return reply(t, { done: t, dir: to });
}

async function finishReport(
  ctx: ServerContext,
  s: Session,
  action: 'write' | 'stop',
  dir: string | undefined,
) {
  const serial = s.device.serial;
  const open = openReports.read(serial);
  if (action === 'stop' && !open)
    throw new ToolError(
      `no report is open on ${serial}`,
      'NOT_FOUND',
      'record_session with kind report and action start opens one',
    );
  if (!open) ownFolder(dir, namedDir(ctx.policy, serial, dir));
  const timeline = action === 'stop' ? await s.timeline?.finish() : undefined;
  const r = await writeReport(ctx, s, open?.dir ?? namedDir(ctx.policy, serial, dir), open?.since);
  if (action === 'stop') openReports.remove(serial);
  const t = [
    `report: ${r.file} (${stepsOf(r.steps)}, ${r.measurements} measurement${r.measurements === 1 ? '' : 's'})`,
    ...(timeline ? [timeline.text] : []),
  ].join('\n');
  return reply(t, {
    done: t,
    dir: dirOf(r.file),
    file: r.file,
    steps: r.steps,
    contents: r.contents,
    ...(timeline && { timeline: timeline.file, timelineBytes: timeline.bytes }),
  });
}

const dirOf = (file: string) => file.slice(0, -'/index.html'.length);

export function reportFor(ctx: ServerContext) {
  /** A session is over: its open report is written. */
  const close = async (s: Session) => {
    const open = openReports.read(s.device.serial);
    if (!open) return undefined;
    await s.timeline?.finish();
    const r = await writeReport(ctx, s, open.dir, open.since);
    openReports.remove(s.device.serial);
    return r;
  };

  const ops = () => [
    definePart({
      name: 'report',
      input: z
        .object({
          // `keep`: a flight recorder's write, which keeps its last seconds now
          action: z.enum(['start', 'timeline', 'flight', 'keep', 'write', 'stop']),
          dir: z.string().max(1_000).optional(),
        })
        .strict(),
      output: ReportOut,
      annotations: DESTRUCTIVE,
      run: async ({ action, dir }) => {
        const s = await ctx.session();
        if (action === 'flight') return startFlightOn(ctx, s, dir);
        if (action === 'keep') return keepFlight(ownFlight(s), dir && inside(ctx.policy, dir));
        if (action === 'stop' && s.flight) return stopFlight(ctx, s, s.flight, dir);
        // the flight recorder keeps its pages where it was started: a write that names a folder is a report's
        if (action === 'write' && s.flight && !dir) return keepFlight(s.flight);
        if (action === 'start' || action === 'timeline') return startReport(ctx, s, action, dir);
        return finishReport(ctx, s, action, dir);
      },
    }),
  ];

  return { wrap: journaled(ctx), close, ops };
}
