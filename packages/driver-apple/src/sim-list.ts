import { readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/**
 * `simctl list` is a process of about 135 ms of CPU, and a hub at rest with no device asked it 2.6 times a second, from
 * its several lists: a third of a core. One answer serves all who ask while the device set's files stand as they were,
 * as a boot, a shutdown, a new simulator or a deleted one each writes its own; past this it is asked again whatever they
 * say.
 */
const HELD_MS = 10_000;

type Held<T> = { stamp: string; at: number; answer: Promise<T> };
const held = new Map<string, Held<unknown>>();

/** Each simulator's file and the set's, as last written: '' where they cannot be read, which holds nothing. */
export function deviceSetStamp(
  devices = join(homedir(), 'Library/Developer/CoreSimulator/Devices'),
) {
  try {
    const files = [
      'device_set.plist',
      ...readdirSync(devices)
        .filter((name) => !name.includes('.'))
        .map((name) => join(name, 'device.plist')),
    ];
    return files
      .sort()
      .map(
        (file) =>
          `${file}@${String(statSync(join(devices, file), { throwIfNoEntry: false })?.mtimeMs ?? '-')}`,
      )
      .join('\n');
  } catch {
    return '';
  }
}

/** `ask`'s answer, or the one given before it under `key` while `stamp` is unchanged; a failure is never kept. */
export function heldList<T>(
  key: string,
  ask: () => Promise<T>,
  stamp = deviceSetStamp(),
  now = Date.now(),
) {
  const before = held.get(key) as Held<T> | undefined;
  if (before && stamp && before.stamp === stamp && now - before.at < HELD_MS) return before.answer;
  const answer = ask();
  held.set(key, { stamp, at: now, answer });
  answer.catch(() => {
    if (held.get(key)?.answer === answer) held.delete(key);
  });
  return answer;
}
