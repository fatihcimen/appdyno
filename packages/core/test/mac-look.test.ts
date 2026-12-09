import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { judgeTextContrast, pictureOf, readContrast } from '../src/index.js';

/**
 * The Mac app's own words, read for contrast from the pictures its sweep takes (`APPDYNO_SWEEP_LOOK`), with the code
 * appdyno reads and judges an app's with (a11y-core §3.2, WCAG 1.4.3): the app checks itself as it checks others. Run
 * where a folder of the sweep's pictures is named, as the look book's script names one: `APPDYNO_MAC_LOOK=<folder>`.
 */
const folder = process.env.APPDYNO_MAC_LOOK ?? '';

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

/** Each label's text failed, read from the middle half of its height against the ring just outside it. */
function failedIn(png: Buffer, said: Said): string[] {
  const pic = pictureOf(png);
  if (!pic) return [`${said.surface} ${said.variant}: its picture could not be read`];
  const px = pic.img.width / said.window.w;
  return said.labels.flatMap((l) => {
    const frame = { x: (l.x - 2) * px, y: (l.y - 2) * px, w: (l.w + 4) * px, h: (l.h + 4) * px };
    const region = { x: l.x * px, y: (l.y + l.h / 4) * px, w: l.w * px, h: (l.h / 2) * px };
    const m = readContrast(pic, region, frame);
    if (typeof m === 'string') return [];
    // a bold line from 14 pt is large text, as any from 18 pt is
    const judged = judgeTextContrast(m, l.bold && l.size >= 14 ? Math.max(l.size, 18) : l.size);
    return judged === 'passed' || judged.outcome !== 'failed'
      ? []
      : [`${said.surface} ${said.variant}: “${l.text}” ${judged.message}`];
  });
}

describe.runIf(folder)(
  "the Mac app's own words, read for contrast from its sweep's pictures",
  () => {
    it('meet WCAG 1.4.3 on every surface, in each look', () => {
      const files = readdirSync(folder).filter((f) => f.endsWith('.json'));
      expect(files.length).toBeGreaterThan(0);
      const failed = files.flatMap((f) =>
        failedIn(
          readFileSync(join(folder, f.replace(/\.json$/, '.png'))),
          JSON.parse(readFileSync(join(folder, f), 'utf8')) as Said,
        ),
      );
      expect(failed).toEqual([]);
    });
  },
);
