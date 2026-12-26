/** The changelog page's words, in English. `tr.ts` has the same keys, held to them by `ChangesWords`. */
export const en = {
  title: 'Changelog: what is new in appdyno',
  description:
    'Every release of appdyno, newest first: what it added, changed and fixed on iOS and Android, in the Mac app and in its MCP tools.',
  crumb: 'Changelog',
  heading: 'What is new',
  sub: 'Every release, newest first, for whoever is about to upgrade.',
  feed: 'Follow by RSS',
  releases: 'Releases on GitHub',
  /** What opens a part's list: its name in the changelog and how many it lists. */
  count: '{name} ({count})',
  /** The foot of a release's receipt. */
  sum: 'Changes',
  breaking: 'Has breaking changes',
  older: 'Earlier releases',
  whole: 'Read it whole on GitHub',
};
export type ChangesWords = typeof en;
