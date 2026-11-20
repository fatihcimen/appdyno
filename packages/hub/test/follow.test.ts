import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deviceStateFile, startOf } from '@appdyno/core';
import {
  appendActivity,
  askInApp,
  DEFAULT_POLICY,
  removeMirrorFile,
  ServerContext,
  windowPaused,
  writeMirrorFile,
} from '@appdyno/ops';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { answerOf, followDevice, NOTICE_SHOWN_MS, pausedWhenAsked } from '../src/follow.js';

const dir = mkdtempSync(join(tmpdir(), 'appdyno-follow-'));
const before = process.env.APPDYNO_STATE_DIR;
const activityFile = () => join(dir, 'activity/guarded.jsonl');

beforeAll(() => {
  process.env.APPDYNO_STATE_DIR = dir;
});

afterAll(() => {
  if (before === undefined) delete process.env.APPDYNO_STATE_DIR;
  else process.env.APPDYNO_STATE_DIR = before;
  rmSync(dir, { recursive: true, force: true });
});

describe('what a window is told', () => {
  it("stops its stream while another process's measure asks, and streams again once it does not", async () => {
    const serial = 'asked-to-pause';
    const stream = { paused: 0, resumed: 0 };
    const look = pausedWhenAsked(serial, {
      pause: () => {
        stream.paused++;
        return Promise.resolve();
      },
      resume: () => {
        stream.resumed++;
      },
    });
    // the window, as another process's measure finds it
    writeMirrorFile({
      pid: process.ppid,
      started: startOf(process.ppid),
      session: 's',
      serial,
      status: { state: 'live', since: 0, inputDropped: 0, inputFailed: 0 },
    });
    try {
      await windowPaused(
        serial,
        () => {
          look();
          look();
          return Promise.resolve();
        },
        0,
      );
      expect(stream).toEqual({ paused: 1, resumed: 0 });
      look();
      expect(stream).toEqual({ paused: 1, resumed: 1 });
      // an asker that has gone, its file left behind, asks nothing
      const file = deviceStateFile('mirror-pause', serial);
      writeFileSync(
        file,
        JSON.stringify({ pid: process.ppid, started: 'long ago', tool: 'measure', since: '' }),
      );
      look();
      expect(stream).toEqual({ paused: 1, resumed: 1 });
      rmSync(file);
    } finally {
      removeMirrorFile(serial);
    }
  });

  it('names the client that drives, as a person knows it', async () => {
    vi.useFakeTimers();
    try {
      rmSync(activityFile(), { force: true });
      const seen: Record<string, unknown>[] = [];
      const off = followDevice('guarded', { tell: (m) => seen.push(m) });
      appendActivity('guarded', {
        at: Date.now(),
        tool: 'tap_screen',
        ms: 3,
        ok: true,
        args: {},
        client: 'said by name',
      });
      await vi.advanceTimersByTimeAsync(300);
      expect(seen[0]).toEqual({
        op: 'agent',
        driving: true,
        tool: 'tap_screen',
        client: 'said by name',
      });
      off();
    } finally {
      vi.useRealTimers();
    }
  });

  it('marks that an agent is driving while calls come, and for 2 s after', async () => {
    vi.useFakeTimers();
    try {
      rmSync(activityFile(), { force: true });
      const told: Record<string, unknown>[] = [];
      const off = followDevice('guarded', { tell: (m) => told.push(m) });
      await vi.advanceTimersByTimeAsync(500);
      expect(told).toEqual([]);
      appendActivity('guarded', { at: Date.now(), tool: 'tap_screen', ms: 3, ok: true, args: {} });
      await vi.advanceTimersByTimeAsync(300);
      expect(told[0]).toEqual({ op: 'agent', driving: true, tool: 'tap_screen' });
      expect(told[1]).toMatchObject({
        op: 'activity',
        tool: 'tap_screen',
        ms: 3,
        ok: true,
        args: '{}',
      });
      await vi.advanceTimersByTimeAsync(1_500);
      expect(told.filter((m) => m.driving === false)).toEqual([]);
      await vi.advanceTimersByTimeAsync(600);
      expect(told.at(-1)).toEqual({ op: 'agent', driving: false });
      off();
    } finally {
      vi.useRealTimers();
    }
  });

  it('hands on each call an agent made, for what the window lists to follow it', async () => {
    vi.useFakeTimers();
    try {
      rmSync(activityFile(), { force: true });
      const heard: unknown[] = [];
      const off = followDevice('guarded', { tell: () => undefined }, undefined, (l) =>
        heard.push(l.args),
      );
      appendActivity('guarded', {
        at: Date.now(),
        tool: 'app',
        ms: 3,
        ok: true,
        args: { action: 'install' },
      });
      await vi.advanceTimersByTimeAsync(300);
      expect(heard).toEqual([{ action: 'install' }]);
      off();
    } finally {
      vi.useRealTimers();
    }
  });

  it('puts up a request for a person once, and takes it down when it ends', async () => {
    vi.useFakeTimers();
    try {
      const file = join(dir, 'handoff/guarded.json');
      rmSync(file, { force: true });
      const told: Record<string, unknown>[] = [];
      const off = followDevice('guarded', { tell: (m) => told.push(m) });
      mkdirSync(join(dir, 'handoff'), { recursive: true });
      writeFileSync(file, JSON.stringify({ id: 'r1', reason: 'Face ID' }));
      await vi.advanceTimersByTimeAsync(600);
      expect(told.filter((m) => m.op === 'banner')).toEqual([
        { op: 'banner', id: 'r1', text: 'Face ID', needsDone: true, sound: true },
      ]);
      rmSync(file);
      await vi.advanceTimersByTimeAsync(300);
      expect(told.at(-1)).toEqual({ op: 'banner' });
      off();
    } finally {
      vi.useRealTimers();
    }
  });

  it('puts up the request of a server run --silent with no sound', async () => {
    vi.useFakeTimers();
    try {
      const file = join(dir, 'handoff/guarded.json');
      const told: Record<string, unknown>[] = [];
      const off = followDevice('guarded', { tell: (m) => told.push(m) });
      mkdirSync(join(dir, 'handoff'), { recursive: true });
      writeFileSync(file, JSON.stringify({ id: 'r2', reason: 'Face ID', silent: true }));
      await vi.advanceTimersByTimeAsync(600);
      expect(told.filter((m) => m.op === 'banner')).toEqual([
        { op: 'banner', id: 'r2', text: 'Face ID', needsDone: true, sound: false },
      ]);
      rmSync(file);
      off();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the app's question and a device that waits for a person", () => {
  const write = (name: string, value: object) => {
    mkdirSync(join(dir, 'handoff'), { recursive: true });
    writeFileSync(join(dir, 'handoff', name), JSON.stringify(value));
  };

  it('puts up the question in its parts once, with no sound on a server run --silent, and ends it when it goes', async () => {
    vi.useFakeTimers();
    try {
      const told: Record<string, unknown>[] = [];
      const off = followDevice('guarded', { tell: (m) => told.push(m) });
      const asked = {
        id: 'q1',
        device: 'Fake Phone (guarded)',
        name: 'manage_app clear',
        doing: 'Clear the data of dev.app',
        lost: 'All it keeps there is lost for good',
        client: 'Test Client',
      };
      write('guarded.approval.json', { ...asked, silent: true });
      await vi.advanceTimersByTimeAsync(600);
      expect(told.filter((m) => m.op === 'approval')).toEqual([
        { op: 'approval', ...asked, sound: false },
      ]);
      rmSync(join(dir, 'handoff', 'guarded.approval.json'));
      await vi.advanceTimersByTimeAsync(300);
      expect(told.at(-1)).toEqual({ op: 'approval' });
      off();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the device waiting a while after it was last seen so, and goes for good under a request for a person', async () => {
    vi.useFakeTimers();
    try {
      const told: Record<string, unknown>[] = [];
      const off = followDevice('guarded', { tell: (m) => told.push(m) });
      const banners = () => told.filter((m) => m.op === 'banner');
      write('guarded.notice.json', { id: 'n1', what: 'Face ID', seen: Date.now() });
      await vi.advanceTimersByTimeAsync(600);
      expect(banners()).toEqual([
        { op: 'banner', id: 'n1', text: 'Waits for Face ID', sound: true },
      ]);
      await vi.advanceTimersByTimeAsync(NOTICE_SHOWN_MS);
      expect(banners().at(-1)).toEqual({ op: 'banner' });
      // seen again, as a read does while it stands, and then asked of the person by ask_person
      write('guarded.notice.json', { id: 'n1', what: 'Face ID', seen: Date.now() });
      await vi.advanceTimersByTimeAsync(300);
      expect(banners().at(-1)).toMatchObject({ id: 'n1' });
      write('guarded.json', { id: 'r3', reason: 'Face ID' });
      await vi.advanceTimersByTimeAsync(300);
      expect(banners().at(-1)).toMatchObject({ id: 'r3', needsDone: true });
      // the person said done: the notice, theirs to answer as the request was, does not sound again
      rmSync(join(dir, 'handoff', 'guarded.json'));
      await vi.advanceTimersByTimeAsync(NOTICE_SHOWN_MS);
      expect(banners().slice(-2)).toEqual([
        expect.objectContaining({ id: 'r3' }),
        { op: 'banner' },
      ]);
      off();
    } finally {
      vi.useRealTimers();
    }
  });

  it("takes the window's Allow Once or Deny to the question it answers", async () => {
    const ctx = new ServerContext(DEFAULT_POLICY, []);
    writeMirrorFile({
      pid: process.pid,
      started: startOf(process.pid),
      session: 's',
      serial: 'answered',
      status: { state: 'live', since: 1, inputDropped: 0, inputFailed: 0 },
    });
    const ask = askInApp(ctx);
    const about = { serial: 'answered', device: 'd', name: 'n', doing: 'Do it', lost: 'All' };
    const window = (allow: boolean) =>
      followDevice('answered', {
        tell: (m) => {
          if (m.op === 'approval' && typeof m.id === 'string') answerOf('answered')(m.id, allow);
        },
      });
    try {
      let off = window(true);
      await expect(ask('q', about)).resolves.toBe(true);
      off();
      off = window(false);
      await expect(ask('q', about)).resolves.toBe(false);
      off();
    } finally {
      removeMirrorFile('answered');
    }
  });
});
