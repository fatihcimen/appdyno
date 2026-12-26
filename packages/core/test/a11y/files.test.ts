import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, encodePng, evaluate, writeScanFiles } from '../../src/index.js';
import { CONTEXT, OBSERVED } from './screen.js';

describe("a scan's folder", () => {
  it('keeps the scan with each criterion in EN 301 549, Section 508 and ADA, the screen, and a crop of each finding', () => {
    const { scan } = evaluate(OBSERVED, CONTEXT);
    // a white picture at 2 px a tap unit, of a screen 540 wide
    const png = encodePng({
      width: 1080,
      height: 1600,
      channels: 4,
      data: new Uint8Array(1080 * 1600 * 4).fill(255),
    });
    const folder = join(mkdtempSync(join(tmpdir(), 'appdyno-scan-')), 'a11y-x');
    const files = writeScanFiles(folder, scan, png, 540);
    const kept = JSON.parse(readFileSync(files.scan, 'utf8')) as {
      statement: string;
      criteria: { sc: string; outcome: string; en301549?: unknown; said?: string }[];
    };
    expect(kept.statement).toMatch(/^These are automated checks of what was on the screen\./);
    expect(kept.statement).toContain('which only a person can do');
    expect(kept.criteria.find((c) => c.sc === '1.4.3')?.en301549).toBeDefined();
    const passed = kept.criteria.find((c) => c.outcome === 'passed');
    expect(passed?.said).toBe('no failure found by these rules; further testing is needed');
    expect(files.screen && existsSync(files.screen)).toBe(true);
    // the faint text at 40,100 in tap units is at 80,200 in the picture, with 16 px round it
    const faint = scan.issues.find((f) => f.rule === 'text-contrast');
    const crop = decodePng(readFileSync(join(files.crops, `${faint?.id ?? ''}.png`)));
    expect(crop && [crop.width, crop.height]).toEqual([800 + 32, 32 + 32]);
    // its outline starts where the element does, 16 px in
    expect(
      crop && [...crop.data.subarray((16 * crop.width + 16) * 3, (16 * crop.width + 16) * 3 + 3)],
    ).toEqual([230, 0, 90]);
  });

  it('crops an element at the edge of the picture, and names no screen where the device gave no PNG', () => {
    const { scan } = evaluate(OBSERVED, CONTEXT);
    const edge = {
      ...scan,
      issues: scan.issues
        .slice(0, 1)
        .map((f) => ({ ...f, rect: { x: 0, y: 0, width: 10, height: 10 } })),
    };
    const png = encodePng({
      width: 200,
      height: 200,
      channels: 4,
      data: new Uint8Array(200 * 200 * 4).fill(255),
    });
    const folder = join(mkdtempSync(join(tmpdir(), 'appdyno-scan-')), 'a11y-y');
    const files = writeScanFiles(folder, edge, png, 100);
    const crop = decodePng(readFileSync(join(files.crops, `${edge.issues[0]?.id ?? ''}.png`)));
    expect(crop && [crop.width, crop.height]).toEqual([36, 36]);
    expect(crop && [...crop.data.subarray(0, 3)]).toEqual([230, 0, 90]);
    const bare = writeScanFiles(join(folder, '..', 'a11y-z'), scan);
    expect(bare.screen).toBeUndefined();
    expect(existsSync(bare.scan)).toBe(true);
  });
});
