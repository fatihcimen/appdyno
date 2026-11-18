import { Worker } from 'node:worker_threads';
import { describe, expect, it } from 'vitest';
import { captureWord, freeCapture, oneCapture } from '../services.js';

/** Another thread's id, as a stream's thread holds the word by it. */
const OTHER = 7;

describe("one capture of a phone's screen at a time, from any thread of this process", () => {
  it('waits while another thread holds the phone, and runs once that thread lets it go', async () => {
    const word = captureWord('one');
    // a thread of its own takes the word, and lets it go when told, as a stream's start that captures does
    const other = new Worker(
      `const { parentPort, workerData } = require('node:worker_threads');
      const word = workerData.word;
      Atomics.store(word, 0, ${OTHER + 1});
      parentPort.on('message', () => { Atomics.store(word, 0, 0); Atomics.notify(word, 0); });
      parentPort.postMessage('held');`,
      { eval: true, workerData: { word } },
    );
    await new Promise((held) => other.once('message', held));
    let ran = false;
    const capture = oneCapture('one', () => Promise.resolve((ran = true)));
    await new Promise((later) => setTimeout(later, 100));
    expect(ran).toBe(false);
    other.postMessage('let go');
    await capture;
    expect(ran).toBe(true);
    expect(Atomics.load(word, 0)).toBe(0);
    await other.terminate();
  });

  it('runs the captures of this thread one after another', async () => {
    const order: string[] = [];
    const capture = (name: string, ms: number) =>
      oneCapture('two', async () => {
        order.push(`${name} began`);
        await new Promise((done) => setTimeout(done, ms));
        order.push(`${name} ended`);
      });
    await Promise.all([capture('a', 50), capture('b', 10)]);
    expect(order).toEqual(['a began', 'a ended', 'b began', 'b ended']);
  });

  it("frees the phone of a thread that ended holding it, and of no other thread's", async () => {
    const word = captureWord('three');
    Atomics.store(word, 0, OTHER + 1);
    freeCapture(word, OTHER + 1);
    expect(Atomics.load(word, 0)).toBe(OTHER + 1);
    const waiting = oneCapture('three', () => Promise.resolve('ran'));
    freeCapture(word, OTHER);
    await expect(waiting).resolves.toBe('ran');
  });

  it('refuses a capture that waited past its time for another, and runs nothing', async () => {
    const word = captureWord('four');
    Atomics.store(word, 0, OTHER + 1);
    let ran = false;
    await expect(
      oneCapture(
        'four',
        () => {
          ran = true;
          return Promise.resolve();
        },
        100,
      ),
    ).rejects.toThrow(/ran past 100 ms/);
    expect(ran).toBe(false);
    freeCapture(word, OTHER);
  });

  it('lets go of the phone after a capture that failed', async () => {
    await expect(oneCapture('five', () => Promise.reject(new Error('refused')))).rejects.toThrow(
      'refused',
    );
    expect(Atomics.load(captureWord('five'), 0)).toBe(0);
  });
});
