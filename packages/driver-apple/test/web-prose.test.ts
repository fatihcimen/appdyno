import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildScreen, renderFolded, selectIn } from '@appdyno/core';
import type { Tree } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { iosScreen } from '../src/index.js';

/** A page in Safari on an iPhone 17 Pro simulator with iOS 27.2, as its runner read it. */
const recorded = (name: string) =>
  JSON.parse(
    readFileSync(join(import.meta.dirname, `fixtures/ios-screens/${name}.json`), 'utf8'),
  ) as Tree;

const read = (name: string) => {
  const screen = buildScreen(recorded(name), { port: iosScreen });
  return { screen, said: renderFolded(screen.list, undefined, screen.prose) };
};

describe('a web page in Safari', () => {
  const { screen, said } = read('safari-article');
  const refOf = (text: string, role: string) => selectIn(screen.list, { text, role })[0]?.ref ?? '';

  it('says an article as its heading and paragraphs, each link by its ref in its place', () => {
    expect(said).toMatch(/^@\S+ heading "Istanbul" \d+,\d+ web$/m);
    const lead = said.split('\n').find((l) => l.startsWith('p ') && l.includes('historically'));
    expect(lead).toContain(
      `"Istanbul," ${refOf('[b]', 'link')} "[b]" "historically known as" ${refOf('Constantinople', 'link')} "Constantinople"`,
    );
    expect(lead).toContain(`${refOf('Bosphorus', 'link')} "Bosphorus"`);
    // the whole text, where a line of its own was cut at 60 characters
    expect(lead).toContain('is coterminous with Istanbul Province."');
  });

  it("says no landmark, a footnote's marks or a heading's own text again", () => {
    expect(said).not.toMatch(/"(banner|main|note|search)"/);
    expect(said).not.toMatch(/text "(\[|b\])" |text "Istanbul" 67,/);
    expect(said).toMatch(/^@\S+ text "navigation" 26,89 web$/m);
  });

  it('keeps the list whole, and costs some half of a line to an element', () => {
    expect(screen.list).toHaveLength(105);
    expect(selectIn(screen.list, { text: 'historically known as' })).toHaveLength(1);
    expect(said.split('\n')[0]).toMatch(
      /^105 elements: .*; p x,y "words" ref "link": a web paragraph$/,
    );
    expect(said.length).toBeLessThan(1_900);
  });

  it("says a list item by item, with no line for an item's mark", () => {
    const list = read('safari-list');
    expect(list.said).not.toMatch(/"•"/);
    expect(list.said).toMatch(/^@\S+ link "Galata Tower" \d+,\d+ clickable web$/m);
    expect(list.said).toMatch(
      /^p \d+,\d+ @\S+ "Galata Bridge" ", the first bascule bridge in the world"$/m,
    );
    expect(list.said).toMatch(/^@\S+ heading "Galata \(disambiguation\)" /m);
    // an item's own list is a line of its own, where it starts below what came before it
    expect(list.said).toMatch(/"Minoa Pediada" ", Heraklion regional unit"$/m);
    expect(list.said).toMatch(
      /^p \d+,\d+ @\S+ "Galatas Palace" ", a Minoan archaeological site"$/m,
    );
  });
});
