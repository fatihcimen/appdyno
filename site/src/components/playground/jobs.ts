import type { PlaygroundWords } from '../../i18n/playground/index.ts';
import type { ENDS } from '../../verdict.ts';

/**
 * The playground's jobs as data: what each step writes, what the phone shows, and the verdict each job ends in. Pure,
 * so a test holds every job of every language to it; `material.ts` fills it from the repository at build.
 */

/** The story a job tells, in order. A job takes the stages it needs, never going back. */
export const STAGES = [
  'open',
  'act',
  'break',
  'evidence',
  'cause',
  'flow',
  'replay',
  'verdict',
] as const;
export type Stage = (typeof STAGES)[number];

/** How a line is written: what was asked, a call, its answer, a failure, a pass, a word of the page's own, a command, a file. */
export type Kind = 'ask' | 'call' | 'out' | 'bad' | 'ok' | 'note' | 'cmd' | 'file';
export type Line = { kind: Kind; text: string; args?: string; ms?: number };

/** What the phone shows: a screen of the shop example, or of an app of yours, which stands in where the shop has none. */
export const SCREENS = [
  'catalog',
  'product',
  'cart',
  'checkout',
  'placed',
  'home',
  // the home screen the shop leaves the phone on when it dies
  'quit',
  'y-splash',
  'y-app',
  'y-product',
  'y-error',
  'y-list',
] as const;
export type Screen = (typeof SCREENS)[number];

export type Step = {
  stage: Stage;
  lines?: Line[];
  screen?: Screen;
  /** What the cart holds now. */
  count?: number;
  /** The words of what is tapped, shown as a touch. */
  tap?: string;
  /** A banner shown, or taken away. */
  banner?: boolean;
  /** An element a check found wanting, marked. */
  flag?: boolean;
  /** How long the step stands before the next, in ms: a recorded call's own time, capped, or a pause to read. */
  wait?: number;
};

/** How long a touch stands on the screen it is made on before the app answers it, in ms. */
export const TOUCH = 380;

/** What a step writes as it begins, and what it writes once its tap has been answered. */
export const partsOf = (step: Step) => {
  const lines = step.lines ?? [];
  const answer = ({ kind }: Line) => kind === 'out' || kind === 'bad' || kind === 'ok';
  return step.tap
    ? { before: lines.filter((line) => !answer(line)), after: lines.filter(answer) }
    : { before: lines, after: [] };
};

/** What the phone shows after so many steps of a job, so that any step can be gone to, forwards or back. */
export const stateAt = ({ start, steps }: Pick<Job, 'start' | 'steps'>, done: number) => {
  const state = { screen: start, count: 0, banner: false, flag: false };
  for (const { screen, count, banner, flag } of steps.slice(0, done)) {
    state.screen = screen ?? state.screen;
    state.count = count ?? state.count;
    state.banner = banner ?? state.banner;
    state.flag = flag ?? state.flag;
  }
  return state;
};

/** How a job came to the page: a recording, played from the example's own files, or illustrative. */
export type Kind_ = 'recording' | 'example' | 'illustrative';

export type Job = {
  id: JobId;
  name: string;
  prompt: string;
  kind: Kind_;
  verdict: (typeof ENDS)[number];
  why: string;
  start: Screen;
  steps: Step[];
  /** The flow file the job keeps or runs, to read. */
  test?: { file: string; lines: string[] };
};

export const JOB_IDS = [
  'checkout',
  'record',
  'replay',
  'link',
  'push',
  'launch',
  'network',
  'a11y',
] as const;
export type JobId = (typeof JOB_IDS)[number];

/** What the jobs are made of, read from the repository: the recorded run, the example's files, the docs' lines. */
export type Material = {
  recorded: { calls: { tool: string; args: string; ms: number }[]; died: string };
  died: string[];
  cause: string;
  fix: string;
  flow: string[];
  replay: string;
  audit: string[];
  auditFirst: string;
};

const ask = (text: string): Line => ({ kind: 'ask', text });
const call = (tool: string, args: unknown, ms?: number): Line => ({
  kind: 'call',
  text: tool,
  args: typeof args === 'string' ? args : JSON.stringify(args),
  ...(ms ? { ms } : {}),
});
const out = (text: string): Line => ({ kind: 'out', text });
const note = (text: string): Line => ({ kind: 'note', text: `# ${text}` });

// a recorded call stands as long as it took, held between a beat to read and a wait nobody sits through
const held = (ms: number) => Math.min(Math.max(ms, 700), 2200);
// the shop's taps, as a run of the flow plays them, quickly
const FAST = 700;

/** The taps of the checkout as the phone shows them, up to Place order: the run a replay of the flow plays. */
const checkoutTaps = (stage: Stage): Step[] => [
  { stage, screen: 'catalog', wait: FAST },
  { stage, tap: 'Coffee beans', screen: 'product', wait: FAST },
  ...[1, 2, 3].map((count): Step => ({ stage, tap: 'Add to cart', count, wait: FAST })),
  { stage, tap: 'Cart (3)', screen: 'cart', wait: FAST },
  { stage, tap: 'Checkout', screen: 'checkout', wait: FAST },
];

/** Every job, in the words of a language. Tool calls, their answers and the app's own words stay as they are. */
export const jobsOf = (w: PlaygroundWords, m: Material): Job[] => {
  const j = w.jobsOf;
  const [screen, ...taps] = m.recorded.calls;
  const place = taps.pop();
  const shopFlow = { file: 'flows/checkout.flow', lines: m.flow };
  const listFlow = {
    file: 'flows/list.flow',
    lines: [
      'app example.app',
      'mock api.example.com/v1/items fail=timeout times=1',
      'stop',
      'launch',
      `tap text="${w.yours.retry}"`,
      `assert text="${w.yours.item} 1"`,
    ],
  };
  // what each recorded tap changes on the phone, by the words it tapped
  const onScreen = (args: string, count: number): Partial<Step> => {
    const text = /"text":"([^"]+)"/.exec(args)?.[1] ?? '';
    const screens: Record<string, Screen> = {
      'Coffee beans': 'product',
      'Cart (3)': 'cart',
      Checkout: 'checkout',
    };
    return {
      tap: text,
      ...(screens[text] ? { screen: screens[text] } : {}),
      ...(text === 'Add to cart' ? { count } : {}),
    };
  };
  let added = 0;
  return [
    {
      id: 'checkout',
      name: j.checkout.name,
      prompt: j.checkout.prompt,
      kind: 'recording',
      verdict: 'crash',
      why: j.checkout.why,
      start: 'catalog',
      test: shopFlow,
      steps: [
        { stage: 'open', lines: [ask(j.checkout.prompt)], wait: 1200 },
        ...(screen
          ? [
              {
                stage: 'open',
                lines: [call(screen.tool, screen.args, screen.ms)],
                wait: held(screen.ms),
              } as Step,
            ]
          : []),
        ...taps.map((c): Step => ({
          stage: 'act',
          lines: [call(c.tool, c.args, c.ms)],
          ...onScreen(c.args, c.args.includes('Add to cart') ? ++added : added),
          wait: held(c.ms),
        })),
        ...(place
          ? [
              {
                stage: 'break',
                lines: [
                  call(place.tool, place.args, place.ms),
                  { kind: 'bad', text: m.recorded.died },
                ],
                tap: 'Place order',
                screen: 'quit',
                wait: held(place.ms),
              } as Step,
            ]
          : []),
        { stage: 'evidence', lines: m.died.slice(1, 3).map(out), wait: 1800 },
        {
          stage: 'cause',
          lines: [call('read_logs', { source: 'crashes' }), note(m.cause)],
          wait: 1600,
        },
        { stage: 'verdict' },
      ],
    },
    {
      id: 'record',
      name: j.record.name,
      prompt: j.record.prompt,
      kind: 'example',
      verdict: 'expected',
      why: j.record.why,
      start: 'home',
      test: shopFlow,
      steps: [
        { stage: 'flow', lines: [ask(j.record.prompt)], wait: 1200 },
        {
          stage: 'flow',
          lines: [note(j.record.kept), ...m.flow.map((text): Line => ({ kind: 'file', text }))],
          wait: 2000,
        },
        { stage: 'replay', lines: [{ kind: 'cmd', text: `$ ${m.replay}` }], wait: 900 },
        ...checkoutTaps('replay'),
        {
          stage: 'replay',
          tap: 'Place order',
          screen: 'quit',
          lines: [{ kind: 'bad', text: j.record.fails }],
          wait: 1400,
        },
        { stage: 'verdict' },
      ],
    },
    {
      id: 'replay',
      name: j.replay.name,
      prompt: j.replay.prompt,
      kind: 'example',
      verdict: 'passed',
      why: j.replay.why,
      start: 'home',
      test: shopFlow,
      steps: [
        { stage: 'replay', lines: [ask(j.replay.prompt), note(m.fix)], wait: 1400 },
        { stage: 'replay', lines: [{ kind: 'cmd', text: `$ ${m.replay}` }], wait: 900 },
        ...checkoutTaps('replay'),
        { stage: 'replay', tap: 'Place order', screen: 'placed', count: 0, wait: 900 },
        { stage: 'verdict', lines: [{ kind: 'ok', text: m.flow.at(-1) ?? '' }] },
      ],
    },
    {
      id: 'link',
      name: j.link.name,
      prompt: j.link.prompt,
      kind: 'illustrative',
      verdict: 'passed',
      why: j.link.why,
      start: 'y-app',
      steps: [
        { stage: 'open', lines: [ask(j.link.prompt)], wait: 1200 },
        {
          stage: 'act',
          lines: [call('open_link', { url: 'example://product/7' }), out(j.link.opened)],
          screen: 'y-product',
          wait: 1600,
        },
        {
          stage: 'verdict',
          lines: [
            call('check_element', { selector: { text: w.yours.product } }),
            { kind: 'ok', text: j.link.found },
          ],
        },
      ],
    },
    {
      id: 'push',
      name: j.push.name,
      prompt: j.push.prompt,
      kind: 'illustrative',
      verdict: 'passed',
      why: j.push.why,
      start: 'y-app',
      steps: [
        { stage: 'open', lines: [ask(j.push.prompt)], wait: 1200 },
        {
          stage: 'act',
          lines: [
            call('send_push', {
              type: 'alert',
              title: w.yours.banner.title,
              body: w.yours.banner.body,
            }),
            out(j.push.sent),
          ],
          banner: true,
          wait: 1800,
        },
        {
          stage: 'verdict',
          lines: [
            call('check_element', { selector: { text: w.yours.banner.body } }),
            { kind: 'ok', text: j.push.found },
          ],
        },
      ],
    },
    {
      id: 'launch',
      name: j.launch.name,
      prompt: j.launch.prompt,
      kind: 'illustrative',
      verdict: 'inconclusive',
      why: j.launch.why,
      start: 'home',
      steps: [
        { stage: 'open', lines: [ask(j.launch.prompt)], wait: 1200 },
        {
          stage: 'act',
          lines: [call('measure_performance', { metric: 'launch', mode: 'cold', repeats: 3 })],
          wait: 500,
        },
        ...[1, 2, 3].flatMap((): Step[] => [
          { stage: 'act', screen: 'y-splash', wait: 500 },
          { stage: 'act', screen: 'y-app', wait: 500 },
          { stage: 'act', screen: 'home', wait: 300 },
        ]),
        { stage: 'act', lines: [out(j.launch.kept)], wait: 1000 },
        {
          stage: 'verdict',
          lines: [
            call('compare_performance', { action: 'compare' }),
            { kind: 'bad', text: 'INCONCLUSIVE few-samples' },
            note(j.launch.rule),
          ],
        },
      ],
    },
    {
      id: 'network',
      name: j.network.name,
      prompt: j.network.prompt,
      kind: 'illustrative',
      verdict: 'passed',
      why: j.network.why,
      start: 'home',
      test: listFlow,
      steps: [
        { stage: 'flow', lines: [ask(j.network.prompt)], wait: 1200 },
        {
          stage: 'flow',
          lines: [
            note(j.network.kept),
            ...listFlow.lines.map((text): Line => ({ kind: 'file', text })),
          ],
          wait: 1800,
        },
        {
          stage: 'replay',
          lines: [{ kind: 'cmd', text: '$ npx -y appdyno test flows/list.flow' }],
          screen: 'y-splash',
          wait: 900,
        },
        { stage: 'replay', screen: 'y-error', wait: 1300 },
        { stage: 'replay', tap: w.yours.retry, screen: 'y-list', wait: 1000 },
        { stage: 'verdict', lines: [{ kind: 'ok', text: listFlow.lines.at(-1) ?? '' }] },
      ],
    },
    {
      id: 'a11y',
      name: j.a11y.name,
      prompt: j.a11y.prompt,
      kind: 'illustrative',
      verdict: 'regression',
      why: j.a11y.why,
      start: 'y-product',
      steps: [
        { stage: 'open', lines: [ask(j.a11y.prompt)], wait: 1200 },
        {
          stage: 'evidence',
          lines: [call('check_screen', { check: 'accessibility' }), out(m.auditFirst)],
          flag: true,
          wait: 2000,
        },
        {
          stage: 'replay',
          lines: [
            { kind: 'cmd', text: '$ npx -y appdyno test flows/checkout.flow' },
            ...m.audit.map((text): Line => ({ kind: 'bad', text })),
          ],
          wait: 1600,
        },
        { stage: 'verdict' },
      ],
    },
  ];
};
