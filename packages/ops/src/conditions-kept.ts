import { deviceState, isAlive, Owner } from '@appdyno/core';
import { z } from 'zod';
import type { Session } from './session.js';

/** One condition this tool changed: what to put back. */
const Change = z.object({
  was: z.string(),
  app: z.string().optional(),
  owner: Owner.optional(),
  /** What it was set to, where the device does not tell it back: a fixed location. */
  now: z.string().optional(),
  /** What the device read once it was set: one that reads otherwise later was changed since by another hand. */
  set: z.string().optional(),
  /** A CA's common name, which a device's Settings may list it by. */
  ca: z.string().optional(),
  /** When it was written down, in ms: entries read from a device go back newest first, as this Mac's do. */
  at: z.number().optional(),
});
type Change = z.infer<typeof Change>;

/** The conditions this tool changed on a device and what to put back. Survives its process. */
const Changes = z.record(z.string(), Change);
type Changes = z.infer<typeof Changes>;

export const conditions = deviceState('conditions', Changes);

/** A fixed location is written down as a condition, so that it ends as one does: it has nothing to read. */
export const LOCATION = 'location';

const textOf = (c: Change | undefined) => (c ? JSON.stringify(c) : undefined);

/**
 * A change to the record of a device's conditions, each entry it adds, changes or takes off written on the device too,
 * where the device keeps a record: what the device does not take stays in this Mac's record alone. A new entry is dated.
 * `settle`: what it takes off was put back, by a setting the device may write to its disk late.
 */
export async function keep(
  s: Session,
  change: (now: Changes | undefined) => Changes | undefined,
  settle = false,
) {
  let before: Changes = {};
  const after =
    conditions.update(s.device.serial, (now) => {
      before = now ?? {};
      const next = change(now);
      if (!next) return next;
      const at = Date.now();
      return Object.fromEntries(
        Object.entries(next).map(([name, c]) => [name, before[name] || c.at ? c : { ...c, at }]),
      );
    }) ?? {};
  const record = s.device.settings.record;
  if (!record) return;
  for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const text = textOf(after[name]);
    // the device's copy is the Mac's second: a device that does not take it changes nothing here
    if (text !== textOf(before[name]))
      await record.write(name, text, settle).catch(() => undefined);
  }
}

/** An entry as the device keeps it, or none where it is not one. */
function entryOf(text: string) {
  try {
    return Change.parse(JSON.parse(text));
  } catch {
    return undefined;
  }
}

/**
 * What the device's own record holds and this Mac's does not, written down here in the order it was changed: a process
 * of another state folder changed it, or one whose record went, and that process has gone. One that still runs puts its
 * own back; one of no process, a command line's, stays until restore as it would here.
 */
export async function adopt(s: Session) {
  const record = s.device.settings.record;
  if (!record) return;
  const held = await record.read().catch((): Record<string, string> => ({}));
  const found = Object.entries(held)
    .flatMap(([name, text]) => {
      const c = entryOf(text);
      return c && !(c.owner && isAlive(c.owner)) ? [[name, c] as const] : [];
    })
    .sort(([, a], [, b]) => (a.at ?? 0) - (b.at ?? 0));
  if (found.length === 0) return;
  conditions.update(s.device.serial, (now = {}) => ({
    ...Object.fromEntries(found.filter(([name]) => !now[name])),
    ...now,
  }));
}

/** Once what the device's record takes off after the settings put back reach its disk is off: none, a device with none. */
export async function settled(s: Session) {
  await s.device.settings.record?.settled?.();
}
