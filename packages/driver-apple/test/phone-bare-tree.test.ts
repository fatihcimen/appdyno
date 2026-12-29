import type { PictureText } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { bareTree, folded } from '../src/phone-bare-tree.js';

const SIZE = { w: 428, h: 926 };
const run = (text: string, y: number): PictureText => ({
  text,
  x: 0.05,
  y,
  w: 0.2,
  h: 0.02,
  confidence: 1,
});
const tree = (
  words: PictureText[],
  walk: { caption: string; identifier?: string }[] = [],
  size = SIZE,
) =>
  bareTree({
    words,
    walk,
    size,
    front: 'dev.appdyno.fixture',
    level: 'accurate',
    dark: false,
    elapsedMs: 1,
  });
const named = (t: ReturnType<typeof tree>) => t.nodes.slice(1).map((n) => [n.t, n.id ?? null]);

describe("an iPhone's screen read by its picture", () => {
  it("lists the scan's words at their places in the app's window, read by the picture", () => {
    const t = tree([run('Giriş yap', 0.1)]);
    expect(t.windows[0]?.pkg).toBe('dev.appdyno.fixture');
    expect(t.picture).toBe('accurate');
    expect(t.nodes[1]).toMatchObject({ c: 'PictureText', t: 'Giriş yap', b: [21, 93, 107, 111] });
    expect(t.dark).toBeUndefined();
  });

  it("takes the walk's id for the same words, and the walk's words where only marks differ", () => {
    const t = tree(
      [run('Form', 0.1), run('Iptal', 0.2), run('Odeme yöntemi', 0.3)],
      [
        { caption: 'Form', identifier: 'open_form' },
        { caption: 'İptal', identifier: 'tr_cancel' },
        { caption: 'Ödeme yöntemi ', identifier: 'tr_payment' },
      ],
    );
    expect(named(t)).toEqual([
      ['Form', 'open_form'],
      ['İptal', 'tr_cancel'],
      ['Ödeme yöntemi', 'tr_payment'],
    ]);
  });

  it('names the same words first, before any that only folding makes the same', () => {
    const t = tree([run('Ilık', 0.1), run('Ilik', 0.2)], [{ caption: 'Ilik', identifier: 'b' }]);
    expect(named(t)).toEqual([
      ['Ilık', null],
      ['Ilik', 'b'],
    ]);
  });

  it('leaves two runs that only folding makes the same as the scan read them', () => {
    const t = tree([run('Iptal', 0.1), run('iptal', 0.2)], [{ caption: 'İptal', identifier: 'x' }]);
    expect(named(t)).toEqual([
      ['Iptal', null],
      ['iptal', null],
    ]);
  });

  it('names nothing the picture shows no words for, and the home screen app where no app is in front', () => {
    const t = bareTree({
      words: [],
      walk: [{ caption: 'x-mark', identifier: 'close' }],
      size: SIZE,
      front: undefined,
      level: 'fast',
      dark: true,
      elapsedMs: 1,
    });
    expect(t.nodes).toHaveLength(1);
    expect(t.windows[0]?.pkg).toBe('com.apple.springboard');
    expect(t.dark).toBe(true);
  });

  it("leaves out the status bar's words, which are the system's", () => {
    const t = tree([
      { ...run('03:38', 0.018), h: 0.02 },
      { ...run('Back', 0.064), h: 0.022 },
    ]);
    expect(named(t)).toEqual([['Back', null]]);
  });

  it('leaves nothing out of the top of a screen on its side, which has no status bar there', () => {
    const top = { ...run('Details', 0.02), h: 0.02 };
    expect(named(tree([top], [], { w: 926, h: 428 }))).toEqual([['Details', null]]);
  });

  it('folds marks and the dot of an i, and nothing else', () => {
    expect(folded('İptal')).toBe(folded('Iptal'));
    expect(folded('Çıkış')).toBe('cikis');
    expect(folded('Gönder')).not.toBe(folded('Gander'));
  });
});
