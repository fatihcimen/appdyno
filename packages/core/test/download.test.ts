import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inCall } from '../src/call.js';
import { downloadPinnedTo } from '../src/download.js';

const body = Buffer.from('a zip, in two parts');
const pin = {
  sha256: createHash('sha256').update(body).digest('hex'),
  sha1: createHash('sha1').update(body).digest('hex'),
};
const URL = 'https://dl.example.com/thing.zip';

/** A response that sends `parts` one after another, then holds still for ever after them when `hold`. */
const serve = (parts: Buffer[], hold = false) =>
  vi.stubGlobal('fetch', (_: string, init: { signal: AbortSignal }) => {
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        for (const p of parts) c.enqueue(new Uint8Array(p));
        if (!hold) c.close();
        init.signal.addEventListener('abort', () => c.error(init.signal.reason));
      },
    });
    return Promise.resolve(new Response(stream));
  });

const fileIn = () => join(mkdtempSync(join(tmpdir(), 'appdyno-download-')), 'thing.zip');

describe('a large download, to a file', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('writes what came and tells its bytes as they come, once both hashes are the pin', async () => {
    serve([body.subarray(0, 6), body.subarray(6)]);
    const file = fileIn();
    const heard: number[] = [];
    expect(await downloadPinnedTo(URL, pin, file, { progress: (b) => heard.push(b) })).toBe(
      body.length,
    );
    expect(readFileSync(file)).toEqual(body);
    expect(heard).toEqual([6, body.length]);
  });

  it.each(['sha256', 'sha1'] as const)('deletes and refuses one whose %s differs', async (hash) => {
    serve([body]);
    const file = fileIn();
    await expect(
      downloadPinnedTo(URL, { ...pin, [hash]: '0'.repeat(pin[hash].length) }, file),
    ).rejects.toMatchObject({
      code: 'POLICY_DENIED',
      message: expect.stringContaining(`${hash} mismatch for ${URL}`) as unknown,
    });
    expect(existsSync(file)).toBe(false);
  });

  it('gives up one that stops sending, and leaves no part of it', async () => {
    serve([body.subarray(0, 3)], true);
    const file = fileIn();
    await expect(downloadPinnedTo(URL, pin, file, { stallMs: 50 })).rejects.toMatchObject({
      code: 'OFFLINE',
      message: expect.stringContaining('no byte came for 50 ms') as unknown,
    });
    expect(existsSync(file)).toBe(false);
  });

  it("ends at the client's cancel", async () => {
    serve([body.subarray(0, 3)], true);
    const file = fileIn();
    const stop = new AbortController();
    const going = inCall({ signal: stop.signal }, () => downloadPinnedTo(URL, pin, file));
    setTimeout(() => stop.abort(), 20);
    await expect(going).rejects.toMatchObject({ code: 'CANCELLED' });
    expect(existsSync(file)).toBe(false);
  });

  it('says why none came, as the small download does', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('gone', { status: 404 })));
    await expect(downloadPinnedTo(URL, pin, fileIn())).rejects.toMatchObject({
      code: 'OFFLINE',
      message: `download failed (HTTP 404): ${URL}`,
    });
  });
});
