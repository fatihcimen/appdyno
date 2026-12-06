import { defineRouteMiddleware } from '@astrojs/starlight/route-data';
import { words } from '../i18n/index.ts';
import { langOf } from '../site.ts';
import { crumbsOf } from './crumbs.ts';

/**
 * What a page of the docs adds to the head Starlight gives it: a share's title and words as the
 * landing page has them, the locale by its country, what the share's image shows, and where the
 * page stands in the site.
 */
export const onRequest = defineRouteMiddleware((context) => {
  const { head, entry } = context.locals.starlightRoute;
  const path = context.url.pathname;
  const t = words[langOf(path)];
  const { title, description = t.meta.description } = entry.data;
  for (const tag of head)
    if (tag.tag === 'meta' && tag.attrs?.['property'] === 'og:locale')
      tag.attrs['content'] = t.meta.locale;
  head.push(
    { tag: 'meta', attrs: { property: 'og:image:alt', content: t.meta.shareAlt } },
    { tag: 'meta', attrs: { name: 'twitter:title', content: title } },
    { tag: 'meta', attrs: { name: 'twitter:description', content: description } },
    {
      tag: 'script',
      attrs: { type: 'application/ld+json' },
      content: JSON.stringify(crumbsOf(path, title)).replaceAll('<', '\\u003c'),
    },
  );
});
