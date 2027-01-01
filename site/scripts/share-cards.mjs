#!/usr/bin/env node
/**
 * Pictures the card a share of each part of the site shows, in each language, into public/share/: the phone on its
 * clock as the home page has it, with the part's title and words from src/i18n. It is taken from the built site, so build
 * first, and again after it. Needs Chrome, or the browser of its kind that CHROME_PATH names.
 *
 *   pnpm --filter @appdyno/site build && pnpm --filter @appdyno/site share
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { words } from '../src/i18n/index.ts';
import { LANGS, SHARE, SHARE_KINDS, shareImageOf } from '../src/site.ts';

const CHROME =
  process.env['CHROME_PATH'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const site = fileURLToPath(new URL('..', import.meta.url));
const dist = join(site, 'dist');
/**
 * Astro's own sharp, which this folder has no dependency on: of its types only what is called here.
 * @type {(file: string) => { png: (o: { palette: boolean; quality: number; effort: number }) => { toFile: (to: string) => Promise<{ size: number }> } }}
 */
const sharp = createRequire(createRequire(import.meta.url).resolve('astro/package.json'))('sharp');

/** Only the phone on its clock, at the size of the card: the logo over the title, and the lanes along the whole foot. */
const LOOK = `<style>
  :root { color-scheme: light !important; --gutter: 56px !important; --page: 1280px !important; }
  body > :not(main), main > :not(.hero), .hero .get, .hero .paper, .hero .source, .hero .line .bar { display: none !important; }
  body { margin: 0; overflow: hidden; }
  .hero {
    --w: 312px !important; --h: 384px !important;
    height: ${SHARE.height}px; box-sizing: border-box; column-gap: 0 !important;
    grid-template: 'copy stage' 1fr 'foot foot' auto / 1fr 452px !important;
  }
  .hero .copy { align-content: center !important; gap: 20px !important; padding: 0 20px 0 56px !important; }
  .hero .copy .logo { width: 220px; height: auto; margin-bottom: 8px; }
  .hero h1 { font-size: 76px !important; line-height: 0.98; }
  .hero .sub { font-size: 29px !important; line-height: 1.32 !important; max-width: 640px !important; }
  .hero .stage { width: 388px; }
  .hero .line { padding-block: 18px 12px !important; }
</style>`;

/** @param {string} html @param {RegExp} what @param {string} by */
const put = (html, what, by) => {
  if (!what.test(html)) throw new Error(`The built home page has no ${String(what)}`);
  return html.replace(what, by);
};

/** @param {import('../src/site.ts').Lang} lang @param {import('../src/site.ts').ShareKind} kind */
const cardOf = (lang, kind) => {
  const { title, said } = words[lang].share[kind];
  const home = readFileSync(join(dist, lang === 'en' ? '' : lang, 'index.html'), 'utf8');
  const logo = /<svg class="logo\b[^]*?<\/svg>/.exec(home)?.[0];
  if (!logo) throw new Error('The built home page has no logo');
  let html = home.replace(/<script\b[^]*?<\/script>/g, '');
  html = put(html, /(<h1\b[^>]*>)[^]*?(?=<\/h1>)/, `$1${title}`);
  html = put(html, /(<p class="sub\b[^>]*>)[^]*?(?=<\/p>)/, `$1${said}`);
  html = put(html, /(<div class="copy\b[^>]*>)/, `$1${logo}`);
  return put(html, /<\/head>/, `${LOOK}</head>`);
};

const TYPES = /** @type {Record<string, string>} */ ({ css: 'text/css', svg: 'image/svg+xml' });
const server = createServer((asked, answer) => {
  const { pathname } = new URL(asked.url ?? '/', 'http://localhost');
  const [, lang, kind] = /^\/card\/(\w+)\/(\w+)$/.exec(pathname) ?? [];
  try {
    const body =
      lang && kind
        ? cardOf(/** @type {'en' | 'tr'} */ (lang), /** @type {'landing'} */ (kind))
        : readFileSync(join(dist, normalize(pathname)));
    const type = kind ? 'text/html; charset=utf-8' : TYPES[pathname.split('.').at(-1) ?? ''];
    answer.writeHead(200, type ? { 'content-type': type } : {}).end(body);
  } catch (e) {
    answer.writeHead(kind ? 500 : 404).end(String(e));
  }
});
await new Promise((ready) => server.listen(0, '127.0.0.1', () => ready(undefined)));
const at = server.address();
if (!at || typeof at === 'string') throw new Error('No port to serve the cards on');

// made once before any is pictured: Chrome pictures an error's page as readily, over the cards there are
try {
  for (const lang of LANGS) for (const kind of SHARE_KINDS) cardOf(lang, kind);
} catch (e) {
  server.close();
  throw new Error('No card can be made of dist/. Build the site first: pnpm build', { cause: e });
}

const made = mkdtempSync(join(tmpdir(), 'appdyno-share-'));
try {
  for (const lang of LANGS)
    for (const kind of SHARE_KINDS) {
      const taken = join(made, `${kind}.${lang}.png`);
      await promisify(execFile)(CHROME, [
        '--headless',
        `--user-data-dir=${join(made, 'profile')}`,
        `--window-size=${SHARE.width},${SHARE.height}`,
        '--hide-scrollbars',
        '--force-prefers-reduced-motion',
        '--virtual-time-budget=4000',
        `--screenshot=${taken}`,
        `http://127.0.0.1:${at.port}/card/${lang}/${kind}`,
      ]);
      const to = shareImageOf(lang, kind);
      // few colours and flat ones: a palette holds them in a fifth of the bytes
      const { size } = await sharp(taken)
        .png({ palette: true, quality: 92, effort: 10 })
        .toFile(join(site, 'public', to));
      console.log(to, size);
    }
} finally {
  server.close();
  rmSync(made, { recursive: true, force: true });
}
