import { copyFileSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { stateDir, type NetworkMark } from '@appdyno/core';
import { harAgain, openHar, redactNetwork, saveHar, type Policy } from '@appdyno/ops';
import type { Marks } from './window-network-marks.js';

export const SAVED = 'HAR saved';
export const NONE_ENDED = 'None of these requests has ended yet';
export const HAR_IS_OPEN = 'That is the file open here. Save under another name';
/** The most requests the op takes by their ids. */
const MOST_NAMED = 200;
export const MANY = `At most ${MOST_NAMED} requests can be saved together. Save HAR… saves all of them`;

/** What a save of `count` requests says, `left` how many of those asked for had not ended. */
const said = (count: number, left: number) =>
  [
    `${SAVED}: ${count} request${count === 1 ? '' : 's'}`,
    ...(left > 0 ? [`Still under way and left out: ${left}`] : []),
  ].join('. ');

/** A file moved, or copied and removed where it goes to another disk, which a rename cannot reach. */
export const moveFile = (from: string, to: string) => {
  try {
    renameSync(from, to);
  } catch {
    copyFileSync(from, to);
    rmSync(from, { force: true });
  }
};

/** Whether two names are of one file, as by a link or in another case. */
const sameFile = (a: string, b: string) => {
  const [x, y] = [a, b].map((f) => statSync(f, { throwIfNoEntry: false }));
  return !!x && !!y && x.ino === y.ino && x.dev === y.dev;
};

/** What a request of a file is marked with, by its id in the capture and its place there. */
type MarkAt = (id: unknown, at: number) => NetworkMark | undefined;
export const byId =
  (marks: Marks): MarkAt =>
  (id) =>
    marks.get(id as number);

/** Where a save goes: the file a person chose, or one on their Desktop by the time it was asked. */
export type SaveTo = { stamp: string; file?: string | undefined };

/** The time a save is asked, as a file's name has it. */
export const stampNow = () => new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');

/**
 * HARs for a person, where they chose in a save panel or on their Desktop by its name of that time, each written beside
 * this Mac's own files first and moved there whole, with what the pane then says.
 */
export function networkSaves(
  policy: Policy,
  answer: (m: Record<string, unknown>) => void,
  /** What a person marked, by the requests' ids in the capture saved: a HAR holds it with each. */
  marks: () => Marks = () => new Map(),
) {
  const clean = (text: string) => redactNetwork(policy, text);
  /** Where the op writes a HAR for a person before it goes where they chose. */
  const madeAt = (stamp: string) => join(stateDir(), 'exports', `appdyno network ${stamp}.har`);

  const place = ({ stamp, file }: SaveTo, from: string, text: string, move: boolean) => {
    const desktop = join(homedir(), 'Desktop');
    const to = file ?? join(desktop, `appdyno network ${stamp}.har`);
    if (!file) mkdirSync(desktop, { recursive: true });
    if (move) moveFile(from, to);
    else copyFileSync(from, to);
    answer({ ok: true, text, file: to });
  };

  /** A HAR of the capture with what was marked of its requests, written again where any was. */
  const marked = async (from: string, stamp: string) => {
    const has = marks();
    if (has.size === 0) return from;
    const { entries, left } = await harAgain(from, undefined, clean, byId(has));
    saveHar(madeAt(stamp), entries, true, left);
    return madeAt(stamp);
  };

  /** What was written of `asked` requests, moved to its place with how many it holds; nothing where it holds none. */
  const some = async (to: SaveTo, made: string, asked: number) => {
    const count = (await openHar(made)).entries.length;
    if (count > 0) {
      place(to, made, said(count, asked - count), true);
      return;
    }
    rmSync(made, { force: true });
    answer({ ok: false, text: NONE_ENDED });
  };

  return {
    madeAt,
    /** A HAR of the whole capture, moved or copied where it goes. */
    deliver: async (to: SaveTo, from: string, text: string, move: boolean) => {
      const made = await marked(from, to.stamp);
      place(to, made, text, move || made !== from);
    },
    /** A HAR the op wrote of `asked` requests of the capture. */
    some: async (to: SaveTo, made: string, asked: number) =>
      some(to, await marked(made, to.stamp), asked),
    /** The requests at some places of a HAR file, in another: all that were asked for, or `asked` where some have none. */
    someOf: async (
      from: string,
      places: readonly number[],
      to: SaveTo,
      asked = places.length,
      markAt: MarkAt = byId(marks()),
    ) => {
      if (to.file !== undefined && sameFile(from, to.file)) {
        answer({ ok: false, text: HAR_IS_OPEN });
        return;
      }
      const made = madeAt(to.stamp);
      const { entries, left } = await harAgain(from, new Set(places), clean, markAt);
      saveHar(made, entries, true, left);
      await some(to, made, asked);
    },
    /** Whether the op can be asked for that many by their ids; said where it cannot. */
    named: (ids: readonly number[]) => {
      if (ids.length <= MOST_NAMED) return true;
      answer({ ok: false, text: MANY });
      return false;
    },
  };
}
