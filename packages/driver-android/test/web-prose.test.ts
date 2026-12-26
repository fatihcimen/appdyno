import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildScreen, renderFolded, selectIn } from '@appdyno/core';
import type { Tree } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { androidScreen } from '../src/index.js';

/** A page in Chrome on an Android 17 emulator, as the agent read it. */
const read = (name: string) => {
  const tree = JSON.parse(
    readFileSync(join(import.meta.dirname, `fixtures/web/${name}.json`), 'utf8'),
  ) as Tree;
  const screen = buildScreen(tree, { port: androidScreen });
  return { screen, said: renderFolded(screen.list, undefined, screen.prose) };
};

describe('a web page in Chrome', () => {
  it('says a section as its headings, which Chrome marks, and its paragraphs with their links in place', () => {
    const { screen, said } = read('chrome-section');
    const refOf = (text: string) => selectIn(screen.list, { text, role: 'tappable' })[0]?.ref ?? '';
    expect(said).toMatch(/^@\S+ heading "Names" \d+,\d+ web$/m);
    expect(said).not.toMatch(/text "Names"/);
    expect(said).toContain(
      `"The first known name of the city is" ${refOf('Byzantium')} "Byzantium" "(" ${refOf('Ancient Greek')} "Ancient Greek" ": Βυζάντιον, Byzántion), the name given to it at its foundation by"`,
    );
    // a footnote's link stands where the page has it, and its marks get no line
    expect(said).toContain(
      `"colonists around 657 BC." ${refOf('[24]')} "[24]" ${refOf('[25]')} "[25]"`,
    );
    expect(said).not.toMatch(/text "\[" /);
    expect(screen.list).toHaveLength(150);
    expect(said.length).toBeLessThan(2_200);
  });

  it('keeps the fields, choices and button of a form on lines of their own', () => {
    const { said } = read('chrome-form');
    expect(said).toMatch(/^@\S+ textField "Customer name:" \d+,\d+ clickable web$/m);
    expect(said).toMatch(/^@\S+ button "Submit order" \d+,\d+ clickable web$/m);
    expect(said).toMatch(/^radio x=\d+ clickable web: ref "label" y$/m);
    expect(said).not.toContain('a web paragraph');
  });
});
