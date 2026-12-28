import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { hostCan } from '../src/host.js';
import { must } from '../src/must.js';
import { viewerFiles, viewerSource } from '@appdyno/testing/viewer-sources.js';

/** A Mac at the floor is one nobody here has, so what it lacks fails nowhere but on its owner's screen. */
const root = join(import.meta.dirname, '../../..');
const viewer = join(root, 'mac/Viewer');
const floor = must(
  /^export const MIN_MACOS = '([\d.]+)';$/m.exec(
    readFileSync(join(root, 'scripts/signing.mjs'), 'utf8'),
  )?.[1],
  'MIN_MACOS in signing.mjs',
);
const sources = viewerFiles();
const SYMBOLS =
  '/System/Library/PrivateFrameworks/SFSymbols.framework/Versions/A/Resources/CoreGlyphs.bundle/Contents/Resources/name_availability.plist';
const COMPILE_MS = 300_000;
/** How many compilers share its files. */
const AT_ONCE = 4;
/** Names the window's own code uses for something else, which a newer symbol happens to have too. */
const NOT_SYMBOLS = new Set(['accessibility', 'siri', 'voiceover', 'numbers', 'left', 'right']);

describe.runIf(hostCan('window'))(`the viewer at macOS ${floor}`, () => {
  it(
    'calls nothing newer without a guard: it would end the process there',
    async () => {
      // its Swift is always compiled for the floor, where a newer call with no guard is an error
      const files = sources.filter((f) => f.endsWith('.m'));
      // side by side: one compiler over all of them took 105 s by itself, and past its limit beside the self test
      const said = await Promise.all(
        Array.from({ length: AT_ONCE }, (_, at) =>
          promisify(execFile)(
            'xcrun',
            [
              'clang',
              '-fobjc-arc',
              '-fsyntax-only',
              `-mmacosx-version-min=${floor}`,
              '-Wunguarded-availability',
              '-Wunguarded-availability-new',
              ...files.filter((_file, i) => i % AT_ONCE === at),
            ],
            { cwd: viewer, maxBuffer: 64 * 1024 * 1024 },
          ),
        ),
      );
      const stderr = said.map((one) => one.stderr).join('\n');
      expect(stderr.split('\n').filter((line) => line.includes('is only available'))).toEqual([]);
    },
    COMPILE_MS,
  );

  it('asks for a symbol whose name it is given by the one way that knows the older ones', () => {
    const direct = /imageWithSystemSymbolName:(?!@")|systemSymbolName: (?!@?")/;
    expect(sources.filter((f) => f !== 'Style.m' && direct.test(viewerSource(f)))).toEqual([]);
  });

  it.skipIf(!existsSync(SYMBOLS))(
    'has an older symbol for each that is newer: none draws blank',
    () => {
      const table = JSON.parse(
        execFileSync('plutil', ['-convert', 'json', '-o', '-', SYMBOLS], {
          encoding: 'utf8',
          maxBuffer: 64 * 1024 * 1024,
        }),
      ) as { symbols: Record<string, string>; year_to_release: Record<string, { macOS: string }> };
      const texts = sources.map(viewerSource);
      const said = new Set(
        texts.flatMap((t) =>
          // a name in a table of C's or in Swift has no `@` before it, and a few symbols are of one word
          [...t.matchAll(/"([a-z0-9]+(?:\.[a-z0-9]+)*)"/g)].map((m) => must(m[1], 'a name')),
        ),
      );
      const newer = (name: string | undefined) => {
        const year = name && table.symbols[name];
        const since = year ? must(table.year_to_release[year], year).macOS : '0';
        return Number.parseFloat(since) > Number.parseFloat(floor);
      };
      const style = readFileSync(join(viewer, 'Style.m'), 'utf8');
      const older = new Map(
        [...style.matchAll(/@"([a-z0-9.]+)": @"([a-z0-9.]+)"/g)].map(
          ([, name = '', stands = '']) => [name, stands],
        ),
      );
      expect(
        [...said].filter((name) => newer(name) && !NOT_SYMBOLS.has(name) && !older.has(name)),
      ).toEqual([]);
      expect(
        [...older].filter(
          ([name, stands]) => newer(name) && (!table.symbols[stands] || newer(stands)),
        ),
      ).toEqual([]);
    },
  );
});
