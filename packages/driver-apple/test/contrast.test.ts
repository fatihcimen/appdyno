import { describe, expect, it } from 'vitest';
import { encodePng, type Image } from '@appdyno/core';
import type { AuditIssue, Tree } from '@appdyno/protocol';
import { auditWithContrast, type AuditReads } from '../src/contrast.js';

/** A 3× picture of a 100×200 pt screen: white, faint strokes in the middle of a text at (10, 20, 80, 16) pt. */
function picture() {
  const img: Image = {
    width: 300,
    height: 600,
    channels: 3,
    data: new Uint8Array(300 * 600 * 3).fill(255),
  };
  for (let y = 72; y < 96; y++)
    for (let x = 48; x < 222; x++)
      if (x % 12 < 3) img.data.set([0xc8, 0xc8, 0xc8], (y * 300 + x) * 3);
  return encodePng(img);
}
const tree: Tree = {
  windows: [
    { type: 1, pkg: 'com.example', layer: 0, b: [0, 0, 100, 200], active: true, focused: true },
  ],
  nodes: [
    { p: -1, w: 0, c: 'Window', b: [0, 0, 100, 200], f: 17 },
    { p: 0, w: 0, c: 'StaticText', d: 'Soluk metin', b: [10, 20, 90, 36], f: 17 },
  ],
  truncated: false,
  elapsedMs: 1,
  hash: 'h',
};
const apple: AuditIssue = {
  type: 'contrast',
  rule: 'XCUIAccessibilityAuditType.contrast',
  message: 'Contrast failed',
  source: 'apple-audit',
  b: [10, 20, 90, 36],
};
const reads = (size = 'large', more: Partial<AuditReads> = {}): AuditReads => ({
  tree: () => Promise.resolve(tree),
  screenshot: () => Promise.resolve({ data: picture() }),
  screen: () => ({ w: 100, h: 200 }),
  setting: (name) => Promise.resolve(name === 'text_size' ? size : 'grayscale'),
  virtual: false,
  platform: () => Promise.resolve({ issues: [apple], truncated: false, elapsedMs: 5 }),
  ...more,
});

describe("iOS text contrast beside Apple's audit", () => {
  it("measures the static texts, gives Apple's issue its measure, and says the host's rule ran", async () => {
    const r = await auditWithContrast(reads(), {});
    expect(r).toMatchObject({ engine: 'platform', alsoRan: ['text-contrast'], read: { tree } });
    expect(r.issues.map((i) => [i.source, i.measured?.kind])).toEqual([
      ['apple-audit', 'contrast'],
      ['appdyno', 'contrast'],
    ]);
    expect(r.issues[1]?.measured).toMatchObject({
      fg: '#C8C8C8',
      bg: '#FFFFFF',
      colours: 'pixels',
    });
    expect(r.issues[1]?.measured).not.toHaveProperty('textSize');
  });

  it('takes no frame as a bound under the default text size, and reads nothing where contrast is not asked', async () => {
    const small = await auditWithContrast(reads('medium'), {});
    expect(small.issues.map((i) => i.measured)).toMatchObject([
      { textSize: 'unknown' },
      { textSize: 'unknown' },
    ]);
    let read = 0;
    const none = await auditWithContrast(
      reads('large', { tree: () => Promise.resolve((read++, tree)) }),
      { types: ['hitRegion'] },
    );
    expect(read).toBe(0);
    expect(none.alsoRan).toBeUndefined();
  });

  it("counts every text as not measured under a simulator's colour filter, which its picture shows", async () => {
    const r = await auditWithContrast(reads('large', { virtual: true }), {});
    expect(r.issues.map((i) => i.source)).toEqual(['apple-audit']);
    expect(r.issues[0]?.measured).toBeUndefined();
    expect(r.notMeasured).toEqual([{ rule: 'text-contrast', why: 'colours-altered', count: 1 }]);
  });
});
