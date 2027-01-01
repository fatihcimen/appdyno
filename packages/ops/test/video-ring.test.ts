import { existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { describe, expect, it, vi } from 'vitest';
import { fakeVideo } from '@appdyno/testing/fake-video.js';
import { VideoRing } from '../src/timeline/ring.js';
import { recorder } from './fake-recorder.js';

describe('a ring of video', () => {
  const dir = () => mkdtempSync(join(tmpdir(), 'appdyno-ring-'));

  it('overlaps its segments, so that nothing falls between two', async () => {
    const { r, log } = recorder();
    const ring = new VideoRing(r, dir(), 15, 0);
    await ring.rotate();
    await ring.rotate();
    expect(log.most).toBe(2);
    expect(log.running).toBe(1);
  });

  it('asks for the light rate, and a limit a dead process cannot outrun', async () => {
    const { r, log } = recorder();
    const start = vi.spyOn(r, 'start');
    const ring = new VideoRing(r, dir(), 15, 0);
    await ring.rotate();
    expect(log.light).toEqual([true]);
    expect(start.mock.calls[0]?.[1].maxSeconds).toBe(45);
  });

  it('keeps no more than it says, however long it runs', async () => {
    const { r } = recorder();
    const d = dir();
    const ring = new VideoRing(r, d, 15, 0);
    for (let i = 0; i < 40; i++) await ring.rotate();
    expect(readdirSync(d).filter((f) => f.startsWith('segment-')).length).toBeLessThanOrEqual(3);
  });

  it('gives what it keeps as one video, each part where it was on the clock', async () => {
    const { r } = recorder();
    const d = dir();
    const ring = new VideoRing(r, d, 15, 40);
    await ring.rotate();
    await ring.rotate();
    const v = must(await ring.seal(join(d, 'whole.mp4')), 'the video');
    expect(v.file).toBe(join(d, 'whole.mp4'));
    expect(v.facts.parts).toHaveLength(2);
    expect(v.facts.parts?.[0]?.s).toBe(0);
    expect(v.facts.parts?.[1]?.s).toBeGreaterThan(0);
    expect(existsSync(v.file)).toBe(true);
  });

  it('gives the newest alone where two will not join', async () => {
    let n = 0;
    const { r } = recorder({
      stop: (h) => {
        writeFileSync(String(h.file), fakeVideo([Buffer.from('x')], { stsd: `settings ${++n}` }));
        return Promise.resolve({ files: [String(h.file)] });
      },
    });
    const d = dir();
    const ring = new VideoRing(r, d, 15, 0);
    await ring.rotate();
    await ring.rotate();
    const v = must(await ring.seal(join(d, 'whole.mp4')), 'the video');
    expect(v.file).toBe(join(d, 'segment-2.mp4'));
    expect(v.facts.parts).toBeUndefined();
  });

  it('starts nothing once it is closing: a turn that comes late has nothing to do', async () => {
    let letGo: () => void = () => undefined;
    const held = new Promise<void>((r) => (letGo = r));
    const { r, log } = recorder();
    const start = r.start.bind(r);
    let first = true;
    r.start = async (file, o) => {
      if (first) await held;
      first = false;
      return start(file, o);
    };
    const d = dir();
    const ring = new VideoRing(r, d, 15, 0);
    const turning = ring.rotate();
    const sealing = ring.seal(join(d, 'whole.mp4'));
    const late = ring.rotate();
    letGo();
    await Promise.all([turning, sealing, late]);
    expect(log.started).toBe(1);
    expect(log.running).toBe(0);
  });

  it('ends the old segment first where a device runs one encoder, and asks no more', async () => {
    const { r, log } = recorder();
    const start = r.start.bind(r);
    r.start = async (file, o) => {
      if (log.running > 0) throw new Error('screenrecord did not start: Encoder failed (err=-38)');
      return start(file, o);
    };
    const d = dir();
    const ring = new VideoRing(r, d, 15, 0);
    for (let i = 0; i < 4; i++) await ring.rotate();
    expect(log.started).toBe(4);
    expect(log.stopped).toBe(3);
    expect(log.most).toBe(1);
    expect(await ring.seal(join(d, 'whole.mp4'))).toBeDefined();
    expect(log.running).toBe(0);
  });

  it('keeps what it holds when the last segment has nothing in it', async () => {
    const { r } = recorder();
    const stop = r.stop.bind(r);
    let stops = 0;
    r.stop = async (h) => {
      if (++stops === 2) throw new Error('the recording failed: seg1.mp4 is empty');
      return stop(h);
    };
    const d = dir();
    const ring = new VideoRing(r, d, 15, 0);
    await ring.rotate();
    await ring.rotate();
    expect((await ring.seal(join(d, 'whole.mp4')))?.facts.bytes).toBeGreaterThan(0);
  });

  it('leaves nothing behind when it is dropped', async () => {
    const { r, log } = recorder();
    const d = dir();
    const ring = new VideoRing(r, d, 15, 0);
    await ring.rotate();
    await ring.rotate();
    await ring.drop();
    expect(log.running).toBe(0);
    expect(readdirSync(d).filter((f) => f.startsWith('segment-1'))).toEqual([]);
  });
});
