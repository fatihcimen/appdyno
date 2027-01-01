import { randomBytes } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  deviceStateFile,
  isAlive,
  ownerIn,
  pause,
  stateDir,
  thisOwner,
  type MirrorStatus,
} from '@appdyno/core';

/** A mirror's parent, as other processes find it: no socket, one file per device. */
export type MirrorFile = {
  pid: number;
  /** A pid alone may be some later process's. */
  started: string;
  session: string;
  serial: string;
  status: MirrorStatus;
  /** A hub keeps it ready out of sight: what asks for the device finds it, and a list of windows leaves it out. */
  kept?: boolean;
  /** It stands in the hub's window, whose process has other devices in it too. */
  hub?: boolean;
  /** It only writes a movie, and has no window. */
  records?: boolean;
};

const fileOf = (serial: string) => deviceStateFile('mirror', serial);

/** This process, as the file of a device it mirrors says it, a new session each time. */
export function thisMirror(serial: string) {
  const { pid, started, startedUtc } = thisOwner('mirror');
  return { pid, started, startedUtc, session: randomBytes(4).toString('hex'), serial };
}
const logOf = (serial: string) => `${fileOf(serial)}.log`;

export const mirrorLog = logOf;

/**
 * Asks a mirror's parent to bring its window forward. Not SIGUSR1, which Node takes as a request to open a
 * debugger's port; a parent has its handler before its file exists, so this signal never finds it without one.
 */
export const FOCUS_SIGNAL = 'SIGUSR2';

/** Where a process that asks a window forward names the device: a hub's window holds several, kept out of sight. */
const focusFileOf = (serial: string) => deviceStateFile('mirror-focus', serial);
/** An ask that old was another's, whose window never took it. */
const FOCUS_MS = 5_000;

/** `show`: to come forward with the device; `give`: to let go of it, for another hub's window to show. */
type FocusAsk = 'show' | 'give';

function ask(window: MirrorFile, what: FocusAsk) {
  writeWhole(focusFileOf(window.serial), { at: Date.now(), ...(what === 'give' && { what }) });
  process.kill(window.pid, FOCUS_SIGNAL);
}

/** The live window of a device asked to come forward, by its device's name and the signal its parent hears. */
export const bringForward = (window: MirrorFile) => ask(window, 'show');

/** What this device's window was asked lately, if anything: once, as the ask is taken. */
export function focusAsked(serial: string): FocusAsk | undefined {
  const file = focusFileOf(serial);
  let asked: { at: number; what?: FocusAsk };
  try {
    asked = JSON.parse(readFileSync(file, 'utf8')) as { at: number; what?: FocusAsk };
  } catch {
    return undefined;
  }
  rmSync(file, { force: true });
  return Date.now() - asked.at < FOCUS_MS ? (asked.what ?? 'show') : undefined;
}

/** How long a hub has to end the stream of a device it is asked for: an iPhone's takes the longest. */
const GIVE_MS = 3_000;
const GIVE_LOOK_MS = 50;

/**
 * Asks the hub that keeps a device out of sight to let go of it, for the window a person chose it in, and waits until
 * it has: false where it keeps the device, as one with a capture on it.
 */
export async function handedOver(kept: MirrorFile, waitMs = GIVE_MS): Promise<boolean> {
  const end = Date.now() + waitMs;
  ask(kept, 'give');
  while (liveMirror(kept.serial)) {
    if (Date.now() >= end) return false;
    await pause(GIVE_LOOK_MS);
  }
  return true;
}

/** Whole or not at all: a reader never sees half. */
export function writeWhole(to: string, data: unknown) {
  mkdirSync(dirname(to), { recursive: true, mode: 0o700 });
  const tmp = `${to}.${randomBytes(4).toString('hex')}`;
  writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
  renameSync(tmp, to);
}

export const writeMirrorFile = (file: MirrorFile) => writeWhole(fileOf(file.serial), file);

export const removeMirrorFile = (serial: string) => rmSync(fileOf(serial), { force: true });

function read(path: string): MirrorFile | undefined {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as MirrorFile;
  } catch {
    return undefined;
  }
}

/** The live parent of this device's mirror; a dead one's file is no mirror, and is removed. */
export function liveMirror(serial: string): MirrorFile | undefined {
  const f = read(fileOf(serial));
  if (!f) return undefined;
  if (isAlive(f)) return f;
  removeMirrorFile(serial);
  return undefined;
}

/** The live mirror of this device that streams: one its own window paused for a measure streams nothing. */
export function streamingMirror(serial: string): MirrorFile | undefined {
  const f = liveMirror(serial);
  return f?.status.state === 'paused' ? undefined : f;
}

/** Where a measure asks the window another process streams a device in to stop its stream. */
const pauseFileOf = (serial: string) => deviceStateFile('mirror-pause', serial);
/** How long a measure waits for that window to stop: past it, it measures beside the stream, as its noise says. */
const PAUSE_WAIT_MS = 3_000;
const PAUSE_LOOK_MS = 100;

/** The live process whose measure asks this device's window to stop its stream: none where none asks. */
export const pauseAsked = (serial: string) => ownerIn(pauseFileOf(serial));

/**
 * `body` with the window another process streams this device in stopped, as that window stops its stream for a measure
 * of its own: asked by a file the window looks at, and waited for until the window's file says paused, `waitMs` at
 * most. The window streams again once `body` has ended or this process has gone.
 */
export async function windowPaused<T>(
  serial: string,
  body: () => Promise<T>,
  waitMs = PAUSE_WAIT_MS,
): Promise<T> {
  const window = streamingMirror(serial);
  // a window of this process stops its stream for its own measure, and is asked nothing here
  if (!window || window.pid === process.pid) return body();
  const file = pauseFileOf(serial);
  writeWhole(file, thisOwner('measure'));
  try {
    const end = Date.now() + waitMs;
    while (streamingMirror(serial) && Date.now() < end) await pause(PAUSE_LOOK_MS);
    return await body();
  } finally {
    rmSync(file, { force: true });
  }
}

/** Every live mirror on this Mac that a person sees: a hub's devices kept ready out of sight are not listed. */
export function liveMirrors(): MirrorFile[] {
  const dir = join(stateDir(), 'mirror');
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  return names
    .filter((n) => n.endsWith('.json'))
    .flatMap((n) => {
      const f = read(join(dir, n));
      return f && !f.kept && liveMirror(f.serial) ? [f] : [];
    });
}
