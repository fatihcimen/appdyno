import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { hostCan } from '@appdyno/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '../../..');
const { infoPlist } = (await import(join(root, 'scripts/info-plist.mjs'))) as {
  infoPlist: (to: string, about: Record<string, string>) => void;
};
const viewer = join(root, 'mac/Viewer');
const DOMAIN = `dev.appdyno.language-test.${process.pid}`;
const COMPILE_MS = 120_000;

/** Says what a person would read: a word of the app's, one macOS writes in a panel, and the name of the bundle. */
const PROBE = `#import "Defaults.h"
#import "Words.h"
#import <Cocoa/Cocoa.h>
int main(void) {
  @autoreleasepool {
    MVTakeLanguages([NSProcessInfo.processInfo.arguments containsObject:@"--headless"]);
    [NSApplication sharedApplication];
    NSString *name = [NSBundle.mainBundle objectForInfoDictionaryKey:@"CFBundleDisplayName"];
    printf("%s|%s|%s", MVWord(@"Home").UTF8String, NSOpenPanel.openPanel.prompt.UTF8String, name.UTF8String);
  }
  return 0;
}
`;

/** macOS writes a panel's own words, and lists an app's languages in System Settings, by what the bundle says it speaks. */
describe.runIf(hostCan('window'))('the language of the app and of its window', () => {
  const temp = mkdtempSync(join(tmpdir(), 'appdyno-language-'));
  const bundles = { app: 'Appdyno', window: 'Appdyno Window' };
  const binary = (which: keyof typeof bundles) =>
    join(temp, `${bundles[which]}.app/Contents/MacOS/probe`);
  const run = (which: keyof typeof bundles, ...args: string[]) =>
    execFileSync(binary(which), args, {
      encoding: 'utf8',
      env: { ...process.env, APPDYNO_DEFAULTS: DOMAIN },
    });
  const says = (which: keyof typeof bundles, ...languages: string[]) =>
    run(which, '-AppleLanguages', `(${languages.join(',')})`);

  beforeAll(() => {
    const main = join(temp, 'probe.m');
    writeFileSync(main, PROBE);
    const shared = readdirSync(viewer).filter((f) => /^(Words\w*|Updates|Defaults)\.m$/.test(f));
    const words = ['-fobjc-arc', '-framework', 'AppKit', '-I', viewer, '-o', join(temp, 'probe')];
    execFileSync('xcrun', ['clang', ...words, main, ...shared.map((f) => join(viewer, f))]);
    for (const [which, folder] of Object.entries(bundles)) {
      const contents = join(temp, `${folder}.app/Contents`);
      mkdirSync(join(contents, 'MacOS'), { recursive: true });
      const about = { name: 'Appdyno', version: '1.0.0', icon: 'appdyno', minMacos: '13.5' };
      const own = { identifier: `${DOMAIN}.${which}`, executable: 'probe' };
      infoPlist(contents, { ...about, ...own, ...(which === 'window' && { folder }) });
      copyFileSync(join(temp, 'probe'), join(contents, 'MacOS/probe'));
    }
  }, COMPILE_MS);

  afterAll(() => {
    rmSync(temp, { recursive: true, force: true });
    // a panel keeps what it is by its bundle's id, whatever home it is given: this run's own go with it
    const kept = join(userInfo().homedir, 'Library/Preferences');
    for (const file of readdirSync(kept).filter((f) => f.startsWith(`${DOMAIN}.`))) {
      spawnSync('/usr/bin/defaults', ['delete', file.replace(/\.plist$/, '')]);
      rmSync(join(kept, file), { force: true });
    }
  });

  it.each(['app', 'window'] as const)(
    'is one for its words and for what macOS writes: %s',
    (which) => {
      expect(says(which, 'tr')).toBe('Ana Ekran|Aç|Appdyno');
      expect(says(which, 'en')).toBe('Home|Open|Appdyno');
      // the first of a person's languages that the app speaks, as macOS takes it
      expect(says(which, 'de', 'tr')).toBe('Ana Ekran|Aç|Appdyno');
      expect(says(which, 'de')).toBe('Home|Open|Appdyno');
    },
  );

  it('is what a person chose for Appdyno alone, in the window too', () => {
    const chosen = ['write', DOMAIN, 'AppleLanguages', '-array', 'tr'];
    execFileSync('/usr/bin/defaults', chosen);
    expect(run('window')).toBe('Ana Ekran|Aç|Appdyno');
    expect(says('window', 'en')).toBe('Home|Open|Appdyno');
  });

  it('is English with no window, where an agent reads what macOS says', () => {
    expect(run('window', '--headless', '-AppleLanguages', '(tr)')).toBe('Home|Open|Appdyno');
  });
});
