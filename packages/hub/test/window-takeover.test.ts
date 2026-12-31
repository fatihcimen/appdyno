import { mkdtempSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { WindowControl } from '@appdyno/core';
import { handBack, notesOf, takenOver } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { READ_SHOWN_MS, windowTakeover } from '../src/window-takeover.js';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'appdyno-window-taken-'));
  vi.stubEnv('APPDYNO_STATE_DIR', dir);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const opened = () => {
  const told: Record<string, unknown>[] = [];
  const part = windowTakeover(
    'phone',
    () => ({ tell: (m) => void told.push(m) }),
    (said) => (said === 'acme-agent' ? 'Acme Agent' : said),
  );
  const press = (m: Record<string, unknown>) =>
    part.onWindow({ op: 'control', ...m } as WindowControl);
  return { told, part, press };
};

/** What an agent's server does as it puts a note in its answer. */
const readBy = (id: string, by: string) => {
  const notes = join(dir, 'handoff/notes/phone');
  const file = join(notes, `${id}.read.json`);
  renameSync(join(notes, `${id}.json`), file);
  const note = JSON.parse(readFileSync(file, 'utf8')) as object;
  writeFileSync(file, JSON.stringify({ ...note, read: Date.now(), by }));
};

describe('a device taken over in its window', () => {
  it('is the person’s from Take Over to Hand Back, and the window is told each time', () => {
    const { told, press } = opened();
    expect(press({ name: 'takeOver' })).toBe(true);
    expect(takenOver('phone')).toBeDefined();
    expect(told).toEqual([{ op: 'taken', on: true }]);
    expect(press({ name: 'handBack' })).toBe(true);
    expect(takenOver('phone')).toBeUndefined();
    expect(told.at(-1)).toEqual({ op: 'taken', on: false });
    expect(press({ name: 'reconnect' })).toBe(false);
  });

  it('is handed back as its window ends, and only by the window that took it', () => {
    const { part, press } = opened();
    press({ name: 'takeOver' });
    expect(part.end()).toBe(true);
    expect(takenOver('phone')).toBeUndefined();
    // nothing of it is handed back twice
    expect(part.end()).toBe(false);
    // a window that ends without having taken it writes nothing
    opened().part.end();
    expect(readdirSync(join(dir, 'handoff'))).toHaveLength(1);
  });

  it('hears that it was handed back elsewhere, as from its row in the hub', () => {
    const { told, part, press } = opened();
    press({ name: 'takeOver' });
    part.look();
    expect(told).toEqual([{ op: 'taken', on: true }]);
    handBack('phone');
    part.look();
    part.look();
    expect(told).toEqual([
      { op: 'taken', on: true },
      { op: 'taken', on: false },
    ]);
    expect(part.end()).toBe(false);
  });

  it('is said again to a viewer that came up anew, with what still waits for the agent', () => {
    const { told, part, press } = opened();
    part.again();
    expect(told).toEqual([]);
    press({ name: 'takeOver' });
    press({ name: 'tellAgent', text: 'start from the cart' });
    part.look();
    told.length = 0;
    part.again();
    expect(told).toEqual([
      { op: 'taken', on: true },
      { op: 'notes', notes: [expect.objectContaining({ text: 'start from the cart' })] },
    ]);
  });
});

describe('a word for the agent', () => {
  it('waits in the window until an agent reads it, then says who did, and goes', () => {
    const { told, part, press } = opened();
    part.look();
    expect(told).toEqual([]);
    press({ name: 'tellAgent', text: ' This should be\ndisabled ' });
    const [note] = notesOf('phone');
    expect(told).toEqual([
      { op: 'notes', notes: [{ id: note?.id, text: 'This should be disabled', at: note?.at }] },
    ]);
    part.look();
    expect(told).toHaveLength(1);
    // as the client says its own name, which the window has as a person knows it
    readBy(String(note?.id), 'acme-agent');
    part.look();
    expect(told.at(-1)).toEqual({
      op: 'notes',
      notes: [expect.objectContaining({ id: note?.id, by: 'Acme Agent' })],
    });
    vi.advanceTimersByTime(READ_SHOWN_MS - 1);
    part.look();
    expect(told).toHaveLength(2);
    vi.advanceTimersByTime(1);
    part.look();
    expect(told.at(-1)).toEqual({ op: 'notes', notes: [] });
    expect(notesOf('phone')).toEqual([]);
  });

  it('is taken back while it waits, and one with no words is none', () => {
    const { told, press } = opened();
    press({ name: 'tellAgent', text: ' \n ' });
    expect(told).toEqual([]);
    press({ name: 'tellAgent', text: 'never mind' });
    press({ name: 'untellAgent', note: notesOf('phone')[0]?.id });
    expect(told.at(-1)).toEqual({ op: 'notes', notes: [] });
    expect(notesOf('phone')).toEqual([]);
  });

  it('left by a window that closed waits for the next one, for a day', () => {
    const first = opened();
    first.press({ name: 'tellAgent', text: 'look at the total' });
    first.part.end();
    const { told, part } = opened();
    part.look();
    expect(told).toMatchObject([{ op: 'notes', notes: [{ text: 'look at the total' }] }]);
    vi.advanceTimersByTime(24 * 3_600_000);
    part.look();
    expect(told.at(-1)).toEqual({ op: 'notes', notes: [] });
  });
});
