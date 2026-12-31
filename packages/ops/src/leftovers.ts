import { isAlive, isThisProcess, must, ownerGone, thisOwner, type Owner } from '@appdyno/core';
import type { ServerContext } from './context.js';
import { debugged, holdsHere, letGo } from './debug/held.js';
import { dropFlightFolder } from './timeline/flight.js';
import { flowRecordings } from './flow/shared.js';
import { keptPrefs, prefsBack, prefsHeld } from './data-prefs.js';
import { takeOutMedia } from './media.js';
import { takeDownAll } from './mirror/put-up.js';
import { captures, capturingApp } from './network-capture.js';
import { endPairing, pairingHeld } from './network-connect.js';
import { endCapture } from './network-end.js';
import { endRecording, filming } from './record.js';
import { reportFor } from './report.js';
import { openReports } from './report-state.js';
import type { Session } from './session.js';
import { text, type Op } from './tool.js';
import { restoreConditions, type Whose } from './conditions-change.js';
import { adopt, conditions, settled } from './conditions-kept.js';

/** What was put back on a device, and what could not be. */
export type Taken = { restored: string[]; failed: string[] };

/** One kind of what a session may leave on a device. */
type Leftover = {
  name: string;
  /** Kept on disk by device: one that cannot be read is set aside as a session starts. */
  state?: { setAside(serial: string): string | undefined };
  /** What a session's end ends of it: who holds it now, how it ends, and what is said once it has. */
  ends?: {
    held: (s: Session) => { owner?: Owner | undefined } | undefined;
    end: (ctx: ServerContext, s: Session) => Promise<unknown>;
    done: string;
    /** It runs in this process alone and ends with it: ended where the rest is handed off, and never left behind. */
    inProcess?: true;
  };
};

/** All of them, in the order they are put back and said. */
const LEFTOVERS: Leftover[] = [
  // before all else: an app that stands still answers nothing the others ask
  {
    name: 'debugger',
    state: debugged,
    ends: {
      held: (s) => (holdsHere(s.device.serial) ? { owner: thisOwner('appdyno') } : undefined),
      end: (_, s) => letGo(s.device.serial),
      done: 'debugger off: the app runs on',
      inProcess: true,
    },
  },
  // each change goes back by its own owner, once what runs has ended
  { name: 'conditions', state: conditions },
  { name: 'preferences', state: keptPrefs },
  // what holds a recording of its own goes first: ended by the next line, its page would have no video
  {
    name: 'timeline',
    ends: {
      held: (s) => s.timeline && { owner: s.owner },
      end: (_, s) => must(s.timeline, 'the timeline').finish(),
      done: 'timeline written',
      inProcess: true,
    },
  },
  {
    name: 'flight recorder',
    ends: {
      held: (s) => s.flight && { owner: s.owner },
      end: async (_, s) => {
        await must(s.flight, 'the flight recorder').stop();
        s.keepFlight();
        return true;
      },
      done: 'flight recorder off',
      inProcess: true,
    },
  },
  {
    name: 'recording',
    state: filming,
    ends: {
      held: (s) => filming.read(s.device.serial),
      end: (_, s) => endRecording(s),
      done: 'recording stopped',
    },
  },
  {
    name: 'network',
    state: captures,
    ends: {
      held: (s) => captures.read(s.device.serial),
      end: (_, s) => endCapture(s),
      done: 'network capture stopped',
    },
  },
  // after the capture, whose stop ends it too: one no phone came to, or none that a capture started for
  {
    name: 'phone pairing',
    ends: {
      held: (s) => (pairingHeld(s) ? { owner: s.owner } : undefined),
      end: (_, s) => Promise.resolve(endPairing(s)),
      done: "the phone's pairing with appdyno's proxy ended",
      inProcess: true,
    },
  },
  // after the capture, whose stop lets its own probe go: one left running, as a command line's, keeps its probe
  {
    name: 'held launches',
    ends: {
      held: (s) => s.device.holds?.holder(),
      end: (_, s) => Promise.resolve(s.device.holds?.letGo(capturingApp(s.device.serial)).length),
      done: "probes let go of this tool's launches: a probe stays in its app until the app next starts",
    },
  },
  {
    name: 'media',
    ends: {
      held: (s) => s.device.addedMedia?.holder(),
      end: (_, s) => takeOutMedia(must(s.device.addedMedia, 'the media added')),
      done: 'the photos and videos it added taken out of the library',
    },
  },
  {
    name: 'report',
    state: openReports,
    ends: {
      held: (s) => openReports.read(s.device.serial),
      end: (ctx, s) => reportFor(ctx).close(s),
      done: 'report written',
    },
  },
  // stopped by a session's start once its process has gone, not ended: what it holds can still be saved
  { name: 'flow recording', state: flowRecordings },
];

/**
 * Ends what `whose` takes of what runs on the device, then puts its conditions back. `handedOff`: another process puts
 * back what is kept on disk, once this one has gone, and only what this process holds is ended here.
 */
async function takeBack(
  ctx: ServerContext,
  s: Session,
  whose: Whose,
  handedOff = false,
  gone = false,
): Promise<Taken> {
  const restored: string[] = [];
  const failed: string[] = [];
  // who holds each, read before any of them ends
  const running = LEFTOVERS.flatMap(({ name, ends }) =>
    ends ? [{ name, ...ends, holder: ends.held(s) }] : [],
  );
  for (const { name, holder, end, done, inProcess } of running) {
    if (!holder || !whose(holder.owner) || (handedOff && !inProcess)) continue;
    await end(ctx, s).then(
      (ended) => ended && restored.push(done),
      (e: unknown) => failed.push(`${name}: ${e instanceof Error ? e.message : String(e)}`),
    );
  }
  const none = { restored: [], failed: [] };
  const back = handedOff ? none : await restoreConditions(s, whose, gone);
  const prefs = handedOff ? none : await prefsBack(s, whose);
  return {
    restored: [...restored, ...back.restored, ...prefs.restored],
    failed: [...failed, ...back.failed, ...prefs.failed],
  };
}

/**
 * A session is over: what it left goes back, or what this process alone holds where the rest is handed off. Last, as
 * putting back may need it, a phone is left with nothing of this tool: the process handed to does that once it is done.
 */
export async function endSession(ctx: ServerContext, s: Session, handedOff = false) {
  // a phone of a device service first, as a client may kill this process next: the service wipes it, whatever was set
  const over =
    s.device.cloud &&
    (await s.device.leave?.().then(
      () => undefined,
      (e: unknown) => (e as Error).message,
    ));
  const taken = await takeBack(ctx, s, isThisProcess, handedOff);
  if (over) taken.failed.push(over);
  // the device's record of what went back, off once the device has it on its disk: a device of no record has none
  await settled(s).catch(() => undefined);
  if (handedOff || s.device.cloud || !s.device.leaves || !s.device.leave) return taken;
  await s.device.leave().then(
    (left) => left && taken.restored.push(left),
    (e: unknown) => taken.failed.push(`agent: ${e instanceof Error ? e.message : String(e)}`),
  );
  return taken;
}

/** Each session's end, one after another, and those that are billed all at once beside them: none waits for a device here. */
export async function endSessions(ctx: ServerContext, sessions: Session[], handedOff: string[]) {
  // first of all, as a client may kill its server half a second after its first word
  takeDownAll(ctx);
  const end = async (s: Session) =>
    (await endSession(ctx, s, handedOff.includes(s.device.serial))).failed;
  const billed = Promise.all(sessions.filter((s) => s.device.cloud).map(end));
  billed.catch(() => undefined); // heard below
  const failed: string[] = [];
  for (const s of sessions) if (!s.device.cloud) failed.push(...(await end(s)));
  return [...failed, ...(await billed).flat()];
}

/**
 * Whether this process left on the device what outlives it: a session's start puts that back once it has gone. A phone's
 * agent is that too, as a client may kill its server before the server's end has taken the agent off.
 */
export const leftHere = (s: Session) =>
  // a phone of a device service has only its session, which no other process can end
  !s.device.cloud &&
  (s.device.leaves === true ||
    Object.values(conditions.read(s.device.serial) ?? {}).some((c) => isThisProcess(c.owner)) ||
    prefsHeld(s.device.serial, isThisProcess) ||
    LEFTOVERS.some(({ ends }) => ends && !ends.inProcess && isThisProcess(ends.held(s)?.owner)));

/** A session starts: what a process now dead left goes back, and a file that cannot be read is said. */
export async function sweep(ctx: ServerContext, s: Session): Promise<Taken> {
  const serial = s.device.serial;
  const kept = LEFTOVERS.flatMap(({ name, state }) => {
    const at = state?.setAside(serial);
    return at ? [`${name}: unreadable, kept as ${at}`] : [];
  });
  // what the device itself holds of a process gone, which this Mac's record may not: a device whose record cannot be
  // read starts as it would with none
  await adopt(s).catch(() => undefined);
  const { restored, failed } = await takeBack(ctx, s, ownerGone, false, true);
  // its segments were this Mac's to keep only while a recorder held them: one of this process's other sessions holds
  // them still, as a hub window's goal started one before its Flows pane opened a session of its own
  const recorder = filming.read(serial)?.owner;
  if (!recorder || !isAlive(recorder)) dropFlightFolder(serial);
  const flow = flowRecordings.read(serial);
  // stopped, not removed: what it holds can still be saved
  if (flow?.running && ownerGone(flow.owner)) {
    flowRecordings.write(serial, { ...flow, running: false });
    restored.push('flow recording stopped');
  }
  return { restored, failed: [...kept, ...failed] };
}

/** Each start's put back said: once. */
const told = new WeakSet<Taken>();

/** What the starts of the context's sessions put back or could not and no answer said yet, named where it holds several. */
function untold(ctx: ServerContext) {
  return [...ctx.leftovers].flatMap(([serial, taken]) => {
    if (told.has(taken)) return [];
    told.add(taken);
    const { restored, failed } = taken;
    const name = ctx.holdings.lineName(serial);
    return [
      ...(restored.length > 0
        ? [`restored what an ended session left changed: ${restored.join(', ')}`]
        : []),
      ...failed.map((f) => `could not restore ${f}`),
    ].map((l) => (name ? `${name}: ${l}` : l));
  });
}

/**
 * An op whose answer, or refusal, says what the start of a session in its call put back: once, as the start does it
 * once. Said here, around the whole call, as a recording reads the device before the op itself runs.
 */
export const sayingLeftovers = (ctx: ServerContext, op: Op): Op => ({
  ...op,
  handler: async (args) => {
    try {
      const r = await op.handler(args);
      const lines = untold(ctx);
      return lines.length > 0 ? { ...r, blocks: [...r.blocks, ...text(lines.join('\n'))] } : r;
    } catch (e) {
      const lines = untold(ctx);
      if (lines.length > 0 && e instanceof Error) e.message += `\n${lines.join('\n')}`;
      throw e;
    }
  },
});
