/** The benchmarks page's words in English. `tr.ts` has the same keys, held to them by `BenchWords`. */
export const en = {
  title: 'Benchmarks: how fast appdyno answers on each device',
  crumb: 'Benchmarks',
  description:
    'How long each call takes on four kinds of device, open-source apps measured as their repositories build them, and long sessions, each with its date.',
  heading: 'Benchmarks',
  sub: 'What was run, on what, and when. The figures are the README’s own, read again each time this site is built.',
  speed: { title: 'How long a call takes' },
  apps: { title: 'Real apps, measured', link: 'Measuring performance' },
  run: {
    sub: 'Each call at its real length. Pick a device, then watch them run.',
    go: 'Run them at real speed',
    device: 'Device',
  },
  method: 'How it was run',
};

export type BenchWords = typeof en;
