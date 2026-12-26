import { defineRouteMiddleware } from '@astrojs/starlight/route-data';
import { words } from '../i18n/index.ts';
import { shareHead } from '../head.ts';
import { langOf, shareKindOf } from '../site.ts';
import { crumbsOf } from './crumbs.ts';

/**
 * What a page of the docs adds to the head Starlight gives it: a share's title and words as the
 * landing page has them, the locale by its country, the image of its part of the site, and where the
 * page stands in the site.
 */
export const onRequest = defineRouteMiddleware((context) => {
  const { head, entry } = context.locals.starlightRoute;
  const path = context.url.pathname;
  const lang = langOf(path);
  const t = words[lang];
  const { title, description = t.meta.description } = entry.data;
  for (const tag of head)
    if (tag.tag === 'meta' && tag.attrs?.['property'] === 'og:locale')
      tag.attrs['content'] = t.meta.locale;
  head.push(
    ...shareHead(lang, shareKindOf(path)),
    { tag: 'meta', attrs: { name: 'twitter:title', content: title } },
    { tag: 'meta', attrs: { name: 'twitter:description', content: description } },
    {
      tag: 'script',
      attrs: { type: 'application/ld+json' },
      content: JSON.stringify(crumbsOf(path, title)).replaceAll('<', '\\u003c'),
    },
  );
});
