import { parentPort, workerData } from 'node:worker_threads';
import type { MirrorQuality } from '@appdyno/core';
import { captureWord, oneCapture } from './services.js';
import { PhoneStream, WIRE } from './stream.js';
import { runStream } from './stream-thread.js';

/**
 * How long a stream's start waits for a capture another thread of this process makes of the phone, 0.5 to 1.6 s: past
 * it the stream goes on with the size its offer says, as it did when its own capture failed.
 */
const START_CAPTURE_WAIT_MS = 5_000;

const { udid, quality, wifi, display, word } = workerData as {
  udid: string;
  quality: MirrorQuality;
  wifi: boolean;
  display?: number;
  word: Int32Array;
};

if (!parentPort) throw new Error('the stream runs in a worker');
// one capture of the phone at a time, this thread's with the process's: the phone refuses a second while one runs
captureWord(udid, word);
const parts = {
  ...WIRE,
  takeScreenshot: (...a: Parameters<typeof WIRE.takeScreenshot>) =>
    oneCapture(udid, () => WIRE.takeScreenshot(...a), START_CAPTURE_WAIT_MS),
};
await runStream(parentPort, (sink) =>
  PhoneStream.open(udid, { quality, wifi, ...(display && { display }) }, sink, parts),
);
