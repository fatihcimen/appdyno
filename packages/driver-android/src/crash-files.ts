import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { must, stateDir } from '@appdyno/core';
import { literal } from './adb.js';

/** What the system kept of one crash: its exit, its entry in the dropbox, or both. */
export type CrashRecord = { at: string; time: number; pid?: string; text: string };
type Of = { app: string; serial: string };

/** One app's crashes kept on this Mac from one device. */
export const FILES_KEPT = 20;

/**
 * An exit and the dropbox entry of its crash are stamped within this, as are a crash's file and the crash: the one to
 * the millisecond, the other to the second and a moment later.
 */
export const SAME_MS = 5_000;

/** A stamp of the system's, its local time read in this Mac's zone: `stampsAhead` says how far off that puts it. */
export const stampTime = (at: string) => new Date(at.replace(' ', 'T')).getTime();

/** What the name of each of an app's files from a device begins with, its serial with no `:` of an address. */
const headOf = ({ app, serial }: Of) => `${app}-${serial.replace(/[^\w.-]/g, '_')}-`;
const STAMP = String.raw`(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d(?:\.\d+)?)`;

/** The files of an app's crashes from a device, each by the time and the process in its name. */
function crashesIn(names: string[], of: Of) {
  const named = new RegExp(`^${literal(headOf(of))}${STAMP}(?:-(\\d+))?(\\.symbolicated)?\\.txt$`);
  return names.flatMap((name) => {
    const [, day, h, m, s, pid, symbolicated] = named.exec(name) ?? [];
    if (!day) return [];
    const at = `${day} ${must(h, 'an hour')}:${must(m, 'a minute')}:${must(s, 'a second')}`;
    return [{ name, at, time: stampTime(at), pid, symbolicated: !!symbolicated }];
  });
}

/**
 * Past the newest `FILES_KEPT` crashes of the app on the device, their files go, but for those in `listed`: a device
 * whose clock went back crashes before them. The files of a version before 1.8.0 go in their turn, each a read's with
 * every crash the device held, megabytes of them.
 */
export async function keepNewestFiles(dir: string, of: Of, listed: string[]) {
  const names = await readdir(dir);
  const reads = new RegExp(`^${literal(of.app)}-(\\d+)(?:-\\d+\\.symbolicated)?\\.txt$`);
  const files = [
    ...crashesIn(names, of).map(({ name, time }) => ({ name, time })),
    ...names.flatMap((name) => {
      const ms = reads.exec(name)?.[1];
      return ms ? [{ name, time: Number(ms) }] : [];
    }),
  ];
  const newest = new Set(
    [...new Set(files.map((f) => f.time))].sort((a, b) => b - a).slice(0, FILES_KEPT),
  );
  const inUse = new Set(listed.map((f) => f.replace(/\.txt$/, '')));
  await Promise.all(
    files
      .filter((f) => !newest.has(f.time))
      .map((f) => join(dir, f.name))
      .filter((f) => !inUse.has(f.replace(/(?:\.symbolicated)?\.txt$/, '')))
      .map((f) => rm(f, { force: true })),
  );
}

/**
 * The file of each crash, which holds that crash alone. It is made once: a crash is told by its process and its time,
 * so a later look finds its file, and writes it again only where the system says more than it did, as a stack comes a
 * moment after its exit. Shortcut: an old Android's entries name no process, and two of an app's that crash in the same
 * second share a file there.
 */
export async function crashFiles(of: Of, crashes: CrashRecord[]): Promise<string[]> {
  const dir = join(stateDir(), 'crashes');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const held = crashesIn(await readdir(dir), of).filter((f) => !f.symbolicated);
  const files: string[] = [];
  for (const { at, time, pid, text } of crashes) {
    const there = held.find(
      (f) => f.pid === pid && (pid ? Math.abs(f.time - time) < SAME_MS : f.at === at),
    );
    const stamp = at.replace(' ', 'T').replaceAll(':', '-');
    const file = join(dir, there?.name ?? `${headOf(of)}${stamp}${pid ? `-${pid}` : ''}.txt`);
    const bytes = await stat(file).then(
      (s) => s.size,
      () => 0,
    );
    if (bytes < Buffer.byteLength(text)) await writeFile(file, text, { mode: 0o600 });
    files.push(file);
  }
  // a file that cannot go leaves the read as it was
  await keepNewestFiles(dir, of, files).catch(() => undefined);
  return files;
}
