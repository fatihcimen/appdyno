import { words } from './i18n/index.ts';
import { ANALYTICS, SHARE_IMAGE, SITE, shareImageOf, type Lang, type ShareKind } from './site.ts';

type Tag = { tag: 'meta' | 'script'; attrs: Record<string, string | boolean> };

/**
 * What every page's head has, the landing page's and the docs' alike: a share with a large image,
 * and the visit counter. `layouts/Base.astro` and Starlight's `head` both take it from here.
 */
export const SITE_HEAD: Tag[] = [
  { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
  {
    tag: 'script',
    attrs: {
      type: 'module',
      src: ANALYTICS.src,
      'data-cf-beacon': JSON.stringify({ token: ANALYTICS.token }),
    },
  },
];

/** The image a share of a page shows, by the part of the site it is of, and what it shows. */
export const shareHead = (lang: Lang, kind: ShareKind): Tag[] => {
  const image = SITE + shareImageOf(lang, kind);
  return [
    { tag: 'meta', attrs: { property: 'og:image', content: image } },
    { tag: 'meta', attrs: { property: 'og:image:width', content: String(SHARE_IMAGE.width) } },
    { tag: 'meta', attrs: { property: 'og:image:height', content: String(SHARE_IMAGE.height) } },
    { tag: 'meta', attrs: { property: 'og:image:alt', content: words[lang].share[kind].alt } },
    { tag: 'meta', attrs: { name: 'twitter:image', content: image } },
  ];
};
