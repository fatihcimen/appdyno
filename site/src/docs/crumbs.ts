import { words } from '../i18n/index.ts';
import { SITE, langOf, pathIn } from '../site.ts';

/**
 * Where a page of the docs stands, as schema.org's BreadcrumbList: the site, the docs, the page.
 * `path` is the page's on the site, `/tr/docs/guides/flows/`; the docs' index ends at the docs.
 */
export const crumbsOf = (path: string, title: string) => {
  const lang = langOf(path);
  const at = SITE + path;
  const docs = SITE + pathIn(lang, '/docs/');
  const trail = [
    { name: 'appdyno', item: SITE + pathIn(lang, '/') },
    { name: words[lang].footer.docs, item: docs },
    ...(at === docs ? [] : [{ name: title, item: at }]),
  ];
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((crumb, i) => ({ '@type': 'ListItem', position: i + 1, ...crumb })),
  };
};
