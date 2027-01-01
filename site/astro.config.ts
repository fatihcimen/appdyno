import { readFileSync, readdirSync } from 'node:fs';
import sitemap from '@astrojs/sitemap';
import starlight from '@astrojs/starlight';
import { defineConfig, fontProviders } from 'astro/config';
import { docsImages } from './src/docs/images.ts';
import { SITE_HEAD } from './src/head.ts';
import { en } from './src/i18n/en.ts';
import { tr } from './src/i18n/tr.ts';
import { lastmodOf } from './src/lastmod.ts';
import { REPO, SITE } from './src/site.ts';

/** A group of the docs' sidebar, named in both languages. */
const group = (name: keyof typeof en.docs) => ({
  label: en.docs[name],
  translations: { tr: tr.docs[name] },
});

/**
 * The guides as journeys: connecting a client first, then a device of each kind, then what to do with it. Every other
 * guide falls to Guides, so a new page is never left out, and the upgrade guides, newest first, stay reachable in a
 * group of their own, out of a first-time reader's way.
 */
const START = ['clients', 'team'];
const DEVICES = ['ios-simulator', 'iphone', 'android-emulator', 'android-phone'];
const FIRST = ['flows', 'evidence', 'performance', 'accessibility-baseline'];
const guides = readdirSync(new URL('../docs/guides/', import.meta.url))
  .filter((file) => file.endsWith('.md') && !file.endsWith('.tr.md'))
  .map((file) => file.slice(0, -3));
const upgrades = guides
  .filter((page) => page.startsWith('upgrade-'))
  .sort()
  .reverse();
const rest = guides
  .filter((page) => ![...START, ...DEVICES, ...upgrades].includes(page))
  .sort((a, b) => (FIRST.indexOf(a) + 1 || 99) - (FIRST.indexOf(b) + 1 || 99));
const pages = (names: string[]) => names.map((name) => `docs/guides/${name}`);

/**
 * The reference as the docs' own index has it: what a user looks up, in its order, and apart from it what only
 * someone who changes appdyno reads. A page the index does not list is a user's, last.
 */
const index = readFileSync(new URL('../docs/README.md', import.meta.url), 'utf8');
const listed = (text: string) =>
  [...text.matchAll(/\]\(((?:reference\/)?[a-z-]+)\.md\)/g)].map(([, page = '']) => page);
const maintainers = listed(
  index.slice(index.indexOf('## For maintainers')).split(/\n## /)[0] ?? '',
);
const reference = [
  ...new Set([
    ...listed(index).filter((page) => page.startsWith('reference/')),
    ...readdirSync(new URL('../docs/reference/', import.meta.url))
      .filter((file) => file.endsWith('.md') && !file.endsWith('.tr.md'))
      .map((file) => `reference/${file.slice(0, -3)}`),
  ]),
].filter((page) => !maintainers.includes(page));
const inDocs = (names: string[]) => names.map((name) => `docs/${name}`);

/** Each example that has a page, the shop first. */
const examples = readdirSync(new URL('../docs/examples/', import.meta.url), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => `docs/examples/${entry.name}`)
  .sort();

// the letters Turkish adds are in latin-ext
const subsets: [string, ...string[]] = ['latin', 'latin-ext'];

export default defineConfig({
  site: SITE,
  trailingSlash: 'always',
  // a component's styles are held to it by a class, which is shorter in a page than an attribute and weighs the same in CSS
  scopedStyleStrategy: 'class',
  // the mascot's stage is three.js, 0.7 MB in a chunk of its own, which a page asks for only once the mascot is shown
  vite: {
    build: {
      chunkSizeWarningLimit: 800,
      // a page's own small stylesheet goes in its HTML, so its first paint waits on no request for it; Starlight's
      // large one stays a file the docs share; scripts, fonts and pictures keep the default
      assetsInlineLimit: (file, content) =>
        file.endsWith('.css') && content.length < 20_000 ? true : undefined,
    },
  },
  integrations: [
    // Starlight's own, with the day each page last changed
    sitemap({
      i18n: { defaultLocale: 'en', locales: { en: 'en', tr: 'tr' } },
      serialize: (item) => {
        const lastmod = lastmodOf(new URL(item.url).pathname);
        return lastmod ? { ...item, lastmod } : item;
      },
    }),
    starlight({
      title: 'appdyno',
      description: en.meta.description,
      logo: {
        light: '../docs/images/logo.svg',
        dark: '../docs/images/logo.dark.svg',
        replacesTitle: true,
      },
      favicon: '/favicon.svg',
      defaultLocale: 'root',
      locales: {
        root: { label: 'English', lang: 'en' },
        tr: { label: 'Türkçe', lang: 'tr' },
      },
      social: [{ icon: 'github', label: 'GitHub', href: REPO }],
      head: SITE_HEAD,
      // what a page of the docs adds to its own head: src/docs/route.ts
      routeMiddleware: './src/docs/route.ts',
      // the pages are read from the repository's docs/, where Starlight's own Markdown steps are to run too
      markdown: { processedDirs: ['../docs'] },
      // one 404.html is all GitHub Pages serves: src/pages/404.astro says it in both languages
      disable404Route: true,
      components: {
        Footer: './src/components/starlight/Footer.astro',
        Head: './src/components/starlight/Head.astro',
        SocialIcons: './src/components/starlight/SocialIcons.astro',
        Sidebar: './src/components/starlight/Sidebar.astro',
      },
      // code stays on a dark ground in both looks, as the site's own terminal does
      expressiveCode: {
        themes: ['starlight-dark'],
        styleOverrides: {
          codeBackground: '#0b0e1f',
          borderColor: '#252a4d',
          borderRadius: '10px',
          frames: {
            terminalBackground: '#0b0e1f',
            terminalTitlebarBackground: '#0b0e1f',
            terminalTitlebarBorderBottomColor: '#252a4d',
            frameBoxShadowCssValue: 'none',
          },
        },
      },
      customCss: ['./src/styles/docs.css'],
      sidebar: [
        { ...group('start'), items: pages(START) },
        { ...group('devices'), items: pages(DEVICES) },
        { ...group('guides'), items: pages(rest) },
        { ...group('reference'), items: inDocs(reference) },
        { ...group('examples'), items: examples },
        { ...group('upgrading'), collapsed: true, items: pages(upgrades) },
        { ...group('maintainers'), collapsed: true, items: inDocs(maintainers) },
      ],
    }),
    docsImages(),
  ],
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: 'Bricolage Grotesque',
      cssVariable: '--f-display',
      // headings alone are set in it, at one weight
      weights: [800],
      styles: ['normal'],
      subsets,
      fallbacks: ['system-ui', 'sans-serif'],
    },
    {
      provider: fontProviders.fontsource(),
      name: 'JetBrains Mono',
      cssVariable: '--f-mono',
      weights: [400, 700],
      styles: ['normal'],
      subsets,
      fallbacks: ['ui-monospace', 'Menlo', 'monospace'],
    },
  ],
});
