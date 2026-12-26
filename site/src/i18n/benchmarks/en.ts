/** The benchmarks page's words in English. `tr.ts` has the same keys, held to them by `BenchWords`. */
export const en = {
  title: 'Benchmarks: how fast appdyno answers on each device',
  crumb: 'Benchmarks',
  description:
    'How long each call takes on a simulator, an emulator, an iPhone and an Android phone, and what seven builds of open-source apps measured, each with its date.',
  heading: 'Benchmarks',
  /** The answer first: `{read}` and `{tap}` are the simulator's in the README's table. */
  sub: 'Reading a simulator’s screen takes {read}. A tap takes {tap}, most of it waiting for your app to settle.',
  speed: { title: 'How long a call takes' },
  apps: { title: 'We measured real apps', link: 'Measuring performance' },
  run: {
    sub: 'Each call at its real length. Pick a device, then watch them run.',
    go: 'Run them at real speed',
    device: 'Device',
  },
  method: 'How it was run',
  table: 'The same times as a table',
};

export type BenchWords = typeof en;
