import { feedOf } from '../feed.ts';
import { changes } from '../i18n/changes/index.ts';
import { allChanges } from '../repo.ts';

/** The releases, for a reader of feeds. */
export const GET = () =>
  new Response(feedOf('en', allChanges('en'), changes.en.title, changes.en.description), {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
