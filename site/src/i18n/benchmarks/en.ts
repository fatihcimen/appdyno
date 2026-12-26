/** The benchmarks page's words in English. `tr.ts` has the same keys, held to them by `BenchWords`. */
export const en = {
  title: 'Benchmarks: how fast appdyno answers, and what it measured on real apps',
  crumb: 'Benchmarks',
  description:
    'Every figure appdyno publishes, with what it was run on and when: the time of each call on four kinds of device, open-source apps measured as their repositories build them, and long sessions.',
  heading: 'Benchmarks',
  sub: 'Every figure here is read from the README at each build of this site, with what it was run on and when. None is a comparison.',
  speed: { title: 'How fast a call answers', link: 'Every call, and where its time goes' },
  apps: { title: 'Real apps, measured', link: 'Measuring performance' },
  method: 'How it was run',
};

export type BenchWords = typeof en;
