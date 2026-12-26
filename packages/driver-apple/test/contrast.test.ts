import { describe, expect, it } from 'vitest';
import { encodePng, must, type Image } from '@appdyno/core';
import type { AuditIssue, Tree } from '@appdyno/protocol';
import { auditWithContrast, type AuditReads } from '../src/contrast.js';

/**
 * A 3× picture of a 100×200 pt screen: white, faint strokes in the middle of a text at (10, 20, 80, 16) pt, and a
 * switch's green track over the left of (10, 60, 51, 31) pt.
 */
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
  for (let y = 186; y < 267; y++)
    for (let x = 36; x < 100; x++) img.data.set([0x34, 0xc7, 0x59], (y * 300 + x) * 3);
  return encodePng(img);
}
const tree: Tree = {
  windows: [
    { type: 1, pkg: 'com.example', layer: 0, b: [0, 0, 100, 200], active: true, focused: true },
  ],
  nodes: [
    { p: -1, w: 0, c: 'Window', b: [0, 0, 100, 200], f: 17 },
    { p: 0, w: 0, c: 'StaticText', d: 'Soluk metin', b: [10, 20, 90, 36], f: 17 },
    // its value is its state, no words it draws (review 9: read as the text "1" at 2.22:1)
    { p: 0, w: 0, c: 'Switch', d: 'Wi-Fi', t: '1', b: [10, 60, 61, 91], f: 17 },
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

  it('counts every text as not measured where the colour filter cannot be read (review 16)', async () => {
    const unread = (setting: AuditReads['setting']) =>
      auditWithContrast(reads('large', { virtual: true, setting }), {});
    const failing = await unread((name) =>
      name === 'text_size' ? Promise.resolve('large') : Promise.reject(new Error('no plist')),
    );
    expect(failing.notMeasured).toEqual([
      { rule: 'text-contrast', why: 'colours-unknown', count: 1 },
    ]);
    const empty = await unread((name) => Promise.resolve(name === 'text_size' ? 'large' : ''));
    expect(empty.notMeasured).toEqual([
      { rule: 'text-contrast', why: 'colours-unknown', count: 1 },
    ]);
    const none = await unread((name) => Promise.resolve(name === 'text_size' ? 'large' : 'none'));
    expect(none.notMeasured).toBeUndefined();
    expect(none.issues.map((i) => i.source)).toEqual(['apple-audit', 'appdyno']);
  });

  it('counts a text under the keyboard, a bar or the scrim of an alert or a sheet as covered (review 12)', async () => {
    const over = async (...nodes: Tree['nodes']) => {
      const t = { ...tree, nodes: [...tree.nodes, ...nodes] };
      const r = await auditWithContrast(reads('large', { tree: () => Promise.resolve(t) }), {});
      return [r.issues.map((i) => i.source), r.notMeasured] as const;
    };
    const covered = [['apple-audit'], [{ rule: 'text-contrast', why: 'covered', count: 1 }]];
    expect(await over({ p: 0, w: 0, c: 'NavigationBar', b: [0, 0, 100, 44], f: 17 })).toEqual(
      covered,
    );
    expect(await over({ p: 0, w: 0, c: 'Keyboard', b: [0, 30, 100, 200], f: 17 })).toEqual(covered);
    expect(await over({ p: 0, w: 0, c: 'Alert', b: [10, 100, 90, 160], f: 17 })).toEqual(covered);
    // a bar that only touches it, a sheet that holds it and a toolbar that holds the page cover nothing
    const t = { ...tree, nodes: [...tree.nodes] };
    t.nodes.splice(1, 0, { p: 0, w: 0, c: 'Sheet', b: [0, 0, 100, 200], f: 17 });
    t.nodes[2] = { ...must(t.nodes[2], 'the text'), p: 1 };
    t.nodes[3] = { ...must(t.nodes[3], 'the switch'), p: 1 };
    t.nodes.push({ p: 0, w: 0, c: 'TabBar', b: [0, 35, 100, 80], f: 17 });
    // SwiftUI's toolbar that holds the page, the size of the screen
    t.nodes.push({ p: 0, w: 0, c: 'Toolbar', b: [0, 0, 100, 200], f: 17 });
    const held = await auditWithContrast(reads('large', { tree: () => Promise.resolve(t) }), {});
    expect(held.notMeasured).toBeUndefined();
    expect(held.issues.map((i) => i.source)).toEqual(['apple-audit', 'appdyno']);
  });
});
