import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { InputEvent } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actsBeside } from '../src/window-network-acts.js';
import { windowTimeline } from '../src/window-timeline.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-timeline-'));
  process.env.APPDYNO_STATE_DIR = state;
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(state, { recursive: true, force: true });
});

const touch = (p: 0 | 1 | 2, x: number, y: number): InputEvent => ({ kind: 'touch', p, x, y });

function on() {
  const told: Record<string, unknown>[] = [];
  const timeline = windowTimeline(
    new ServerContext(DEFAULT_POLICY, []),
    new FakeDevice(),
    () => ({ tell: (m) => void told.push(m) }),
    actsBeside('emulator-1'),
  );
  return { timeline, told };
}

describe("the timeline under a window's device", () => {
  it('is told each act of a person, with where it touched, as it is done', () => {
    const { timeline, told } = on();
    timeline.input(touch(0, 0.5, 0.25));
    vi.advanceTimersByTime(60);
    timeline.input(touch(2, 0.5, 0.25));
    expect(told).toEqual([
      {
        op: 'timeline',
        mine: [
          {
            id: 1,
            at: expect.any(Number) as number,
            ms: 0,
            said: 'You tapped',
            touched: { x: 0.5, y: 0.25 },
          },
        ],
      },
    ]);
  });

  it('is told of typing as it begins and a few times as it goes on, by one id, never what was typed', () => {
    const { timeline, told } = on();
    for (const s of 'a secret of forty letters, typed at once') {
      timeline.input({ kind: 'text', s });
      vi.advanceTimersByTime(30);
    }
    vi.advanceTimersByTime(1_000);
    const mine = told.flatMap((m) => m.mine as { id: number; ms: number; said: string }[]);
    expect(new Set(mine.map((m) => m.id)).size).toBe(1);
    expect(mine.length).toBeLessThanOrEqual(6);
    expect(mine.at(-1)?.ms).toBe(39 * 30);
    expect(JSON.stringify(told)).not.toContain('secret');
    expect(Object.keys(mine[0] ?? {})).toEqual(['id', 'at', 'ms', 'said']);
  });

  it('tells what went on last before the next act, and nothing once its window closed', () => {
    const { timeline, told } = on();
    timeline.input({ kind: 'text', s: 'a' });
    vi.advanceTimersByTime(40);
    timeline.input({ kind: 'text', s: 'b' });
    timeline.input({ kind: 'button', name: 'home' });
    const said = told.flatMap((m) => m.mine as { said: string; ms: number }[]);
    expect(said.map((m) => [m.said, m.ms])).toEqual([
      ['You typed', 0],
      ['You typed', 40],
      ['You pressed a key', 0],
    ]);
    timeline.input({ kind: 'text', s: 'c' });
    timeline.input({ kind: 'text', s: 'd' });
    timeline.end();
    const before = told.length;
    vi.advanceTimersByTime(5_000);
    expect(told.length).toBe(before);
  });

  it('takes its own showing and hiding, and no other pane’s', () => {
    const { timeline } = on();
    const watch = (pane: string) =>
      timeline.onWindow({ op: 'paneWatch', pane, on: true, level: 'lanes' });
    expect([watch('timeline'), watch('logs')]).toEqual([true, false]);
  });
});
