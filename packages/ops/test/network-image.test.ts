import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Folder, type NetworkDetail, type NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { detailLines } from '../src/network-answer.js';
import { harOf } from '../src/network-har.js';

const DOT = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/** What appdyno's proxy keeps of one request, as its folder writes it. */
function kept(f: Folder, dir: string, ...sides: Parameters<Folder['keep']>) {
  return JSON.parse(
    readFileSync(join(dir, 'bodies', `${String(f.keep(...sides))}.json`), 'utf8'),
  ) as NetworkDetail;
}

describe("a picture a capture keeps, for a person's window", () => {
  it('is kept whole within the cap, each way, and not where it was cut, past the cap, or written as text', () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-image-'));
    mkdirSync(join(dir, 'bodies'));
    const f = new Folder(dir);
    const none = { headers: {}, size: 0 };
    const png = { headers: {}, type: 'image/png', body: DOT, size: DOT.length };
    expect(kept(f, dir, png, png)).toMatchObject({
      requestImage: DOT.toString('base64'),
      responseImage: DOT.toString('base64'),
      responseBodySize: DOT.length,
    });
    // a photo is seldom 64 kB: one is kept to 4 MB, and one that came cut would not draw
    const photo = Buffer.alloc(300_000);
    expect(
      kept(f, dir, none, { ...png, body: photo, size: photo.length }).responseImage,
    ).toHaveLength(400_000);
    const cut = kept(f, dir, none, { ...png, size: 70 * 1024 });
    const large = Buffer.alloc(4 * 1024 * 1024 + 1);
    const past = kept(f, dir, none, { ...png, body: large, size: large.length });
    const svg = kept(f, dir, none, {
      headers: {},
      type: 'image/svg+xml',
      body: Buffer.from('<svg/>'),
      size: 6,
    });
    expect([cut.responseImage, past.responseImage, svg.responseImage]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    expect(svg.responseBody).toBe('<svg/>');
    expect(cut).not.toHaveProperty('note');
  });

  it('has 20 MB of its own, so that pictures past them leave a text body an agent reads as it was', () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-image-'));
    mkdirSync(join(dir, 'bodies'));
    const f = new Folder(dir);
    const none = { headers: {}, size: 0 };
    const full = Buffer.alloc(64 * 1024);
    const picture = { headers: {}, type: 'image/jpeg', body: full, size: full.length };
    let last = kept(f, dir, none, picture);
    for (let i = 0; i < 330; i++) last = kept(f, dir, none, picture);
    expect(last).not.toHaveProperty('responseImage');
    expect(last).not.toHaveProperty('note');
    // the long ones have 40 MB, which leaves the short ones theirs
    const g = new Folder(dir, 'long');
    const photo = { ...picture, body: Buffer.alloc(4 * 1024 * 1024), size: 4 * 1024 * 1024 };
    const photos = Array.from({ length: 11 }, () => kept(g, dir, none, photo));
    expect(photos.map((d) => 'responseImage' in d)).toEqual([
      ...Array<boolean>(10).fill(true),
      false,
    ]);
    expect(kept(g, dir, none, picture)).toHaveProperty('responseImage');
    const json = Buffer.from('{"ok":true}');
    const after = kept(f, dir, none, {
      headers: {},
      type: 'application/json',
      body: json,
      size: json.length,
    });
    expect(after).toMatchObject({ responseBody: '{"ok":true}' });
    expect(after).not.toHaveProperty('note');
  });

  it("changes nothing of what an agent reads of the request, nor of its HAR: a picture's type and size, never its pixels", async () => {
    const e: NetworkEntry = {
      id: 3,
      method: 'GET',
      url: 'https://cdn.test/a.png',
      status: 200,
      ms: 4,
      bytes: DOT.length,
    };
    const d: NetworkDetail = {
      requestHeaders: {},
      responseHeaders: { 'Content-Type': 'image/png' },
      responseBodySize: DOT.length,
    };
    const drawn = { ...d, responseImage: DOT.toString('base64') };
    const same = (t: string) => t;
    expect(detailLines(e, drawn, same)).toEqual(detailLines(e, d, same));
    expect(detailLines(e, drawn, same).join('\n')).toContain('image/png');
    const har = async (detail: NetworkDetail) =>
      JSON.stringify(await harOf([e], () => Promise.resolve(detail), same));
    expect(await har(drawn)).toBe(await har(d));
  });
});
