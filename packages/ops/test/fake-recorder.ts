import { writeFileSync } from 'node:fs';
import type { ScreenRecorder } from '@appdyno/core';
import { fakeVideo } from '@appdyno/testing/fake-video.js';

/** A recorder that writes a real file, and counts what it was asked. */
export const recorder = (over: Partial<ScreenRecorder> = {}) => {
  const log = { started: 0, stopped: 0, running: 0, most: 0, light: [] as (boolean | undefined)[] };
  const r: ScreenRecorder = {
    extension: 'mp4',
    start: (file, o) => {
      log.started++;
      log.running++;
      log.most = Math.max(log.most, log.running);
      log.light.push(o.light);
      return Promise.resolve({ file });
    },
    stop: (h) => {
      log.stopped++;
      log.running--;
      writeFileSync(String(h.file), fakeVideo([Buffer.from(`frame of ${String(h.file)}`)]));
      return Promise.resolve({ files: [String(h.file)] });
    },
    ...over,
  };
  return { r, log };
};
