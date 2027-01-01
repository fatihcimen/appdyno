import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deviceStateFile, type MirrorStatus, RECORDS_ALREADY, startOf } from '@appdyno/core';
import {
  liveMirror,
  movieAsked,
  movieInWindow,
  removeMirrorFile,
  writeMirrorFile,
} from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { movieWhenAsked } from '../src/movie-asked.js';
import type { MovieEnd } from '../src/window-movie.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-state-')));
});
const timers = new Set<NodeJS.Timeout>();
afterEach(() => {
  for (const t of timers) clearInterval(t);
  timers.clear();
  vi.unstubAllEnvs();
});

const LIVE = {
  state: 'live',
  since: 0,
  inputDropped: 0,
  inputFailed: 0,
} as unknown as MirrorStatus;

/** A window of another process that streams `serial`, which looks at what it is asked for, as `followDevice` has it look. */
function windowOf(serial: string, { live = true, status = LIVE } = {}) {
  writeMirrorFile({
    pid: process.ppid,
    started: startOf(process.ppid),
    session: 's',
    serial,
    status,
  });
  const files: string[] = [];
  let itself: ((end: MovieEnd) => void) | undefined;
  const stopped = vi.fn(() => Promise.resolve<MovieEnd>({ kept: true, what: '12 frames' }));
  const movieTo = vi.fn((file: string, ended?: (end: MovieEnd) => void) => {
    files.push(file);
    itself = ended;
    return Promise.resolve(stopped);
  });
  const stands = { live };
  const look = movieWhenAsked(serial, () => stands.live, movieTo);
  timers.add(setInterval(look, 10));
  const window = liveMirror(serial);
  if (!window) throw new Error('no window');
  return { window, files, stands, movieTo, stopped, ends: (end: MovieEnd) => itself?.(end) };
}

describe("a movie by the window that has a phone's one stream", () => {
  it('is begun once as another process asks, and ended as it asks no more', async () => {
    const w = windowOf('phone');
    const movie = await movieInWindow(w.window, '/tmp/a.mp4');
    expect(movieAsked('phone')).toBe('/tmp/a.mp4');
    await new Promise((r) => setTimeout(r, 50));
    expect(w.files).toEqual(['/tmp/a.mp4']);
    expect(w.stopped).not.toHaveBeenCalled();
    await expect(movie.stop()).resolves.toEqual({ kept: true, what: '12 frames' });
    expect(w.stopped).toHaveBeenCalledOnce();
    expect(movieAsked('phone')).toBeUndefined();
    // the next one is a new one
    const next = await movieInWindow(w.window, '/tmp/b.mp4');
    await next.stop();
    expect(w.files).toEqual(['/tmp/a.mp4', '/tmp/b.mp4']);
  });

  it('is over as the window ended it, with why', async () => {
    const w = windowOf('phone');
    const movie = await movieInWindow(w.window, '/tmp/a.mp4');
    w.ends({ kept: true, what: '90 frames in 3.0 s', why: 'the stream ended' });
    const end = { kept: true, what: '90 frames in 3.0 s', why: 'the stream ended' };
    await expect(movie.over).resolves.toMatchObject(end);
    await expect(movie.stop()).resolves.toMatchObject(end);
    expect(w.stopped).not.toHaveBeenCalled();
  });

  it('ends with the process that asked for it', async () => {
    const w = windowOf('phone');
    await movieInWindow(w.window, '/tmp/a.mp4');
    writeFileSync(
      deviceStateFile('mirror-movie', 'phone'),
      JSON.stringify({
        pid: process.ppid,
        started: 'long ago',
        tool: 'movie',
        since: 'then',
        file: '/tmp/a.mp4',
      }),
    );
    await vi.waitFor(() => expect(w.stopped).toHaveBeenCalledOnce());
  });

  it('waits for the picture, and says what the window shows where none comes', async () => {
    const w = windowOf('phone', { live: false });
    setTimeout(() => (w.stands.live = true), 60);
    await (await movieInWindow(w.window, '/tmp/a.mp4')).stop();
    const waiting = { state: 'waiting', need: 'asleep' } as unknown as MirrorStatus;
    const dark = windowOf('dark', { live: false, status: waiting });
    await expect(movieInWindow(dark.window, '/tmp/b.mp4', 60)).rejects.toThrow(
      /made none: it shows no picture now \(waiting\)/,
    );
    // nothing is begun once no one asks any more
    dark.stands.live = true;
    await new Promise((r) => setTimeout(r, 40));
    expect(dark.files).toEqual([]);
  });

  it("hands on the window's refusal", async () => {
    const w = windowOf('phone');
    w.movieTo.mockRejectedValueOnce(new Error('a movie runs in this window'));
    await expect(movieInWindow(w.window, '/tmp/a.mp4')).rejects.toThrow(
      'made none: a movie runs in this window',
    );
  });

  it('says of a window that records already to ask again after it, not to close it', async () => {
    const w = windowOf('phone');
    w.movieTo.mockRejectedValueOnce(new Error(RECORDS_ALREADY));
    await expect(movieInWindow(w.window, '/tmp/a.mp4')).rejects.toMatchObject({
      code: 'DEVICE_CLAIMED',
      message: RECORDS_ALREADY,
      hint: 'record again once that movie has ended',
    });
  });

  it('is over where the window goes', async () => {
    const w = windowOf('phone');
    const movie = await movieInWindow({ ...w.window, pid: 999_999 }, '/tmp/a.mp4', 200).catch(
      (e: unknown) => String(e),
    );
    expect(movie).toMatch(/made none/);
    removeMirrorFile('phone');
  });
});
