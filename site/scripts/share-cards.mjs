#!/usr/bin/env node
/**
 * Draws the image a share of each part of the site shows, in each language, into public/share/: the
 * repository's own card, as scripts/icon-art.mjs draws it, with the part's name and lines from
 * src/i18n. The landing page's in English is the repository's own, docs/images/social.png, and is
 * left to scripts/build-icons.mjs. Needs a Mac, for sips.
 *
 *   pnpm --filter @appdyno/site share
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { faces, render } from '../../scripts/build-icons.mjs';
import { social } from '../../scripts/icon-art.mjs';
import { words } from '../src/i18n/index.ts';
import { LANGS, SHARE_IMAGE, SHARE_KINDS, shareImageOf } from '../src/site.ts';

const site = fileURLToPath(new URL('..', import.meta.url));
const made = mkdtempSync(join(tmpdir(), 'appdyno-share-'));
const drawn = faces();

for (const lang of LANGS) {
  // the hub was pictured in each language
  const hub = join(made, `hub.${lang}.png`);
  const picture = join(site, '../docs/images', lang === 'tr' ? 'hub.tr.webp' : 'hub.webp');
  execFileSync('sips', ['-s', 'format', 'png', picture, '--out', hub], { stdio: 'pipe' });
  for (const kind of SHARE_KINDS) {
    const to = shareImageOf(lang, kind);
    if (to === SHARE_IMAGE.path) continue;
    const { lines, kind: name } = words[lang].share[kind];
    render(
      social(readFileSync(hub).toString('base64'), drawn, lines, name),
      join(site, 'public', to),
    );
    console.log(to);
  }
}
rmSync(made, { recursive: true, force: true });
