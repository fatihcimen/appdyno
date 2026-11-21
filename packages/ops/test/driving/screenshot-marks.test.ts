import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodePng, encodePng, must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { connect } from './shared.js';

/** A device whose picture is a grey screen as large as asked, of its 1080 by 2400 in tap units, as a PNG. */
class Pictured extends FakeDevice {
  asked: (number | undefined)[] = [];
  override screenshot(o: { format?: 'png' | 'jpeg'; maxPx?: number } = {}) {
    this.asked.push(o.maxPx);
    const by = Math.min(1, (o.maxPx ?? 2400) / 2400);
    const [width, height] = [Math.round(1080 * by), Math.round(2400 * by)];
    const data = encodePng({
      width,
      height,
      channels: 4,
      data: new Uint8Array(width * height * 4).fill(128),
    });
    return Promise.resolve({
      meta: { w: width, h: height, format: o.format ?? 'jpeg', bytes: data.length },
      data,
    });
  }
}

const refOf = (text: string, words: string) =>
  must(new RegExp(`(@[a-z0-9]+(?:-\\d+)?) [a-zA-Z]+ "${words}"`).exec(text)?.[1], words);

describe('a screenshot of one element, or with refs drawn', () => {
  it('cuts the picture to the element and its margin, and says where its pixels are tapped', async () => {
    const d = new Pictured();
    const { call } = await connect(d);
    const ref = refOf((await call('read_screen')).text, 'Form');
    const shot = await call('take_screenshot', { ref });
    // the button is 1080 by 100 at 0,300: with 12 round it, 1080 by 124 from 0,288, 800 pixels wide
    expect(d.asked.at(-1)).toBe(1778);
    expect(shot.done).toMatch(
      new RegExp(
        `^image 800x93 px, \\d+ B; ${ref} and 12 round it, from 0,288 in tap units: its pixel x,y is tapped at 0 \\+ x × 1.350, 288 \\+ y × 1.350$`,
      ),
    );
    const img = must(decodePng(Buffer.from(must(shot.picture, 'its image'), 'base64')), 'a PNG');
    expect([img.width, img.height, img.channels]).toEqual([800, 93, 3]);
    // a pixel to a tap unit: the device's own picture at full size
    await call('take_screenshot', { ref, points: true });
    expect(d.asked.at(-1)).toBe(2400);
  });

  it("draws each element's outline and ref, and refuses a stale ref and what it cannot join", async () => {
    const d = new Pictured();
    const { call } = await connect(d);
    const text = (await call('read_screen')).text;
    const shot = await call('take_screenshot', { marks: true });
    expect(shot.done).toMatch(
      /^image 360x800 px, \d+ B; its pixel x,y is tapped at x × 3.000, y × 3.000; each element's outline and ref drawn$/,
    );
    const img = must(decodePng(Buffer.from(must(shot.picture, 'its image'), 'base64')), 'a PNG');
    // the Form button's outline, at 0,100 in pixels, in the marks' ink, and its ref's ground beside it
    const at = (x: number, y: number) => [
      ...img.data.subarray((y * 360 + x) * 3, (y * 360 + x) * 3 + 3),
    ];
    expect(at(0, 100)).toEqual([230, 0, 126]);
    expect(at(180, 120)).toEqual([128, 128, 128]);
    expect(refOf(text, 'Form')).toMatch(/^@/);
    expect((await call('take_screenshot', { ref: '@zzzz' })).text).toMatch(/^STALE: /);
    expect((await call('take_screenshot', { marks: true, strip: true })).text).toBe(
      'INVALID_ARGUMENT: ref and marks take no watchMs or strip',
    );
    // to a file, as a command line's --out asks: the PNG there, and no image beside it with inline false
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-marks-'));
    const file = join(dir, 'form.png');
    const saved = await call('take_screenshot', { ref: refOf(text, 'Form'), file, inline: false });
    expect([saved.text.startsWith(`saved ${file}: image 800x93 px`), saved.images]).toEqual([
      true,
      0,
    ]);
    expect(decodePng(readFileSync(file))?.width).toBe(800);
    expect((await call('take_screenshot', { marks: true, file })).text).toMatch(/is there already/);
    expect((await call('take_screenshot', { marks: true, file: join(dir, 'a.jpg') })).text).toMatch(
      /ref and marks save a \.png/,
    );
    rmSync(dir, { recursive: true, force: true });
  });
});
