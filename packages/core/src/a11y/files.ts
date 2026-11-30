import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { A11yScan } from '@appdyno/protocol';
import { strokeRect, cropImage } from '../png-marks.js';
import { decodePng, encodePng } from '../png.js';
import { countedCriteria, criterionRow, standardName } from './standards.js';

/** Around an element's crop, in the picture's pixels. */
const MARGIN = 16;
const OUTLINE = 3;
const MARK: [number, number, number] = [230, 0, 90];
/** What a criterion no rule failed is, by ACT: nothing more is said of it. */
const NOT_FAILED = 'no failure found by these rules; further testing is needed';

/** The folder a scan writes, under the one given: `a11y-<ISO time>`, with no character a disk refuses. */
export const scanFolderOf = (dir: string, at: string) => join(dir, `a11y-${at.replace(/:/g, '-')}`);

/** What a scan's file says of itself, every time: automated checks of one screen, and never a conformance claim. */
export function scanStatement(scan: A11yScan) {
  const wcag = scan.issues.filter((f) => f.class === 'wcag');
  const failed = wcag.filter((f) => f.outcome === 'failed').length;
  const levels = scan.standard.endsWith('aaa') ? 'Level A, AA and AAA' : 'Level A and AA';
  const n = countedCriteria(scan.standard).length;
  return `These are automated checks of what was on the screen. They found ${failed} failures against ${scan.tested.length} of the ${n} ${standardName(scan.standard).replace(/ AA+$/, '')} ${levels} success criteria; ${wcag.length - failed} findings need a person's judgement; the other ${scan.untested.length} criteria were not tested. Conformance needs every criterion evaluated over complete processes (WCAG 2.2 §5.2), which only a person can do.`;
}

/** The scan as a file reads alone: each criterion with its name, level, EN 301 549 clauses, Section 508 and ADA. */
export function scanFile(scan: A11yScan) {
  return {
    statement: scanStatement(scan),
    ...scan,
    criteria: scan.criteria.map((c) => {
      const row = criterionRow(c.sc);
      return {
        ...c,
        ...(row && {
          name: row.name,
          level: row.level,
          en301549: row.en301549,
          section508: row.section508,
          adaTitleII: row.adaTitleII,
          ...(row.nativeNote && { note: row.nativeNote }),
        }),
        ...(c.outcome === 'passed' && { said: NOT_FAILED }),
      };
    }),
  };
}

/**
 * A scan's full detail in `folder`: `scan.json`, `screen.png` as captured, and `crops/<id>[-<setting>].png`, each
 * finding's element with a margin, outlined. `tapWidth`: the screen's width in tap units, to find its pixels.
 */
export function writeScanFiles(folder: string, scan: A11yScan, png?: Buffer, tapWidth?: number) {
  const crops = join(folder, 'crops');
  mkdirSync(crops, { recursive: true });
  writeFileSync(join(folder, 'scan.json'), `${JSON.stringify(scanFile(scan), null, 2)}\n`);
  const img = png && decodePng(png);
  if (png) writeFileSync(join(folder, 'screen.png'), png);
  if (img && tapWidth) {
    const k = img.width / tapWidth;
    for (const f of scan.issues) {
      if (!f.rect) continue;
      const r = { x: f.rect.x * k, y: f.rect.y * k, w: f.rect.width * k, h: f.rect.height * k };
      const crop = cropImage(img, {
        x: r.x - MARGIN,
        y: r.y - MARGIN,
        w: r.w + 2 * MARGIN,
        h: r.h + 2 * MARGIN,
      });
      if (!crop.width || !crop.height) continue;
      // the element's corner in the crop, which the picture's edge may have cut nearer
      const x = Math.floor(r.x) - Math.max(0, Math.floor(r.x - MARGIN));
      const y = Math.floor(r.y) - Math.max(0, Math.floor(r.y - MARGIN));
      strokeRect(
        crop,
        {
          x,
          y,
          w: Math.min(Math.ceil(r.w), crop.width - x),
          h: Math.min(Math.ceil(r.h), crop.height - y),
        },
        OUTLINE,
        MARK,
      );
      const name = `${f.id}${f.variant ? `-${f.variant.setting}` : ''}.png`;
      writeFileSync(join(crops, name), encodePng(crop));
    }
  }
  return {
    scan: join(folder, 'scan.json'),
    ...(png && { screen: join(folder, 'screen.png') }),
    crops,
  };
}
