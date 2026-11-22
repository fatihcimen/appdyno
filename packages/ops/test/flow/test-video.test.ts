import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readVideo, type ScreenRecorder } from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { endVideos, flowFiles, type TestOptions } from '../../src/index.js';
import { filming } from '../../src/record.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeVideo } from '@appdyno/testing/fake-video.js';
import { ANYWHERE, flowHelpers, flowsFor } from './harness.js';

/** A device whose recorder writes a real file at its stop, and counts what it was asked. */
class FilmedDevice extends FakeDevice {
  started: { file: string; maxSeconds: number; light?: boolean }[] = [];
  stopped = 0;
  override recorder: ScreenRecorder = {
    extension: 'mp4',
    start: (file, o) => {
      this.started.push({ file, ...o });
      return Promise.resolve({ file });
    },
    stop: (h) => {
      this.stopped++;
      writeFileSync(String(h.file), fakeVideo([Buffer.from(`frame of ${String(h.file)}`)]));
      return Promise.resolve({ files: [String(h.file)] });
    },
  };
}

describe("a test run's videos", () => {
  let dir: string;
  let device: FilmedDevice;
  const { context, refusal } = flowHelpers(
    () => device,
    () => dir,
  );
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-video-'));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    device = new FilmedDevice();
    device.screen = 'home';
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  /** A file that passes and one that fails, as a job would run them. */
  const run = async (o: Partial<TestOptions> = {}) => {
    const tests = mkdtempSync(join(dir, 'tests-'));
    writeFileSync(join(tests, 'a-good.flow'), 'app dev.app\nassert text="Ana sayfa"\n');
    writeFileSync(join(tests, 'b-bad.flow'), 'app dev.app\nassert text="No such" timeoutMs=200\n');
    const artifacts = join(dir, 'artifacts');
    const lines: string[] = [];
    const r = await flowsFor(context()).test({
      files: flowFiles(ANYWHERE, [tests]),
      devices: [],
      artifacts,
      log: (l) => lines.push(l),
      ...o,
    });
    const [good, bad] = r.record.cases;
    const under = (f: string) => join(artifacts, device.serial, f);
    return { ...r, artifacts, lines, good, bad, under };
  };

  it('keeps the video of a file that failed, and of none that passed, on-failure', async () => {
    const { record, good, bad, under, artifacts, lines } = await run({ video: 'on-failure' });
    // every go is filmed, as a failure is not known before it
    expect(device.started.map((s) => s.file)).toEqual([
      join(under('a-good.flow'), 'video.mp4'),
      join(under('b-bad.flow'), 'video.mp4'),
    ]);
    expect(device.started[0]).toMatchObject({ maxSeconds: 600, light: true });
    expect(device.stopped).toBe(2);
    expect(good?.attempts[0]?.evidence).toEqual({});
    // the folder made for a passed file's video alone goes with it
    expect(existsSync(under('a-good.flow'))).toBe(false);
    expect(bad?.attempts[0]?.evidence.video).toBe(`${device.serial}/b-bad.flow/video.mp4`);
    expect((await readVideo(join(under('b-bad.flow'), 'video.mp4'))).frames).toBe(1);
    // said with the failure's other files
    expect(lines).toContain(`       ${join(under('b-bad.flow'), 'video.mp4')}`);
    expect(record.contents.videos).toBe(1);
    expect(readFileSync(join(artifacts, 'index.html'), 'utf8')).toContain(
      `<video controls src="${device.serial}/b-bad.flow/video.mp4"></video>`,
    );
    // run again, it is filmed again
    expect(bad?.rerun).toMatch(/ --video on-failure$/);
    expect(readFileSync(join(artifacts, 'junit.xml'), 'utf8')).toContain(
      `[[ATTACHMENT|${join(under('b-bad.flow'), 'video.mp4')}]]`,
    );
    // what the run held of the device's recording is let go
    expect(filming.read(device.serial)).toBeUndefined();
  });

  it('keeps every video always, and the page leads to a passed one', async () => {
    const { record, good, artifacts } = await run({ video: 'always' });
    expect(good?.attempts[0]?.evidence).toEqual({
      video: `${device.serial}/a-good.flow/video.mp4`,
    });
    expect(record.contents.videos).toBe(2);
    expect(readFileSync(join(artifacts, 'index.html'), 'utf8')).toContain(
      `<a href="${device.serial}/a-good.flow/video.mp4">its video</a>, NOT painted over`,
    );
    expect(readFileSync(join(artifacts, 'pr.md'), 'utf8')).toContain('2 videos, NOT painted');
  });

  it('films nothing unless asked', async () => {
    for (const video of [undefined, 'off'] as const) {
      const { record } = await run(video && { video });
      expect(record.contents.videos).toBe(0);
    }
    expect(device.started).toEqual([]);
  });

  it('keeps each attempt of a flaky file apart, and only the one that failed', async () => {
    const tests = mkdtempSync(join(dir, 'tests-'));
    writeFileSync(join(tests, 'a.flow'), 'app dev.app\nassert text="Ana sayfa" timeoutMs=200\n');
    device.screen = 'form';
    const artifacts = join(dir, 'artifacts');
    const { record } = await flowsFor(context()).test({
      files: flowFiles(ANYWHERE, [tests]),
      devices: [],
      artifacts,
      retries: 1,
      video: 'on-failure',
      log: (l) => {
        if (l.includes('retry')) device.screen = 'home';
      },
    });
    expect(record.cases[0]?.outcome).toBe('flaky');
    expect(record.cases[0]?.attempts.map((a) => a.evidence.video)).toEqual([
      `${device.serial}/a.flow/video.mp4`,
      undefined,
    ]);
    expect(existsSync(join(artifacts, device.serial, 'a.flow', 'attempt-2', 'video.mp4'))).toBe(
      false,
    );
  });

  it('leads to the video of the attempt that passed a flaky file, always', async () => {
    const tests = mkdtempSync(join(dir, 'tests-'));
    writeFileSync(join(tests, 'a.flow'), 'app dev.app\nassert text="Ana sayfa" timeoutMs=200\n');
    device.screen = 'form';
    const artifacts = join(dir, 'artifacts');
    const { record } = await flowsFor(context()).test({
      files: flowFiles(ANYWHERE, [tests]),
      devices: [],
      artifacts,
      retries: 1,
      video: 'always',
      log: (l) => {
        if (l.includes('retry')) device.screen = 'home';
      },
    });
    const kept = `${device.serial}/a.flow`;
    expect(record.cases[0]?.attempts.map((a) => a.evidence.video)).toEqual([
      `${kept}/video.mp4`,
      `${kept}/attempt-2/video.mp4`,
    ]);
    const page = readFileSync(join(artifacts, 'index.html'), 'utf8');
    expect(page).toContain(`<video controls src="${kept}/video.mp4"></video>`);
    expect(page).toContain(`<a href="${kept}/attempt-2/video.mp4">attempt 2's video</a>`);
  });

  it('runs on with no video where the recorder will not start, and says why once', async () => {
    device.recorder.start = () => Promise.reject(new Error('screenrecord did not start: busy'));
    const { record, lines, artifacts } = await run({ video: 'always' });
    expect(record.cases.map((c) => c.outcome)).toEqual(['passed', 'failed']);
    expect(record.contents.videos).toBe(0);
    expect(existsSync(join(artifacts, device.serial, 'a-good.flow'))).toBe(false);
    expect(lines.filter((l) => l.includes('no video'))).toEqual([
      `  no video on ${device.serial}: screenrecord did not start: busy`,
    ]);
  });

  it('keeps no file that does not play, and the case stays what it was', async () => {
    device.recorder.stop = (h) => {
      writeFileSync(String(h.file), fakeVideo([Buffer.from('a frame')], { torn: true }));
      return Promise.resolve({ files: [String(h.file)] });
    };
    const { bad, under, lines } = await run({ video: 'on-failure' });
    expect(bad?.outcome).toBe('failed');
    expect(bad?.attempts[0]?.evidence.video).toBeUndefined();
    expect(existsSync(join(under('b-bad.flow'), 'video.mp4'))).toBe(false);
    expect(lines.some((l) => l.includes('is not a playable video'))).toBe(true);
  });

  it('leaves a recording another holds alone, and films nothing over it', async () => {
    filming.write(device.serial, { handle: {}, since: '2026-11-18T10:00:00Z', file: 'x.mp4' });
    const { record, lines } = await run({ video: 'always' });
    expect(device.started).toEqual([]);
    expect(record.contents.videos).toBe(0);
    expect(lines).toContain(
      `  no video on ${device.serial}: a recording has run on it since 2026-11-18T10:00:00Z`,
    );
    expect(filming.read(device.serial)?.file).toBe('x.mp4');
  });

  it('finishes a recording that ended by itself, as stop would, and films each go after it', async () => {
    const old = join(dir, 'old.mp4');
    filming.write(device.serial, {
      handle: { file: old },
      since: '2026-11-18T10:00:00Z',
      file: old,
      until: '2026-11-18T10:30:00Z',
    });
    const { record, lines } = await run({ video: 'always' });
    expect(device.started).toHaveLength(2);
    expect(record.contents.videos).toBe(2);
    expect(lines).toContain(
      `  the last recording on ${device.serial} ended on its own at 2026-11-18T10:30:00.000Z: ${old}`,
    );
  });

  it('refuses to film a measured run, whose numbers the recorder would be in', async () => {
    const e = await refusal(run({ video: 'on-failure', iterations: 3 }));
    expect(e.message).toContain('a measured flow is not recorded');
    expect(device.started).toEqual([]);
  });

  // last: the process ends here, and starts no recorder after
  it('waits for a recorder being started as the process ends, so that its end stops it, and starts none after', async () => {
    const recorder = { ...device.recorder };
    let seen: string | undefined;
    device.recorder.start = (file, o) => {
      // a Ctrl-C while this start is under way
      queueMicrotask(() => void endVideos().then(() => (seen = filming.read(device.serial)?.file)));
      return Promise.resolve().then(() => recorder.start(file, o));
    };
    const { good, bad } = await run({ video: 'always' });
    expect(seen).toBe(join(dir, 'artifacts', device.serial, 'a-good.flow', 'video.mp4'));
    expect(good?.attempts[0]?.evidence.video).toBe(`${device.serial}/a-good.flow/video.mp4`);
    expect(device.started).toHaveLength(1);
    expect(bad?.attempts[0]?.evidence.video).toBeUndefined();
  });
});
