import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { judgeTextContrast, pictureOf, readContrast } from '../src/index.js';

/**
 * The Mac app's own words, read for contrast from the pictures its sweep takes (`APPDYNO_SWEEP_LOOK`), with the code
 * appdyno reads and judges an app's with (a11y-core §3.2, WCAG 1.4.3): the app checks itself as it checks others. Run
 * where a folder of the sweep's pictures is named, as the look book's script names one: `APPDYNO_MAC_LOOK=<folder>`;
 * `APPDYNO_MAC_LOOK_ONLY` takes only the pictures whose names it matches, as `-(520|1240)$` the two widths.
 */
const folder = process.env.APPDYNO_MAC_LOOK ?? '';
const only = new RegExp(process.env.APPDYNO_MAC_LOOK_ONLY ?? '');

/** A label as the sweep writes it beside its picture: in points from the window's top left. */
type Label = {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
  bold: boolean;
};
type Said = { surface: string; variant: string; window: { w: number; h: number }; labels: Label[] };

/**
 * Each label's text failed, read from the middle half of its height against the ring just outside it: 1.4.3's failures,
 * and 1.4.6's (AAA, 7:1) where 1.4.3 is met, which are only said.
 */
function failedIn(png: Buffer, said: Said): { failed: string[]; advisory: string[] } {
  const pic = pictureOf(png);
  if (!pic)
    return {
      failed: [`${said.surface} ${said.variant}: its picture could not be read`],
      advisory: [],
    };
  const px = pic.img.width / said.window.w;
  const failed: string[] = [];
  const advisory: string[] = [];
  for (const l of said.labels) {
    const frame = { x: (l.x - 2) * px, y: (l.y - 2) * px, w: (l.w + 4) * px, h: (l.h + 4) * px };
    const region = { x: l.x * px, y: (l.y + l.h / 4) * px, w: l.w * px, h: (l.h / 2) * px };
    const m = readContrast(pic, region, frame);
    if (typeof m === 'string') continue;
    // a bold line from 14 pt is large text, as any from 18 pt is
    const judged = judgeTextContrast(m, l.bold && l.size >= 14 ? Math.max(l.size, 18) : l.size);
    if (judged === 'passed' || judged.outcome !== 'failed') continue;
    const line = `${said.surface} ${said.variant}: “${l.text}” ${judged.message}`;
    if (judged.criteria?.includes('1.4.3')) failed.push(line);
    else advisory.push(`1.4.6, advisory: ${line}`);
  }
  return { failed, advisory };
}

describe.runIf(folder)(
  "the Mac app's own words, read for contrast from its sweep's pictures",
  () => {
    it('meet WCAG 1.4.3 on every surface, in each look', () => {
      const files = readdirSync(folder).filter(
        (f) => f.endsWith('.json') && only.test(f.replace(/\.json$/, '')),
      );
      expect(files.length).toBeGreaterThan(0);
      const read = files.map((f) =>
        failedIn(
          readFileSync(join(folder, f.replace(/\.json$/, '.png'))),
          JSON.parse(readFileSync(join(folder, f), 'utf8')) as Said,
        ),
      );
      const advisory = read.flatMap((r) => r.advisory);
      if (advisory.length) console.log(advisory.join('\n'));
      expect(read.flatMap((r) => r.failed)).toEqual([]);
    });
  },
);
