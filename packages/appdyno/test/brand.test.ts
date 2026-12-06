import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, must, onMac } from '@appdyno/core';

type Point = [number, number];
const root = join(import.meta.dirname, '../../..');
const art = (await import(join(root, 'scripts/icon-art.mjs'))) as {
  GENERATED: Record<string, string>;
  macIcon(px: number, faces: { face: string; tight: string }): string;
};
const dmg = (await import(join(root, 'scripts/dmg-art.mjs'))) as {
  luminance(color: string): number;
  dmgBackground(scale: number, dragon: string): string;
  dmgSettings(files: { app: string; icon: string; background: string }): Record<string, unknown>;
  DMG: {
    size: Point;
    title: number;
    icon: number;
    text: number;
    app: Point;
    applications: Point;
    hidden: Point;
  };
};

describe('the icon', () => {
  it.each(Object.keys(art.GENERATED))('%s is what the source draws', (path) => {
    expect(readFileSync(join(root, path), 'utf8')).toBe(art.GENERATED[path]);
  });

  it('has a picture for each generated image, none without its source', () => {
    for (const path of [
      'ios/Branding/AppIcon60x60@2x.png',
      'ios/Branding/AppIcon60x60@3x.png',
      'mac/Viewer/tile.png',
      'docs/images/social.png',
    ])
      expect(existsSync(join(root, path))).toBe(true);
  });

  it('wears the colours of the hub', () => {
    const palette = readFileSync(join(root, 'mac/Viewer/Palette.m'), 'utf8');
    const source = readFileSync(join(root, 'scripts/icon-art.mjs'), 'utf8');
    for (const [, name, value] of source.matchAll(/^const (\w+) = '#([0-9A-F]{6})';$/gm)) {
      if (name !== 'WHITE') expect(palette).toContain(`0x${String(value)}`);
    }
  });

  it("shows Dyno's head alone at 64 px and below: the chest turns to a smudge there", () => {
    const faces = { face: 'LARGE', tight: 'TIGHT' };
    for (const px of [16, 32, 64]) expect(art.macIcon(px, faces)).toContain('base64,TIGHT"');
    for (const px of [128, 256, 512, 1024])
      expect(art.macIcon(px, faces)).toContain('base64,LARGE"');
  });

  it('keeps colours of an earlier life out of every tracked text', () => {
    const [old, older] = [['5D3E', 'BC'].join(''), ['FFD3', '00'].join('')] as const;
    const found = spawnSync('git', ['grep', '-Iil', '-e', old, '-e', older], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(found.stdout).toBe('');
  });
});

describe("the disk image's window", () => {
  const { size, title, icon, text, app, applications, hidden } = dmg.DMG;

  it('holds every item, the hidden two too: Finder lays one out below as room to scroll to', () => {
    // an item's box as Finder said it through Accessibility, its name under it, and the 10 points it keeps below the last
    for (const [x, y] of [app, applications, hidden]) {
      expect(x - 95).toBeGreaterThanOrEqual(0);
      expect(x + 95).toBeLessThanOrEqual(size[0]);
      expect(y - 72).toBeGreaterThanOrEqual(0);
      expect(y + 114 + 10).toBeLessThanOrEqual(size[1]);
    }
  });

  it('is one composition about its middle: the app as far left of it as Applications is right', () => {
    expect(app[0] + applications[0]).toBe(size[0]);
    expect(app[1]).toBe(applications[1]);
    expect(hidden[0]).toBe(size[0] / 2);
    // and room between the two for the dragon that stands there
    expect(applications[0] - app[0]).toBeGreaterThanOrEqual(icon * 2);
  });

  it('tells dmgbuild to hide the extension of the app, and where each item stands', () => {
    const settings = dmg.dmgSettings({
      app: '/built/Appdyno.app',
      icon: '/built/appdyno.icns',
      background: '/art/background.png',
    });
    expect(settings).toMatchObject({
      files: ['/built/Appdyno.app'],
      symlinks: { Applications: '/Applications' },
      // the name under the icon reads Appdyno; scripts/build-app.mjs holds the flag on the image it built
      hide_extensions: ['Appdyno.app'],
      icon: '/built/appdyno.icns',
      background: '/art/background.png',
      icon_size: icon,
      text_size: text,
      window_rect: [
        [200, 120],
        [size[0], size[1] + title],
      ],
      icon_locations: {
        'Appdyno.app': app,
        Applications: applications,
        '.background.tiff': hidden,
        '.VolumeIcon.icns': hidden,
      },
    });
    const build = readFileSync(join(root, 'scripts/build-app.mjs'), 'utf8');
    expect(build).toContain('shows the extension of');
  });

  it('draws its picture for the window at either scale, the same picture', () => {
    const [once, twice] = [dmg.dmgBackground(1, 'DRAGON'), dmg.dmgBackground(2, 'DRAGON')];
    expect(once).toContain(`width="${String(size[0])}"`);
    expect(twice).toContain(`width="${String(size[0] * 2)}"`);
    expect(twice.replace(/^<svg[^>]*>/, '')).toBe(once.replace(/^<svg[^>]*>/, ''));
    expect(once).toContain(`viewBox="0 0 ${String(size[0])} `);
    expect(once).toContain('>Drag Appdyno to Applications<');
    expect(once).toContain('base64,DRAGON"');
  });

  it.runIf(onMac())(
    'has plates where a name reads at 4.5:1 in black and in white, as sips draws them at either scale',
    async () => {
      const icons = (await import(join(root, 'scripts/build-icons.mjs'))) as {
        buildDmgBackground(dir: string): void;
      };
      const dir = mkdtempSync(join(tmpdir(), 'appdyno-dmg-'));
      icons.buildDmgBackground(dir);
      for (const [file, scale] of [
        ['background.png', 1],
        ['background@2x.png', 2],
      ] as const) {
        const image = must(decodePng(readFileSync(join(dir, file))), file);
        for (const [x, y] of [app, applications]) {
          const at =
            (Math.round((y + icon / 2 + 13) * scale) * image.width + x * scale) * image.channels;
          const hex = [...image.data.subarray(at, at + 3)].map((v) =>
            v.toString(16).padStart(2, '0'),
          );
          const l = dmg.luminance(`#${hex.join('')}`);
          expect((l + 0.05) / 0.05, `black on ${file}`).toBeGreaterThanOrEqual(4.5);
          expect(1.05 / (l + 0.05), `white on ${file}`).toBeGreaterThanOrEqual(4.5);
        }
      }
      rmSync(dir, { recursive: true, force: true });
    },
    30_000,
  );
});
