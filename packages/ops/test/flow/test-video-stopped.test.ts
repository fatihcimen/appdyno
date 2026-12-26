import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { endVideos, flowFiles } from '../../src/index.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeVideo } from '@appdyno/testing/fake-video.js';
import { ANYWHERE, flowHelpers, flowsFor } from './harness.js';

// a file of its own: a Ctrl-C ends the process, and starts no recorder in it after
describe('a test run stopped midway, as by a Ctrl-C', () => {
  let dir: string;
  let device: FakeDevice;
  const { context } = flowHelpers(
    () => device,
    () => dir,
  );
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-video-'));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    device = new FakeDevice();
    device.screen = 'home';
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("keeps the video its session's end stopped, of the file it stopped, once that file's step fails after", async () => {
    const ctx = context();
    let ended: Promise<string[]> | undefined;
    device.recorder = {
      extension: 'mp4',
      start: (file) => {
        // a Ctrl-C under the second file: on a phone its step then fails, as the session's end takes the agent off
        if (file.includes('b-wait'))
          queueMicrotask(() => {
            ended = endVideos().then(() => ctx.end());
          });
        return Promise.resolve({ file });
      },
      stop: (h) => {
        writeFileSync(String(h.file), fakeVideo([Buffer.from('a frame')]));
        return Promise.resolve({ files: [String(h.file)] });
      },
    };
    const tests = mkdtempSync(join(dir, 'tests-'));
    writeFileSync(join(tests, 'a-list.flow'), 'app dev.app\nassert text="Ana sayfa"\n');
    writeFileSync(join(tests, 'b-wait.flow'), 'app dev.app\nassert text="No such" timeoutMs=200\n');
    const artifacts = join(dir, 'artifacts');
    await flowsFor(ctx).test({
      files: flowFiles(ANYWHERE, [tests]),
      devices: [],
      artifacts,
      video: 'on-failure',
      log: () => undefined,
    });
    expect(await ended).toEqual([]);
    expect(existsSync(join(artifacts, device.serial, 'a-list.flow'))).toBe(false);
    expect(existsSync(join(artifacts, device.serial, 'b-wait.flow', 'video.mp4'))).toBe(true);
  });
});
