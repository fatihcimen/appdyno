import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { endFolder, probeEntries, readCaptured, probeUnseen } from '../src/network-log.js';

const line = (x: object) => `${JSON.stringify(x)}\n`;
const begun = (n: number, url = `https://api.test/${n}`) =>
  line({ begin: n, at: 1_000 + n, method: 'GET', url });
const ended = (n: number, more: object = {}) =>
  line({
    n,
    at: 1_500 + n,
    method: 'GET',
    url: `https://api.test/${n}`,
    status: 200,
    ms: 9,
    ...more,
  });

function folder() {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-log-'));
  return { dir, log: join(dir, 'log.jsonl') };
}

afterEach(() => vi.restoreAllMocks());

/** Each piece written, then read; what the reads say, beside what one read of the whole log says. */
async function inPieces(pieces: (string | Buffer)[]) {
  const h = folder();
  writeFileSync(h.log, '');
  let last = await readCaptured(h, 9_000);
  for (const piece of pieces) {
    appendFileSync(h.log, piece);
    last = await readCaptured(h, 9_000);
  }
  return last;
}

describe("a capture's log read as it grows", () => {
  it('says after each piece what one read of the whole says, wherever the pieces were cut', async () => {
    const whole = [
      line({ loaded: 'dev.app', pid: 7, t: 1 }),
      begun(1),
      begun(2, 'wss://api.test/çay'),
      line({ msg: 2, at: 1_300, dir: 'in', type: 'text', said: '7-2' }),
      line({ unseen: 'webview' }),
      begun(3),
      line({ hold: 3, at: 1_350, key: '7-3', phase: 'request', until: 60_000, rule: 'ab12' }),
      ended(1, { detail: '7-1' }),
      line({ hold: 3, at: 1_400, let: 'let go' }),
      ended(3),
      line({ loaded: 'dev.app', pid: 9, t: 2 }),
      begun(1),
      line({ unseen: 'webview' }),
      ended(1),
      begun(2),
    ].join('');
    const { entries, unseen, pid } = await inPieces([whole]);
    expect(entries).toEqual(probeEntries(whole, 9_000));
    expect({ unseen }).toEqual(probeUnseen(whole));
    expect(pid).toBe(9);
    const bytes = Buffer.from(whole);
    for (const size of [1, 7, 64, 333]) {
      const cut = Array.from({ length: Math.ceil(bytes.length / size) }, (_, i) =>
        bytes.subarray(i * size, (i + 1) * size),
      );
      expect(await inPieces(cut)).toEqual({ entries, unseen, pid });
    }
  });

  it('parses a line once, however often the log is read', async () => {
    const h = folder();
    writeFileSync(h.log, Array.from({ length: 50 }, (_, i) => begun(i) + ended(i)).join(''));
    expect((await readCaptured(h)).entries).toHaveLength(50);
    const parse = vi.spyOn(JSON, 'parse');
    appendFileSync(h.log, begun(50) + ended(50));
    expect((await readCaptured(h)).entries).toHaveLength(51);
    expect((await readCaptured(h)).entries.at(-1)).toMatchObject({ id: 50, status: 200 });
    expect(parse).toHaveBeenCalledTimes(2);
  });

  it('gives each reader a list of its own, and tells how long what is under way has been', async () => {
    const h = folder();
    writeFileSync(h.log, begun(1));
    const [first] = (await readCaptured(h, 2_001)).entries;
    Object.assign(first ?? {}, { url: 'changed' });
    expect((await readCaptured(h, 3_001)).entries).toMatchObject([
      { url: 'https://api.test/1', inFlight: true, ms: 2_000 },
    ]);
  });

  it('reads two at once as it reads one after the other', async () => {
    const h = folder();
    writeFileSync(h.log, begun(1) + ended(1) + begun(2));
    const both = await Promise.all([readCaptured(h, 5_000), readCaptured(h, 5_000)]);
    expect(both[0].entries).toHaveLength(2);
    expect(both[1]).toEqual(both[0]);
  });

  it('begins anew where the log is another than the one it read', async () => {
    const h = folder();
    writeFileSync(h.log, begun(1) + ended(1));
    expect((await readCaptured(h)).entries).toHaveLength(1);
    // written over, longer than it was; then shorter
    writeFileSync(h.log, begun(4) + ended(4) + begun(5) + ended(5));
    expect((await readCaptured(h)).entries.map((e) => e.url)).toEqual([
      'https://api.test/4',
      'https://api.test/5',
    ]);
    writeFileSync(h.log, begun(6));
    expect((await readCaptured(h)).entries.map((e) => e.url)).toEqual(['https://api.test/6']);
  });

  it('takes no log yet for no request, and refuses a folder gone or ended', async () => {
    const h = folder();
    expect(await readCaptured(h)).toEqual({ entries: [] });
    writeFileSync(h.log, begun(1));
    expect((await readCaptured(h)).entries).toHaveLength(1);
    rmSync(h.dir, { recursive: true });
    await expect(readCaptured(h)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const other = folder();
    writeFileSync(other.log, begun(1));
    await readCaptured(other);
    endFolder(other);
    await expect(readCaptured(other)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: expect.stringContaining('folder is gone') as unknown,
    });
  });
});
