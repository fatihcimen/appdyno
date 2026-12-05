import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hostCan } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import type { Simctl } from '../src/simctl.js';
import { SimulatorApps } from '../src/simulator-manage.js';

// macOS's plutil reads what simctl lists
describe.runIf(hostCan('iOS'))("a simulator's app icons", () => {
  it('are the largest each bundle holds as a file, by whatever name its icon set has, an iPad one left out, and none where it holds none', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'sim-icons-'));
    const bundle = (name: string, files: string[]) => {
      const at = join(folder, name);
      mkdirSync(at);
      for (const f of files) writeFileSync(join(at, f), 'png');
      return at;
    };
    const own = bundle('Fixture.app', [
      'AppIcon60x60@2x.png',
      'AppIcon60x60@3x.png',
      'AppIcon76x76@3x~ipad.png',
    ]);
    // an icon set named for the app, beside pictures that are no icon
    const named = bundle('Named.app', [
      'brand-app-icon60x60@2x.png',
      'brand-app-icon76x76@2x~ipad.png',
      'BannerIcon@2x.png',
      'Photo80x80@2x.png',
    ]);
    const settings = bundle('Preferences.app', ['Assets.car']);
    const listed = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>dev.appdyno.fixture</key><dict><key>Path</key><string>${own}</string></dict>
<key>dev.appdyno.named</key><dict><key>Path</key><string>${named}</string></dict>
<key>com.apple.Preferences</key><dict><key>Path</key><string>${settings}</string></dict>
<key>com.apple.gone</key><dict><key>Path</key><string>${join(folder, 'Gone.app')}</string></dict>
</dict></plist>`;
    const simctl = { exec: () => Promise.resolve(listed) } as unknown as Simctl;
    expect(await new SimulatorApps(simctl, 'UDID').icons()).toEqual({
      'dev.appdyno.fixture': join(own, 'AppIcon60x60@3x.png'),
      'dev.appdyno.named': join(named, 'brand-app-icon60x60@2x.png'),
    });
  });
});
