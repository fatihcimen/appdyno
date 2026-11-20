import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildScreen, renderFolded } from '@appdyno/core';
import type { Tree } from '@appdyno/protocol';
import { iosScreen } from '../src/platform-screen.js';

/** A screen of Settings, read on an iPhone 17 Pro simulator with iOS 27.2, as an answer lists it. */
const answer = (name: string) => {
  const t = JSON.parse(
    readFileSync(join(import.meta.dirname, `fixtures/ios-screens/${name}.json`), 'utf8'),
  ) as Tree;
  return renderFolded(buildScreen(t, { port: iosScreen, appId: 'com.apple.Preferences' }).list);
};

describe("iOS 27's Settings", () => {
  it('lists no mark at the end of a row, a button the system turns off: a touch reaches the row', () => {
    const text = answer('settings-location');
    expect(text).not.toContain('"chevron"');
    expect(text.split('\n').slice(3, 10)).toEqual([
      'cell x=201 clickable: ref "label" y',
      '@fvjt "Location Alerts" 214',
      '@aiej "App Clips" 363',
      '@d1bf "Share My Location" 415',
      '@njen "Siri" 467',
      '@z2j5 "System Services" 519',
      expect.stringMatching(/^@\w+ text "A purple arrow/),
    ]);
    // the answer said it in 1,334 characters, five of its lines a "chevron"
    expect(text.length).toBeLessThan(1_334 * 0.8);
  });

  it('lists each row once, by its cell, though a button of its words lies over the cell', () => {
    const text = answer('settings-about');
    expect(text).not.toMatch(/button "(Name|iOS Version|Capacity|chevron)/);
    expect(text).toContain('"Capacity, 494, 38 GB" 620');
    expect(text.match(/^@\w+ "/gm)).toHaveLength(11);
    // 1,009 characters, each row twice
    expect(text.length).toBeLessThan(1_009 * 0.6);
  });
});
