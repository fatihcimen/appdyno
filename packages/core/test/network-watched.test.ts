import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { captureFolder, folderDetail } from '../src/network-folder.js';
import { endFolder, readCaptured } from '../src/network-log.js';
import { dropLeft, leavesFolder, leftFolder, readsFolder } from '../src/network-watched.js';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'appdyno-watched-'));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

/** A capture of one request, whose answer's body is kept. */
function captured() {
  const h = captureFolder(root);
  const sent = { requestHeaders: {}, responseHeaders: {}, responseBody: '{"n":1}' };
  writeFileSync(join(h.dir, 'bodies', '7-1.json'), JSON.stringify(sent));
  const url = 'https://a.test/x';
  const ended = { n: 1, at: 2_000, method: 'GET', url, status: 200, ms: 9, detail: '7-1' };
  writeFileSync(h.log, `${JSON.stringify(ended)}\n`);
  return h;
}
const folders = () => readdirSync(join(root, 'network'));

describe('a capture a window reads', () => {
  it('is left to that window by whoever ends it, its bodies with it, until it has read them', async () => {
    const h = captured();
    readsFolder(h);
    // said once: each read of a list says it again
    readsFolder(h);
    await readCaptured(h);
    endFolder(h);
    // gone from where it was, by which the probe in the app and a proxy elsewhere know that it ended
    expect(existsSync(h.dir)).toBe(false);
    await expect(readCaptured(h)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const left = leftFolder(h);
    expect((await readCaptured(left ?? {})).entries).toMatchObject([{ url: 'https://a.test/x' }]);
    expect(await folderDetail(left ?? {}, 0)).toMatchObject({ responseBody: '{"n":1}' });
    dropLeft(h);
    expect(leftFolder(h)).toBeUndefined();
    expect(folders()).toEqual([]);
  });

  it('goes whole where no window reads it, or the window ends it or leaves it', () => {
    const none = captured();
    endFolder(none);
    const own = captured();
    readsFolder(own);
    leavesFolder(own);
    endFolder(own);
    expect(leftFolder(none)).toBeUndefined();
    expect(leftFolder(own)).toBeUndefined();
    expect(folders()).toEqual([]);
    // of a capture that keeps no folder, and of one that has ended, there is nothing to say
    readsFolder({ via: 'dart' });
    readsFolder(own);
    leavesFolder(own);
    dropLeft(undefined);
    expect(leftFolder({ via: 'dart' })).toBeUndefined();
    expect(folders()).toEqual([]);
  });

  it('goes whole where the process of the window has gone, and what one had left is swept by the next capture', () => {
    const gone = JSON.stringify({ pid: 999_999, started: 'x', tool: 'appdyno', since: 'x' });
    const h = captured();
    writeFileSync(join(h.dir, 'window.json'), gone);
    endFolder(h);
    expect(folders()).toEqual([]);
    const left = join(root, 'network', 'abcd.ended');
    mkdirSync(left);
    writeFileSync(join(left, 'window.json'), gone);
    const mine = captured();
    readsFolder(mine);
    endFolder(mine);
    const next = captureFolder(root);
    expect(folders().sort()).toEqual([basename(next.dir), `${basename(mine.dir)}.ended`].sort());
  });
});
