import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { pause } from './call.js';
import { exclusively, isAlive, isThisProcess, Owner, ownerIn, thisOwner } from './owner.js';
import { readState, stateDir, writeState } from './state.js';

/*
 * One host, one rule: a measure has this Mac to itself. A measure holds `measuring.lock`; a functional run keeps a file
 * in `busy/` while it runs, and steps aside before each of its files while another process measures.
 */
const hostDir = () => join(stateDir(), 'host');
const lockFile = () => join(hostDir(), 'measuring.lock');
const busyDir = () => join(hostDir(), 'busy');

/** How often a wait for the host looks again. */
const LOOK_MS = 500;

const who = (o: Owner) => `pid ${o.pid} (${o.tool}) since ${o.since}`;

/** Where `appdyno measure` names its pid to the command it runs: that command's runs and measures are the measure's own. */
export const MEASURE_PID = 'APPDYNO_MEASURE_PID';

/** Whether the lock's owner is this process, or the measure that runs it. */
const ours = (o: Owner | undefined) =>
  isThisProcess(o) || (o !== undefined && String(o.pid) === process.env[MEASURE_PID]);

/** The functional runs of other live processes: a dead one's file is removed by whoever reads it. */
function busyElsewhere(): Owner[] {
  let names: string[];
  try {
    names = readdirSync(busyDir()).filter((f) => f.endsWith('.json'));
  } catch {
    return [];
  }
  return names.flatMap((name) => {
    const file = join(busyDir(), name);
    const o = readState(file, Owner);
    if (!o || isThisProcess(o)) return [];
    if (isAlive(o)) return [o];
    rmSync(file, { force: true });
    return [];
  });
}

/** Who measures, where another live process does, but the measure that runs this one. */
const measuring = () => {
  const o = ownerIn(lockFile());
  return o && !ours(o) ? o : undefined;
};

/** Functional runs this process began, so that each has a file of its own. */
let runs = 0;

/**
 * A functional run on this host, until `end`: its file is written before its first file runs, not while it waits for a
 * device, and before each file `next` steps aside while another process measures, its file away meanwhile, as it runs
 * nothing then.
 */
export function functionalRun(tool: string) {
  const file = join(busyDir(), `${process.pid}-${runs++}.json`);
  const owner = thisOwner(tool);
  return {
    async next(say: (line: string) => void) {
      for (let told = false; ; told = true) {
        // written before it looks: a measure that took the lock meanwhile sees it, and waits for this file's end
        writeState(file, owner);
        const m = measuring();
        if (!m) return;
        rmSync(file, { force: true });
        if (!told) say(`waiting while ${who(m)} measures`);
        await pause(LOOK_MS);
      }
    },
    end: () => rmSync(file, { force: true }),
  };
}

/** A measure that did not run: another process kept this host busy past its wait. Inconclusive, not a failure. */
export class HostBusy extends DeviceError {
  constructor(
    readonly what: string,
    hint = 'measure again once it has ended',
  ) {
    super('TIMEOUT', `inconclusive: host busy, ${what}: nothing was measured`, hint);
    // nothing of the measure began: no touch went out
    this.unsent = true;
  }
}

/** The lock held by another: the wait goes on. */
class Held extends Error {
  constructor(readonly by: Owner) {
    super(`measuring.lock is held by ${who(by)}`);
  }
}

/**
 * `body` with this host to itself: one measure at a time, across processes, and none while another process runs
 * functional files, waited for up to `waitMs`, saying what it waits for. Past that it is refused as inconclusive and
 * measures nothing, as a number read under load is no number to judge. Within a measure of this process's, as a
 * measured flow's own measure step, it has the host already.
 */
export async function measureAlone<T>(
  tool: string,
  waitMs: number,
  say: (line: string) => void,
  body: () => Promise<T>,
): Promise<T> {
  // shortcut: two measures a client sends at once to one server share the host; a lock per call would tell them apart
  if (ours(ownerIn(lockFile()))) return body();
  const end = Date.now() + waitMs;
  let told = '';
  const wait = async (what: string) => {
    if (Date.now() >= end) throw new HostBusy(what);
    if (what !== told) say(`waiting for the host to be quiet: ${(told = what)}`);
    await pause(LOOK_MS);
  };
  for (;;) {
    try {
      return await exclusively(
        lockFile(),
        tool,
        (by) => new Held(by),
        async () => {
          for (let busy = busyElsewhere(); busy.length > 0; busy = busyElsewhere())
            await wait(busy.map((o) => `${who(o)} runs functional files`).join(', '));
          return body();
        },
      );
    } catch (e) {
      if (!(e instanceof Held)) throw e;
      await wait(`${who(e.by)} measures`);
    }
  }
}
