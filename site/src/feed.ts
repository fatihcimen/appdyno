import type { Changes } from './repo.ts';
import { SITE, pathIn, type Lang } from './site.ts';

/** Where a release stands on the page that lists them all. */
export const anchorOfRelease = (version: string) => `v${version}`;

const escaped = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
/** Markdown's marks taken off a line: a reader of feeds shows them as they stand. */
const plain = (md: string) => md.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*`]/g, '');

/** The releases as RSS 2.0, newest first. */
export const feedOf = (lang: Lang, releases: Changes[], title: string, description: string) => {
  const page = `${SITE}${pathIn(lang, '/changelog/')}`;
  const items = releases.map(({ version, date, summary }) => {
    const at = `${page}#${anchorOfRelease(version)}`;
    return `    <item>
      <title>appdyno ${version}</title>
      <link>${at}</link>
      <guid isPermaLink="true">${at}</guid>
      <pubDate>${new Date(date).toUTCString()}</pubDate>
      <description>${escaped(plain(summary))}</description>
    </item>`;
  });
  return `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escaped(title)}</title>
    <link>${page}</link>
    <atom:link href="${SITE}${pathIn(lang, '/changelog.xml')}" rel="self" type="application/rss+xml"/>
    <description>${escaped(description)}</description>
    <language>${lang}</language>
${items.join('\n')}
  </channel>
</rss>
`;
};
