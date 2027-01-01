import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureFolder, readCaptured, writeControl, type NetworkSource } from '@appdyno/core';
import { captures, WINDOW } from '@appdyno/ops';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logMark, pace } from '../src/window-network-pace.js';
import { opened } from './network-running.js';
import { setup } from './window-setup.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-live-'));
  process.env.APPDYNO_STATE_DIR = state;
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(state, { recursive: true, force: true });
});

/** Waits for files to be read, with the pane's own clock left where it stands, as `vi.waitFor` would move it on. */
async function until(so: () => boolean) {
  for (let i = 0; i < 400 && !so(); i++) await new Promise((r) => setTimeout(r, 10));
}

/** What a pace reads, each time taking `takes` ms, of a capture whose mark a test moves. */
function paced(takes = 0) {
  const at = { mark: 'a', reads: 0 };
  const looks = pace(
    () => {
      at.reads++;
      vi.advanceTimersByTime(takes);
      return Promise.resolve();
    },
    () => at.mark,
  );
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  return { at, looks, pass };
}

describe('how often a capture is read while its pane shows', () => {
  it('reads it as soon as its log grew, and no more than every 3 s while it did not', async () => {
    const { at, looks, pass } = paced();
    looks.begin();
    await pass(2_750);
    expect(at.reads).toBe(0);
    at.mark = 'b';
    await pass(250);
    expect(at.reads).toBe(1);
    await pass(2_750);
    expect(at.reads).toBe(1);
    await pass(250);
    expect(at.reads).toBe(2);
    looks.quiet();
    at.mark = 'c';
    await pass(10_000);
    expect(at.reads).toBe(2);
  });

  it('rests nine times as long as a read took, so that a long list costs a tenth of the time at most', async () => {
    const { at, looks, pass } = paced(200);
    looks.begin();
    at.mark = 'b';
    await pass(250);
    expect(at.reads).toBe(1);
    at.mark = 'c';
    await pass(1_500);
    expect(at.reads).toBe(1);
    await pass(500);
    expect(at.reads).toBe(2);
  });

  it('is not held back by a capture that has no log to look at', async () => {
    const { at, looks, pass } = paced();
    Object.assign(at, { mark: undefined });
    looks.begin();
    await pass(9_000);
    expect(at.reads).toBe(3);
  });

  it("marks a capture by its log and by what it is told, as a rule an agent sets is the list's too", () => {
    const { dir, log } = captureFolder();
    const c = { via: 'proxy' as const, since: 0, handle: { dir, log } };
    const none = logMark(c);
    writeFileSync(log, '{}\n');
    const one = logMark(c);
    expect(one).not.toBe(none);
    expect(logMark(c)).toBe(one);
    writeControl(dir, { bodies: true, rules: [] });
    expect(logMark(c)).not.toBe(one);
    expect(logMark({ via: 'dart', since: 0, handle: { app: 'dev.app' } })).toBeUndefined();
  });
});

describe('the Network pane as requests come', () => {
  /** A pane on a simulator's probe whose log a test writes, with what its device was asked beside the log. */
  function live() {
    const t = setup(new FakeDevice());
    const { dir, log } = captureFolder();
    writeControl(dir, { bodies: false, rules: [] });
    const line = (x: object) => appendFileSync(log, `${JSON.stringify(x)}\n`);
    const ended = (n: number) =>
      line({ at: 1_000 + n, method: 'GET', url: `https://a.test/${n}`, status: 200, ms: 3 });
    ended(0);
    const asked = { device: 0, bare: 0, lacks: undefined as string | undefined };
    const source: NetworkSource = {
      paths: () => Promise.resolve([{ via: 'probe', sees: 'the requests' }]),
      start: (via) => Promise.resolve({ via }),
      read: async (h, bare) => {
        const { entries } = await readCaptured(h);
        asked[bare ? 'bare' : 'device']++;
        const { lacks } = asked;
        return { entries, ...(!bare && lacks && { lacks, note: lacks }) };
      },
      stop: () => Promise.resolve({ entries: [] }),
      control: () => undefined,
    };
    Object.assign(t.device, { network: source });
    captures.write(t.device.serial, {
      via: 'probe',
      since: Date.now(),
      handle: { via: 'probe', app: 'dev.app', dir, log },
    });
    const p = opened(t);
    const urls = () => ((p.list().entries ?? []) as { url?: string }[]).map((e) => e.url);
    return { ...p, serial: t.device.serial, ended, asked, urls };
  }

  it('reads a capture that runs for the timeline too, and looks for no way to capture for it', async () => {
    const p = live();
    const timeline = (on: boolean) =>
      p.network.onWindow({ op: 'paneWatch', pane: 'timeline', on, level: 'line' });
    expect(timeline(true)).toBe(false);
    await until(() => p.urls().length === 1);
    p.ended(1);
    await vi.advanceTimersByTimeAsync(250);
    await until(() => p.urls().length === 2);
    expect(p.urls()).toHaveLength(2);
    // the pane came and went: the timeline still has what comes
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    await until(() => p.asked.device === 2);
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: false });
    await new Promise((r) => setTimeout(r, 50));
    p.ended(2);
    await vi.advanceTimersByTimeAsync(3_000);
    await until(() => p.urls().length === 3);
    expect(p.urls()).toHaveLength(3);
    timeline(false);
    p.ended(3);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(p.urls()).toHaveLength(3);
  });

  it('has the timeline hear of a capture an agent starts later, and says nothing while none runs', async () => {
    const p = live();
    const running = captures.read(p.serial);
    captures.remove(p.serial);
    p.network.onWindow({ op: 'paneWatch', pane: 'timeline', on: true, level: 'line' });
    await vi.advanceTimersByTimeAsync(4_000);
    expect(p.last()).toEqual({});
    if (running) captures.write(p.serial, running);
    const line = { at: Date.now(), ms: 5, ok: true, client: 'Acme Agent' };
    p.network.heard({ ...line, tool: 'capture_network', args: { action: 'start' } });
    await vi.advanceTimersByTimeAsync(250);
    await until(() => p.urls().length === 1);
    expect(p.urls()).toEqual(['https://a.test/0']);
  });

  it('reads nothing anew for a read of the capture, which its own reads are heard as', async () => {
    const p = live();
    p.network.onWindow({ op: 'paneWatch', pane: 'timeline', on: true, level: 'line' });
    await until(() => p.urls().length === 1);
    const read = p.asked.device + p.asked.bare;
    for (const client of [WINDOW, 'Acme Agent'])
      p.network.heard({
        at: Date.now(),
        ms: 5,
        ok: true,
        client,
        tool: 'capture_network',
        args: { action: 'read' },
      });
    await vi.advanceTimersByTimeAsync(500);
    await new Promise((r) => setTimeout(r, 50));
    expect(p.asked.device + p.asked.bare).toBe(read);
  });

  it('lists a request within a quarter of a second of its end, and asks its device nothing for it', async () => {
    const p = live();
    p.asked.lacks = 'dev.app runs as a process the probe is not in';
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    await until(() => p.urls().length === 1);
    const { device } = p.asked;
    p.ended(1);
    await vi.advanceTimersByTimeAsync(250);
    await until(() => p.urls().length === 2);
    expect(p.urls()).toEqual(['https://a.test/0', 'https://a.test/1']);
    expect(p.asked.device).toBe(device);
    // what the device said a moment before still stands
    expect(p.list()).toMatchObject({ note: 'dev.app runs as a process in-app capture is not in' });
    // and it is asked again once that is 3 s old
    await vi.advanceTimersByTimeAsync(3_000);
    await until(() => p.asked.device > device);
    expect(p.asked.device).toBe(device + 1);
    await p.network.end();
  });
});
