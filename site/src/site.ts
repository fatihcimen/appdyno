/** What every page of the site says about where it is and what it leads to. */
export const SITE = 'https://appdyno.dev';
export const REPO = 'https://github.com/fatihcimen/appdyno';
export const NPM = 'https://www.npmjs.com/package/appdyno';
export const RELEASES = `${REPO}/releases`;
/** The Mac app itself, of the latest release: each has its disk image under this name, from 1.6.2 on. */
export const MAC_APP = `${RELEASES}/latest/download/Appdyno-arm64.dmg`;
/**
 * The image a share of the landing page shows: the repository's own, served with the docs' images.
 * Each of the site's is its size.
 */
export const SHARE_IMAGE = { path: '/docs/images/social.png', width: 1280, height: 640 };

/** Cloudflare Web Analytics, cookie-free. The token ships in every page, and is public. */
export const ANALYTICS = {
  src: 'https://static.cloudflareinsights.com/beacon.min.js',
  token: 'a6ab8b72c9b444bcb25cf35fdbaa7135', // gitleaks:allow: the Web Analytics site token, public in every page's HTML
};

/** What a person runs first: a command, the same in every language. */
export const INSTALL = 'npx -y appdyno install';
/** The name appdyno is listed under in the official MCP registry, as server.json has it. */
export const REGISTRY = 'io.github.fatihcimen/appdyno';

export const LANGS = ['en', 'tr'] as const;
export type Lang = (typeof LANGS)[number];

/** The parts of the site that each have a share's image of their own. */
export const SHARE_KINDS = ['landing', 'guides', 'reference'] as const;
export type ShareKind = (typeof SHARE_KINDS)[number];
/** The part a page is of, by its path: a guide or an example, the rest of the docs, the landing. */
export const shareKindOf = (path: string): ShareKind =>
  /\/docs\/(guides|examples)\//.test(path)
    ? 'guides'
    : path.includes('/docs/')
      ? 'reference'
      : 'landing';
/**
 * Where a part's image is, in a language: the repository's own for the landing page in English, and
 * the ones scripts/share-cards.mjs draws from it for the rest.
 */
export const shareImageOf = (lang: Lang, kind: ShareKind) =>
  lang === 'en' && kind === 'landing'
    ? SHARE_IMAGE.path
    : `/share/${kind}${lang === 'tr' ? '.tr' : ''}.png`;

/** A path of the site in a language: English at the root, Turkish under /tr. */
export const pathIn = (lang: Lang, path: string) => (lang === 'en' ? path : `/tr${path}`);
export const langOf = (path: string): Lang => (/^\/tr(\/|$)/.test(path) ? 'tr' : 'en');
