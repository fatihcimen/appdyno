import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must, readVideo, stoppable, throwIfCancelled } from '@appdyno/core';
import { fakeVideo } from '@appdyno/testing/fake-video.js';
import { describe, expect, it, vi } from 'vitest';
import type { Adb } from '../src/adb.js';
import { AndroidRecorder, FREE_RECORDINGS, HOLD_RECORDINGS } from '../src/record.js';

/** A device whose folder reads as `reads` says, one read at a time, the last for ever. */
const saying = (...reads: string[]) =>
  new AndroidRecorder(
    {
      startDetached: () => Promise.resolve({ close: () => undefined }),
      exec: (_serial: string, command: string) =>
        Promise.resolve(
          command.startsWith('rm') ? '' : reads.length > 1 ? reads.shift() : reads[0],
        ),
    } as unknown as Adb,
    'R58M',
  );

const started = (r: AndroidRecorder) => r.start('out.mp4', { maxSeconds: 10 });

describe('a recording that starts', () => {
  it('is up once its file holds something', async () => {
    await expect(started(saying('', 'made\n', 'up\nmade\n'))).resolves.toMatchObject({
      file: 'out.mp4',
    });
  });

  it('refuses at once where no encoder is free, as its file is made and dies empty', async () => {
    const log = 'Encoder failed (err=-38)\nscreenrecord exited with 235\n';
    await expect(started(saying('made\n', `${log}made\n`))).rejects.toThrow(
      /did not start: Encoder failed/,
    );
  });

  it('takes a file still empty for a moment as a device with nothing to draw', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] });
    try {
      const up = started(saying('made\n'));
      await vi.advanceTimersByTimeAsync(2_500);
      await expect(up).resolves.toMatchObject({ file: 'out.mp4' });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a recording whose start is cut short', () => {
  it('is stopped and taken off the device, as nobody holds it to stop it', async () => {
    const stop = new AbortController();
    const sent: string[] = [];
    const r = new AndroidRecorder(
      {
        startDetached: () => {
          stop.abort();
          return Promise.resolve({ close: () => undefined });
        },
        exec: (_serial: string, command: string) => {
          throwIfCancelled('the command');
          sent.push(command);
          return Promise.resolve('');
        },
      } as unknown as Adb,
      'R58M',
    );
    await expect(stoppable(stop.signal, () => started(r))).rejects.toMatchObject({
      code: 'CANCELLED',
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/video-[0-9a-f]{8}; touch stop; .*rm -rf .*video-[0-9a-f]{8}$/);
  });
});

describe('a recording that may have ended by itself', () => {
  const DIR = '/data/local/tmp/appdyno/video-0123abcd';
  const asking = (answer: string) => {
    const asked: string[] = [];
    const r = new AndroidRecorder(
      {
        exec: (_serial: string, command: string) => {
          asked.push(command);
          return Promise.resolve(answer);
        },
      } as unknown as Adb,
      'R58M',
    );
    return { asked, endedAt: (dir = DIR) => r.endedAt({ dir, file: 'out.mp4' }) };
  };

  it('runs while the device says nothing, as its screenrecord is up', async () => {
    const { asked, endedAt } = asking('');
    await expect(endedAt()).resolves.toBeUndefined();
    // looked at twice a second apart before it is called ended, as between segments none runs for a moment
    expect(asked[0]).toMatch(/^cd \/data\/local\/tmp\/appdyno\/video-0123abcd 2>/);
    expect(asked[0]).toContain('sleep 1;');
    expect(asked[0]).toContain('[ -e done ] || touch done');
  });

  it('ended as long ago as the device says its last write was, by its own clock', async () => {
    const before = Date.now();
    await expect(asking('42\n').endedAt()).resolves.toBeLessThanOrEqual(before - 42_000 + 50);
    await expect(asking('42\n').endedAt()).resolves.toBeGreaterThan(before - 43_000);
  });

  it('ended at no time it can say when its folder is gone', async () => {
    await expect(asking('gone\n').endedAt()).resolves.toBe(0);
  });

  it('runs, as far as it can tell, where the device says something else', async () => {
    await expect(asking('sh: stat: not found\n').endedAt()).resolves.toBeUndefined();
  });

  it('sends the device no folder but the form its start names', async () => {
    const { asked, endedAt } = asking('');
    await expect(endedAt(`${DIR}; reboot #`)).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(asked).toEqual([]);
  });
});

describe('a recording that stops', () => {
  it('sends the device no folder but the form its start names, as a state file may hold any', async () => {
    const asked: string[] = [];
    const r = new AndroidRecorder(
      {
        exec: (_serial: string, command: string) => {
          asked.push(command);
          return Promise.resolve('no-dir');
        },
      } as unknown as Adb,
      'R58M',
    );
    await expect(
      r.stop({ dir: '/data/local/tmp/appdyno/video-1; reboot #', file: 'out.mp4' }),
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(asked).toEqual([]);
    await expect(
      r.stop({ dir: '/data/local/tmp/appdyno/video-0123abcd', file: 'out.mp4' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(asked[0]).toMatch(/^cd \/data\/local\/tmp\/appdyno\/video-0123abcd \|\|/);
  });
});

describe('a recording held while the saved passcode was typed', () => {
  it('keeps the frame before the hole on screen over it, and says so', async () => {
    const state = mkdtempSync(join(tmpdir(), 'appdyno-record-'));
    vi.stubEnv('APPDYNO_STATE_DIR', state);
    try {
      const r = new AndroidRecorder(
        {
          exec: (_serial: string, command: string) =>
            Promise.resolve(
              command.startsWith('cd') && command.includes('touch stop')
                ? 'stopped\n\n\nhole seg1.mp4 1000000000 3500000000\nseg1.mp4\nseg2.mp4\n'
                : '',
            ),
          run: (args: string[]) => {
            writeFileSync(
              must(args.at(-1), 'where'),
              fakeVideo([Buffer.from('a'), Buffer.from('b')]),
            );
            return Promise.resolve('');
          },
        } as unknown as Adb,
        'R58M',
      );
      const file = join(state, 'out.mp4');
      const done = await r.stop({ dir: '/data/local/tmp/appdyno/video-0123abcd', file });
      expect(done.note).toContain(
        'no frame of 2.5 s in which the saved passcode was typed: the frame before it stays on screen there',
      );
      // two segments of 67 ms, and the hole between them
      expect((await readVideo(file)).durationMs).toBe(2_633);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('holds every recording of the device whoever started it, and lets each go with its hole written down', () => {
    expect(HOLD_RECORDINGS).toContain('/data/local/tmp/appdyno/video-*');
    expect(HOLD_RECORDINGS).toContain('kill -INT');
    // another's screenrecord left running is something that records the screen
    expect(HOLD_RECORDINGS).toMatch(/pgrep -x screenrecord.*echo still \|\| echo held$/);
    expect(FREE_RECORDINGS).toContain('>> "$d/holes"');
    expect(FREE_RECORDINGS).toContain('rm -f "$d/hold"');
  });
});
