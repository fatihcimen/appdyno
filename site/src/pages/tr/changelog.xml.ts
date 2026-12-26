import { feedOf } from '../../feed.ts';
import { changes } from '../../i18n/changes/index.ts';
import { allChanges } from '../../repo.ts';

/** The releases, for a reader of feeds. */
export const GET = () =>
  new Response(feedOf('tr', allChanges('tr'), changes.tr.title, changes.tr.description), {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
