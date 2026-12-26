import {
  Debugger,
  DeviceQueue,
  deviceState,
  isAlive,
  isThisProcess,
  noteInAnswer,
  Owner,
  reportProgress,
  thisOwner,
  type DebugStop,
  type Device,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { z } from 'zod';
import type { ServerContext } from '../context.js';
import { checkApp } from '../policy.js';
import { notInCloud } from '../runner-only.js';
import type { Session } from '../session.js';
import { askHolder } from './holder-socket.js';
import { work, type Ask, type Told } from './work.js';

/** An app in a debugger, as any process of this Mac reads it: whose the debugger is, and where the app stands. */
const Debugged = z.object({
  owner: Owner,
  app: z.string(),
  pid: z.number(),
  stop: z.object({ what: z.string(), since: z.number() }).optional(),
  /** Where a debugger that outlives the command that started it is asked. */
  socket: z.string().optional(),
  /** The person let expressions run in the app while this debugger is on it. */
  trusted: z.boolean().optional(),
  /** How one with a socket ended by itself, for the next command to say. */
  ended: z.string().optional(),
});
export const debugged = deviceState('debug', Debugged);

/** The debuggers of this process, by device: one app of a device at a time. */
const here = new Map<string, Debugger>();

/** Whether this process holds a debugger on the device, for its session's end. */
export const holdsHere = (serial: string) => here.has(serial);

/** A debugger on an app of a device, held by this process or by one that outlives its command. */
export type Held = {
  app: string;
  /** The person said yes to expressions in the app while this debugger is on it. */
  trusted: boolean;
  /** Keeps that yes, with this debugger alone: another may be on the device by the time the person said it. */
  trust: () => void;
  ask: (a: Ask) => Promise<Told>;
};

export function held(serial: string): Held | undefined {
  const kept = debugged.read(serial);
  const trusted = kept?.trusted === true;
  const trust = () =>
    debugged.update(serial, (now) =>
      now && now.pid === kept?.pid && now.owner.pid === kept.owner.pid
        ? { ...now, trusted: true }
        : now,
    );
  const mine = here.get(serial);
  if (mine)
    return mine.over ? undefined : { app: mine.app, trusted, trust, ask: (a) => work(mine, a) };
  const { app, socket, ended, owner } = kept ?? {};
  if (!app || !socket || ended || !owner || !isAlive(owner)) return undefined;
  return { app, trusted, trust, ask: (a) => askHolder(socket, a) };
}

/** A debugger that ended by itself since it was last asked for, as with its app: said once. */
export function endedOn(serial: string) {
  const mine = here.get(serial);
  const kept = mine ? undefined : debugged.read(serial);
  const app = mine?.app ?? kept?.app;
  const why = mine ? mine.over : kept?.ended;
  if (!app || !why) return undefined;
  here.delete(serial);
  debugged.remove(serial);
  return new DeviceError(
    why === 'the app ended' ? 'APP_NOT_RUNNING' : 'CANCELLED',
    `${app} is no longer debugged: ${why}`,
    'its breakpoints went with it: debug_app break puts one on the app as it runs now',
  );
}

/** The debugger that is on this app already. */
export function heldOn(serial: string, app: string): Held {
  const now = held(serial);
  if (now?.app === app) return now;
  throw (
    endedOn(serial) ??
    new DeviceError(
      'INVALID_ARGUMENT',
      `${app} is in no debugger`,
      'debug_app break puts one on it; drive the app to the breakpoint, then ask',
    )
  );
}

/** What an app stopped in a debugger tells who would touch or read it; `by`: a debugger only its own process can ask. */
export type Standing = { app: string; stop: Pick<DebugStop, 'what' | 'since'>; by?: Owner };

/** Where the device's debugged app stands, whichever process debugs it: none while it runs, or its debugger has gone. */
export function standing(serial: string): Standing | undefined {
  const mine = here.get(serial);
  if (mine) return mine.stop && { app: mine.app, stop: mine.stop };
  const kept = debugged.read(serial);
  // of a process that has gone: its watcher let the app run on
  if (!kept?.stop || kept.ended || !isAlive(kept.owner)) return undefined;
  return { app: kept.app, stop: kept.stop, ...(!kept.socket && { by: kept.owner }) };
}

/** The app of the device's debugger, whichever process has it, though it may have ended. */
export const debuggedOn = (serial: string) => here.get(serial)?.app ?? debugged.read(serial)?.app;

/** Told of each change of this process's debugger on the device: none where it holds none. */
export const onChange = (serial: string, heard: () => void) => here.get(serial)?.onChange(heard);

/** Writes down where the app stands, now and at each change, until its debugger is over; `socket`: where it is asked. */
export function keepRecord(serial: string, debug: Debugger, socket?: string) {
  const owner = thisOwner('appdyno');
  const write = () => {
    const { app, pid, stop, over } = debug;
    const at = { owner, app, pid, ...(socket && { socket }) };
    debugged.update(serial, (now) => {
      const mine = now?.pid === pid && now.owner.pid === owner.pid;
      // another debugger's by now, as one put on after this one ended
      if (over && !mine) return now;
      if (over) return socket && over !== 'let go' ? { ...at, ended: over } : undefined;
      return {
        ...at,
        ...(mine && now.trusted && { trusted: true }),
        ...(stop && { stop: { what: stop.what, since: stop.since } }),
      };
    });
  };
  debug.onChange(write);
  write();
}

/** The device's debugger put on the app, which stands still for the seconds that takes. */
export async function attached({ debug: source }: Pick<Device, 'debug'>, app: string) {
  if (!source)
    throw new DeviceError(
      'UNSUPPORTED',
      'this device has no debugger here',
      "read_logs with source crashes has a crash's stack, and measure_performance what holds the main thread",
    );
  reportProgress(`putting the debugger on ${app}: the app stands still for the seconds it takes`);
  return Debugger.attach(await source.open(app));
}

/** Refused where a process that alone can ask its debugger has one on the device. */
function checkFree(serial: string) {
  const other = debugged.read(serial);
  if (!other || other.ended || isThisProcess(other.owner) || !isAlive(other.owner)) return;
  throw new DeviceError(
    'DEVICE_CLAIMED',
    `${other.app} is in the debugger of another appdyno, process ${other.owner.pid}`,
    'debug_app detach there, or its end, lets the app go',
  );
}

/** One debugger is put on at a time on a device: of two at once each would be kept as the only one. */
const turns = new Map<string, DeviceQueue>();
function inTurn<T>(serial: string, run: () => Promise<T>) {
  const queue = turns.get(serial) ?? new DeviceQueue();
  turns.set(serial, queue);
  return queue.run(run);
}

/**
 * The debugger there is on this app, else one put on it: kept by this process until it is let go, or, for a command line
 * whose process ends with its command, by one of its own.
 */
export const on = (ctx: ServerContext, s: Session, app: string) =>
  inTurn(s.device.serial, () => putOn(ctx, s, app));

/** The same for one ask: one put on for it goes with it, and the app is as it was. */
export const once = (ctx: ServerContext, s: Session, app: string, ask: Ask) =>
  inTurn(s.device.serial, async () => {
    const { serial } = s.device;
    const there = held(serial)?.app === app;
    const debug = await putOn(ctx, s, app, true);
    try {
      return await debug.ask(ask);
    } finally {
      if (!there) await letGo(serial);
    }
  });

const onAnother = (app: string) =>
  new DeviceError(
    'INVALID_ARGUMENT',
    `the debugger is on ${app}, and only one app of a device is in it at a time`,
    `debug_app detach with app ${app} lets that one go`,
  );

/** `forNow`: for one ask, and so by this process, whoever asks. */
async function putOn(ctx: ServerContext, s: Session, app: string, forNow = false) {
  const none = notInCloud(s, 'debug_app is not for this phone');
  if (none) throw none;
  const { serial } = s.device;
  const now = held(serial);
  if (now?.app === app) return now;
  // a read of one app takes no other's breakpoints away
  if (now && forNow) throw onAnother(now.app);
  if (now) {
    checkApp(ctx.policy, now.app);
    await letGo(serial);
    noteInAnswer(`the debugger let ${now.app} go first`);
  }
  checkFree(serial);
  here.delete(serial);
  const { holdDebugger } = ctx.options;
  if (holdDebugger && !forNow) await holdDebugger(serial, app);
  else {
    const debug = await attached(s.device, app);
    here.set(serial, debug);
    keepRecord(serial, debug);
  }
  return heldOn(serial, app);
}

/** Lets the app go, if one is debugged there: which it was. With `app`, that one alone. */
export async function letGo(serial: string, app?: string) {
  const now = held(serial);
  if (now && app !== undefined && now.app !== app) throw onAnother(now.app);
  if (!now) {
    // one that ended by itself has nothing left to let go of
    endedOn(serial);
    return undefined;
  }
  await now.ask({ action: 'detach' });
  here.delete(serial);
  return now.app;
}
