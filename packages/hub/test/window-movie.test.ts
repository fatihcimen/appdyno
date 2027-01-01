import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must, type Device } from '@appdyno/core';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { fixture, WAIT } from './mirror-controls-setup.js';

const home = mkdtempSync(join(tmpdir(), 'appdyno-movie-'));
vi.mock('node:os', async (real) => ({
  ...(await real<typeof import('node:os')>()),
  homedir: () => home,
}));
afterAll(() => rmSync(home, { recursive: true, force: true }));

describe("a window's movie", () => {
  it("records a stream's own frames, and says so at both ends", async () => {
    const { controls, told, recording } = fixture('android', {}, true);
    controls.onWindow({ op: 'control', name: 'record' });
    await vi.waitFor(() => expect(told).toContainEqual({ op: 'recording', on: true }), WAIT);
    expect(recording.start).toHaveBeenCalledOnce();
    expect(controls.filming()).toBe(true);
    controls.onWindow({ op: 'control', name: 'record' });
    await vi.waitFor(() => {
      expect(told).toContainEqual({ op: 'recording', on: false });
      expect(told).toContainEqual({
        op: 'toast',
        text: 'Saved to Movies: 12 frames',
        file: expect.stringMatching(/\/Movies\/.+\.mp4$/) as unknown,
      });
    }, WAIT);
    expect(controls.filming()).toBe(false);
  });

  it('a movie the viewer ended itself is said as a stop says it, and the next press starts a new one', async () => {
    const { controls, told, recording } = fixture('android', {}, true);
    controls.onWindow({ op: 'control', name: 'record' });
    await vi.waitFor(() => expect(told).toContainEqual({ op: 'recording', on: true }), WAIT);
    const ended = must(
      recording.start.mock.calls[0]?.[1] as ((r: object) => void) | undefined,
      'what hears of its end',
    );
    ended({ frames: 90, seconds: 3, why: 'the stream ended, so the movie ends here' });
    await vi.waitFor(() => {
      expect(told).toContainEqual({ op: 'recording', on: false });
      expect(told).toContainEqual({
        op: 'toast',
        text: 'Saved to Movies: 90 frames in 3.0 s (the stream ended, so the movie ends here)',
        file: expect.stringMatching(/\/Movies\/.+\.mp4$/) as unknown,
      });
    }, WAIT);
    told.length = 0;
    controls.onWindow({ op: 'control', name: 'record' });
    await vi.waitFor(() => expect(told).toContainEqual({ op: 'recording', on: true }), WAIT);
    expect(recording.start).toHaveBeenCalledTimes(2);
    expect(recording.stop).not.toHaveBeenCalled();
    expect(told.filter((m) => m.op === 'note' || m.op === 'toast')).toEqual([]);
  });

  describe('one an agent asked this window for', () => {
    const asked = async () => {
      const f = fixture('ios', {}, true);
      const ended = vi.fn();
      const stop = must(await f.controls.movieFor('/tmp/agent.mp4', ended), 'its stop');
      const last = () => f.told.filter((m) => m.op === 'recording').at(-1);
      return { ...f, ended, stop, last };
    };

    it('shows as one of its own until the agent ends it, and is not said to be in Movies', async () => {
      const { told, recording, ended, stop, last } = await asked();
      expect(recording.start).toHaveBeenCalledWith('/tmp/agent.mp4', expect.anything());
      expect(last()).toEqual({ op: 'recording', on: true });
      await expect(stop()).resolves.toMatchObject({ kept: true, what: '12 frames' });
      expect(last()).toEqual({ op: 'recording', on: false });
      expect(ended).not.toHaveBeenCalled();
      expect(told.filter((m) => m.op === 'toast')).toEqual([]);
    });

    it('is stopped by Record, which tells the agent so and the person whose it was', async () => {
      const { controls, told, ended, last } = await asked();
      controls.onWindow({ op: 'control', name: 'record' });
      await vi.waitFor(() =>
        expect(ended).toHaveBeenCalledWith({
          kept: true,
          what: '12 frames',
          why: 'a person stopped it in the window',
          file: '/tmp/agent.mp4',
        }),
      );
      expect(last()).toEqual({ op: 'recording', on: false });
      await vi.waitFor(() =>
        expect(told.at(-1)).toMatchObject({
          op: 'toast',
          text: "The AI client's recording was stopped",
        }),
      );
      // the next press is the person's own
      controls.onWindow({ op: 'control', name: 'record' });
      await vi.waitFor(() => expect(last()).toEqual({ op: 'recording', on: true }));
    });

    it('is refused while the window makes one already', async () => {
      const { controls, told } = fixture('ios', {}, true);
      controls.onWindow({ op: 'control', name: 'record' });
      await vi.waitFor(() => expect(told).toContainEqual({ op: 'recording', on: true }));
      await expect(controls.movieFor('/tmp/agent.mp4', vi.fn())).rejects.toThrow(
        'the window makes a movie already',
      );
    });

    it('hears of its end where the window goes', async () => {
      const { controls, ended } = await asked();
      await controls.end();
      expect(ended).toHaveBeenCalledWith(expect.objectContaining({ why: 'its window closed' }));
    });
  });

  describe("a movie by the device's own recorder, which takes a moment to start", () => {
    const slow = () => {
      let up: () => void = () => undefined;
      const start = vi.fn(() => new Promise((r) => (up = () => r({ file: '/movies/out.mov' }))));
      const stop = vi.fn(() => Promise.resolve({ files: ['/movies/out.mov'] }));
      const recorder = { extension: 'mov', start, stop } as unknown as Device['recorder'];
      return { ...fixture('ios', { recorder }), start, stop, up: () => up() };
    };

    it('starts one, however often Record is pressed meanwhile, and the next press ends it', async () => {
      const { controls, told, start, stop, up } = slow();
      const press = () => controls.onWindow({ op: 'control', name: 'record' });
      press();
      press();
      up();
      await vi.waitFor(() => expect(told).toContainEqual({ op: 'recording', on: true }));
      expect(start).toHaveBeenCalledTimes(1);
      press();
      await vi.waitFor(() => expect(told.at(-1)).toMatchObject({ op: 'toast' }));
      expect(start).toHaveBeenCalledTimes(1);
      expect(stop).toHaveBeenCalledTimes(1);
    });

    it('ends one its window closed on as it started', async () => {
      const { controls, stop, up } = slow();
      controls.onWindow({ op: 'control', name: 'record' });
      const ended = controls.end();
      await new Promise((r) => setTimeout(r, 20));
      up();
      await ended;
      expect(stop).toHaveBeenCalledTimes(1);
    });
  });

  it('a movie to a file given, ended by the viewer, answers its own stop with itself whatever was recorded since', async () => {
    const { controls, told, recording } = fixture('android', {}, true);
    const stop = await controls.movieTo('/tmp/given.mp4');
    const ended = must(
      recording.start.mock.calls[0]?.[1] as ((r: object) => void) | undefined,
      'what hears of its end',
    );
    ended({ frames: 90, seconds: 3 });
    controls.onWindow({ op: 'control', name: 'record' });
    await vi.waitFor(() => expect(told).toContainEqual({ op: 'recording', on: true }), WAIT);
    await expect(stop()).resolves.toEqual({
      kept: true,
      what: '90 frames in 3.0 s',
      file: '/tmp/given.mp4',
    });
    expect(recording.stop).not.toHaveBeenCalled();
    expect(told.filter((m) => m.op === 'note' || m.op === 'toast')).toEqual([]);
  });

  it("records by the device's own recorder where the picture is no stream", async () => {
    const start = vi.fn(() => Promise.resolve({ pid: 1 }));
    const stop = vi.fn(() => Promise.resolve({ files: ['a.mp4'] }));
    const { controls, recording } = fixture('ios', {
      recorder: { extension: 'mp4', start, stop },
    });
    controls.onWindow({ op: 'control', name: 'record' });
    await vi.waitFor(() => expect(start).toHaveBeenCalledOnce(), WAIT);
    expect(recording.start).not.toHaveBeenCalled();
    await controls.end();
    expect(stop).toHaveBeenCalledOnce();
  });
});
