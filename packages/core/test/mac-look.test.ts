import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { judgeTextContrast, pictureOf, readContrast } from '../src/index.js';

/**
 * The Mac app's own words, read for contrast from the pictures its sweep takes (`APPDYNO_SWEEP_LOOK`), with the code
 * appdyno reads and judges an app's with (a11y-core §3.2, WCAG 1.4.3): the app checks itself as it checks others. Run
 * where a folder of the sweep's pictures is named, as the look book's script names one: `APPDYNO_MAC_LOOK=<folder>`;
 * `APPDYNO_MAC_LOOK_ONLY` takes the pictures whose names it matches, as `-(520|1240)$` the two widths, and from the
 * rest only the words those never read, as a row that only a wider window shows whole.
 */
const folder = process.env.APPDYNO_MAC_LOOK ?? '';
const only = new RegExp(process.env.APPDYNO_MAC_LOOK_ONLY ?? '');

/**
 * A label as the sweep writes it beside its picture: in points from the window's top left. `enabled: false`: the words
 * of a control that was off as it was pictured, which 1.4.3 exempts. `inactive: 'window'`: the words of a field in the
 * toolbar of a window that is not key, as the sweep pictures each, which macOS draws dimmed there.
 */
type Label = {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
  bold: boolean;
  enabled?: false;
  inactive?: 'window';
};
type Said = { surface: string; variant: string; window: { w: number; h: number }; labels: Label[] };

type Read = { failed: string[]; advisory: string[]; exempt: string[] };

/** A label by its surface, look, language and words, whatever the window's width. */
const keyOf = (said: Said, l: Label) =>
  `${said.surface}\n${said.variant.replace(/-\d+$/, '')}\n${l.text}`;

/**
 * Each label's text failed, read from the middle half of its height against the ring just outside it: 1.4.3's failures;
 * 1.4.6's (AAA, 7:1) where 1.4.3 is met, and each label of an inactive control, which are only said; and one macOS
 * dims in a toolbar behind, said as 1.4.6's are, with why.
 */
function failedIn(png: Buffer, said: Said): Read {
  const read: Read = { failed: [], advisory: [], exempt: [] };
  const pic = pictureOf(png);
  if (!pic) {
    read.failed.push(`${said.surface} ${said.variant}: its picture could not be read`);
    return read;
  }
  const px = pic.img.width / said.window.w;
  for (const l of said.labels) {
    const frame = { x: (l.x - 2) * px, y: (l.y - 2) * px, w: (l.w + 4) * px, h: (l.h + 4) * px };
    const region = { x: l.x * px, y: (l.y + l.h / 4) * px, w: l.w * px, h: (l.h / 2) * px };
    const m = readContrast(pic, region, frame);
    // a bold line from 14 pt is large text, as any from 18 pt is
    const judged =
      typeof m === 'string'
        ? undefined
        : judgeTextContrast(m, l.bold && l.size >= 14 ? Math.max(l.size, 18) : l.size);
    const line = `${said.surface} ${said.variant}: “${l.text}”`;
    if (l.enabled === false) {
      const how =
        judged === undefined ? 'not read' : judged === 'passed' ? 'passes' : judged.message;
      read.exempt.push(`inactive, exempt: ${line} ${how}`);
      continue;
    }
    if (judged === undefined || judged === 'passed' || judged.outcome !== 'failed') continue;
    if (l.inactive === 'window') {
      read.advisory.push(
        `window behind, advisory: ${line} ${judged.message}; a toolbar's field, which macOS dims in a window that is not key`,
      );
      continue;
    }
    if (judged.criteria?.includes('1.4.3')) read.failed.push(`${line} ${judged.message}`);
    else read.advisory.push(`1.4.6, advisory: ${line} ${judged.message}`);
  }
  return read;
}

describe.runIf(folder)(
  "the Mac app's own words, read for contrast from its sweep's pictures",
  () => {
    it('meet WCAG 1.4.3 on every surface, in each look', () => {
      const all = readdirSync(folder)
        .filter((f) => f.endsWith('.json'))
        .map((f) => ({ f, said: JSON.parse(readFileSync(join(folder, f), 'utf8')) as Said }));
      const chosen = all.filter(({ f }) => only.test(f.replace(/\.json$/, '')));
      expect(chosen.length).toBeGreaterThan(0);
      const seen = new Set(chosen.flatMap(({ said }) => said.labels.map((l) => keyOf(said, l))));
      const rest = all
        .filter(({ f }) => !only.test(f.replace(/\.json$/, '')))
        .map(({ f, said }) => ({
          f,
          said: { ...said, labels: said.labels.filter((l) => !seen.has(keyOf(said, l))) },
        }))
        .filter(({ said }) => said.labels.length);
      const read = [...chosen, ...rest].map(({ f, said }) =>
        failedIn(readFileSync(join(folder, f.replace(/\.json$/, '.png'))), said),
      );
      const advisory = read.flatMap((r) => r.advisory);
      const exempt = read.flatMap((r) => r.exempt);
      console.log(
        [
          ...advisory,
          `${exempt.length} labels of inactive controls, exempt:`,
          ...exempt,
          `${rest.reduce((n, { said }) => n + said.labels.length, 0)} words read in ${rest.length} pictures of other widths`,
        ].join('\n'),
      );
      expect(read.flatMap((r) => r.failed)).toEqual([]);
    });
  },
);
