import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import {
  deviceStateFile,
  must,
  NEEDS,
  startOf,
  writeState,
  type MirrorState,
  type MotionRegion,
  type MotionWatch,
} from '@appdyno/core';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { describe, expect, it, vi } from 'vitest';
import { removeMirrorFile, writeMirrorFile } from '../src/mirror-state.js';
import {
  answerWatches,
  byWindow,
  motionText,
  movedIn,
  noPicture,
  regionLine,
  untilLive,
  untilSettled,
} from '../src/watch.js';

const SCREEN = { w: 400, h: 800 };
const band: MotionRegion = {
  kind: 'moves',
  x: 0,
  y: 0.15,
  w: 1,
  h: 0.05,
  axis: 'x',
  sign: -1,
  speed: 0.2,
  events: [],
};
const watch = (regions: MotionRegion[], noisy = false): MotionWatch => ({
  summary: { frames: 120, ms: 2_000, noisy, regions },
});

describe('what a watch says', () => {
  it('gives a smooth band in the units of a tap', () => {
    expect(regionLine(band, SCREEN, 2_000)).toBe('y 120-160: moves left at 80/s, smoothly');
  });

  it('says what broke it, and when', () => {
    const line = regionLine(
      {
        ...band,
        events: [
          { kind: 'jump', at: 1_200, by: -0.1 },
          { kind: 'back', at: 1_800, by: 0.02 },
        ],
      },
      SCREEN,
      2_000,
    );
    expect(line).toBe('y 120-160: moves left at 80/s, jumped 40 at 1.2 s, ran backwards at 1.8 s');
  });

  it("calls an edge inside the screen cut, and the screen's own no such thing", () => {
    expect(regionLine({ ...band, w: 0.6 }, SCREEN, 2_000)).toContain('cut at x 240');
    expect(regionLine(band, SCREEN, 2_000)).not.toContain('cut');
  });

  it('claims no cut for what has not travelled that far', () => {
    expect(regionLine({ ...band, w: 0.6 }, SCREEN, 500)).not.toContain('cut');
  });

  it('warns of a video or a game', () => {
    expect(motionText(watch([band], true), SCREEN)).toContain('read this as noise');
  });

  it('warns of a stream that sent few frames', () => {
    const few = { summary: { frames: 10, ms: 2_000, noisy: false, regions: [band] } };
    expect(motionText(few, SCREEN)).toContain('few frames came');
  });

  it('says nothing moved, on a still screen and on a stream that sent nothing', () => {
    expect(motionText(watch([]), SCREEN)).toContain('nothing moved');
    expect(
      motionText({ summary: { frames: 0, ms: 0, noisy: false, regions: [] } }, SCREEN),
    ).toContain('nothing new');
  });

  it('keeps its first lines short, the rest counted', () => {
    const many = Array.from({ length: 9 }, () => band);
    const text = motionText(watch(many), SCREEN);
    expect(text.split('\n')).toHaveLength(8);
    expect(text).toContain('and 3 smaller');
  });

  it('asks whether something moved in a box', () => {
    const m = watch([band]);
    expect(movedIn(m, SCREEN)).toBe(true);
    expect(movedIn(m, SCREEN, { x: 0, y: 130, w: 50, h: 10 })).toBe(true);
    expect(movedIn(m, SCREEN, { x: 0, y: 500, w: 50, h: 10 })).toBe(false);
    expect(movedIn(watch([{ ...band, kind: 'changes' }]), SCREEN)).toBe(false);
  });

  it('holds "must keep still" to a spinner or a video too, in the box it is asked of', () => {
    const spinner = watch([{ ...band, kind: 'changes' }]);
    expect(movedIn(spinner, SCREEN, undefined, true)).toBe(true);
    expect(movedIn(spinner, SCREEN, { x: 0, y: 130, w: 50, h: 10 }, true)).toBe(true);
    expect(movedIn(spinner, SCREEN, { x: 0, y: 500, w: 50, h: 10 }, true)).toBe(false);
    expect(movedIn(watch([]), SCREEN, undefined, true)).toBe(false);
  });
});

describe('a window that shares its stream', () => {
  it('asks nothing of a session with no request', () => {
    const watching = vi.fn();
    answerWatches('phone', { watch: watching })();
    expect(watching).not.toHaveBeenCalled();
  });

  it('takes a request once, and answers it by file under its id', async () => {
    const watching = vi.fn(() => Promise.resolve({ why: 'no picture' }));
    const answerFile = deviceStateFile('watch', 'phone.answer');
    writeState(deviceStateFile('watch', 'phone'), { id: 'a', ms: 10, strip: false });
    const look = answerWatches('phone', { watch: watching });
    look();
    look();
    expect(watching).toHaveBeenCalledExactlyOnceWith(10, false);
    await vi.waitFor(() => expect(existsSync(answerFile)).toBe(true));
    expect(JSON.parse(readFileSync(answerFile, 'utf8'))).toEqual({ why: 'no picture', id: 'a' });
  });

  it('reads a broken request as none', () => {
    const watching = vi.fn();
    const file = deviceStateFile('watch', 'phone');
    writeState(file, { id: 'a' });
    answerWatches('phone', { watch: watching })();
    writeFileSync(file, '{"id":');
    answerWatches('phone', { watch: watching })();
    expect(watching).not.toHaveBeenCalled();
  });
});

describe('a window that closes as it is asked', () => {
  const serial = 'closing';
  const file = {
    pid: process.pid,
    started: startOf(process.pid),
    session: 'w',
    serial,
    status: { state: 'live', since: 0, inputDropped: 0, inputFailed: 0 },
  } as const;

  it('gives no answer as soon as its file is gone, and is not waited for', async () => {
    writeMirrorFile(file);
    const began = Date.now();
    setTimeout(() => removeMirrorFile(serial), 150);
    await expect(byWindow(serial, 1_000, false)).resolves.toBeUndefined();
    expect(Date.now() - began).toBeLessThan(1_000);
  });

  it('is heard where it answered before it closed', async () => {
    writeMirrorFile(file);
    const looks = setInterval(
      answerWatches(serial, {
        watch: () => {
          removeMirrorFile(serial);
          return Promise.resolve({ why: 'its last word' });
        },
      }),
      10,
    );
    try {
      await expect(byWindow(serial, 1_000, false)).resolves.toMatchObject({ why: 'its last word' });
    } finally {
      clearInterval(looks);
    }
  });
});

describe('a watch with no picture', () => {
  it("says what the device said of it, where its mirror kept that, beside the need's words", async () => {
    // an iPad on iPadOS 26: the phone stream's own words, and the need they were read as
    const said = 'Remote control requires iOS 27.0, watchOS 27.0';
    const mirror = (c: object) => ({ check: () => Promise.resolve(c as never) });
    const tooOld = 'This version of the OS is too old';
    expect(
      await noPicture(mirror({ ok: false, need: 'os-too-old', detail: said }), 'os-too-old'),
    ).toBe(`${tooOld}: it said "${said}"`);
    // nothing kept, another need now, or a check that fails: the need's words alone
    for (const c of [
      { ok: false, need: 'os-too-old' },
      { ok: false, need: 'locked', detail: said },
    ])
      expect(await noPicture(mirror(c), 'os-too-old')).toBe(tooOld);
    const failing = { check: () => Promise.reject(new Error('gone')) };
    expect(await noPicture(failing, 'os-too-old')).toBe(tooOld);
  });

  it('says a device that gives none at all does not support it, not that its OS is too old', async () => {
    const said = 'Remote control is not supported on this device.';
    const mirror = {
      check: () => Promise.resolve({ ok: false, need: 'not-supported', detail: said } as never),
    };
    expect(await noPicture(mirror, 'not-supported')).toBe(
      `Not supported on this device: it said "${said}"`,
    );
  });
});

describe("a watch's own stream, asked for", () => {
  const asleep = { state: 'waiting', need: 'asleep' } as const;
  const live = { state: 'live' } as const;
  /** A stream that stands at each status for as long as it says, the last for good. */
  const stream = (...steps: [ms: number, status: MirrorState][]) => {
    const began = Date.now();
    return {
      get status() {
        let at = Date.now() - began;
        for (const [ms, status] of steps) if ((at -= ms) < 0) return status;
        return must(steps.at(-1), 'a step')[1];
      },
    };
  };
  const mirror = { check: () => Promise.resolve({ ok: false, need: 'asleep' } as const) };

  it(
    'waits a moment for a screen it has just woken, which a phone says is off a little longer',
    fakeTimed(() =>
      expect(
        untilLive(stream([1_200, asleep], [400, { state: 'connecting' }], [0, live]), mirror),
      ).resolves.toBeUndefined(),
    ),
  );

  it(
    'says a screen that stays off, once that moment is over',
    fakeTimed(async () => {
      const began = Date.now();
      await expect(untilLive(stream([0, asleep]), mirror)).rejects.toThrow('The screen is off');
      expect(Date.now() - began).toBeLessThan(4_000);
    }),
  );

  it(
    "waits out the device's own sign of a shared screen, which moves what is beside it",
    fakeTimed(async () => {
      const waited = async (of: Parameters<typeof untilSettled>[1]) => {
        const began = Date.now();
        await untilSettled(stream([0, live]), of);
        return Date.now() - began;
      };
      const plain = await waited(mirror);
      expect(await waited({ ...mirror, signsMs: 900 })).toBe(plain + 900);
    }),
  );

  it(
    'says at once what no wait of its own clears',
    fakeTimed(async () => {
      const began = Date.now();
      const locked = { state: 'waiting', need: 'locked' } as const;
      await expect(untilLive(stream([0, locked]), mirror)).rejects.toThrow(NEEDS.locked.title);
      expect(Date.now() - began).toBeLessThan(200);
    }),
  );
});
