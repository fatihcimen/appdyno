import type { Words } from '../../i18n/en.ts';
import type { Gauge } from './dials.ts';

/** One thing the demo's phone does: `player.ts` plays a job's steps in order. */
export type Step =
  | { say: Piece[] }
  | { call: string; args?: string; took: string }
  | { tap: string }
  | { text: [part: string, text: string] }
  | { show: string }
  | { hide: string }
  | { reading: boolean }
  | { gauge: [id: Gauge, value: number] }
  | { wait: number }
  | { hop: true };

/** The kinds of words a log colors: a ref, what went well, a time or a warning, a call, and what the person asked. */
type Kind = 'r' | 'ok' | 't' | 'k' | 'ask';

/** A run of a log's line: words, plain or of a kind. The page writes them as text, never as markup. */
export type Piece = string | { kind: Kind; text: string };

const span =
  (kind: Kind) =>
  (text: string): Piece => ({ kind, text });
const ref = span('r');
const ok = span('ok');
const warn = span('t');

/** A line as a template writes it, each value in it a piece of its own. */
const line = (parts: TemplateStringsArray, ...values: (Piece | Piece[] | number)[]): Piece[] =>
  parts
    .flatMap((part, i) => {
      const value = values[i] ?? [];
      return [part, ...(typeof value === 'number' ? [String(value)] : [value].flat())];
    })
    .filter((p) => p !== '');

/** What the dials read at rest and at the end of the launch job. */
// shortcut: these are the example session's numbers, swap in a real run of the shop example before the launch
export const READINGS = { launch: 412, frames: 59, memory: 182 } as const satisfies Record<
  Gauge,
  number
>;

const PRODUCTS = ['guji', 'huila', 'kenya'] as const;
export const refOf = (i: number) => `@${PRODUCTS[i] ?? ''}`;

/** The line a step writes in a log: what it says, or its call with the time the call took. */
export const lineOf = (step: Step): Piece[] | undefined =>
  'say' in step
    ? step.say
    : 'call' in step
      ? line`${span('k')(`→ ${step.call}`)}${step.args ? ` ${step.args}` : ''}  ${warn(step.took)}`
      : undefined;

const FATAL = ref('Fatal error: Index out of range');
const STACK = 'CheckoutModel.total(for:) CheckoutModel.swift:58';
const FLOW = 'flows/checkout.flow';

/** What the jobs are made of, in the words of a language. */
const movesOf = ({ console: c }: Words) => {
  const names = c.app.products;
  const cart = (count: number): Step => ({ text: ['cart', `${c.app.cart} ${count}`] });
  return {
    cart,
    read: [
      { call: 'read_screen', took: '84 ms' },
      { reading: true },
      {
        say: line`  ${ref('@cart')} "${c.app.cart} 0"  ${names.flatMap((n, i) => [...(i ? ['  '] : []), ref(refOf(i)), ` "${n}"`])}  ${ref('@place')} "${c.app.place}"`,
      },
    ],
    add: PRODUCTS.flatMap((_, i): Step[] => [
      { call: 'tap_screen', args: `{"ref":"${refOf(i)}"}`, took: '190 ms' },
      { tap: refOf(i) },
      cart(i + 1),
      { hop: true },
      { say: line`  ${c.checkout.tapped} · ${ok('+')} ${ref('@cart')} "${c.app.cart} ${i + 1}"` },
    ]),
    place: [
      { call: 'tap_screen', args: '{"ref":"@place"}', took: '205 ms' },
      { tap: '@place' },
      { show: 'crash' },
    ],
    push: [
      {
        call: 'send_push',
        args: JSON.stringify({ type: 'alert', title: c.app.name, body: c.app.pushBody }),
        took: '640 ms',
      },
      { show: 'banner' },
      { hop: true },
      { say: line`  ${c.push.sent}` },
      { wait: 2200 },
      { hide: 'banner' },
    ],
    link: [
      { call: 'open_link', args: '{"url":"beans://product/kenya-nyeri"}', took: '1.1 s' },
      { text: ['title', names[2] ?? ''] },
      { hop: true },
      { say: line`  ${c.link.opened} · ${ok('+')} ${c.link.header} "${names[2] ?? ''}"` },
    ],
    /** Five cold launches, read on their dial. */
    launches: [
      {
        call: 'measure_performance',
        args: '{"metric":"launch","mode":"cold","repeats":5}',
        took: '6.8 s',
      },
      ...[455, 431, 412, 418, 409].flatMap((ms): Step[] => [
        { gauge: ['launch', ms] },
        { wait: 300 },
      ]),
      { gauge: ['launch', READINGS.launch] },
      { hop: true },
      { say: line`  ${c.perf.launch} ${ok(`${READINGS.launch} ms`)}, p95 455 ms` },
    ],
    crashes: { call: 'read_logs', args: '{"source":"crashes","limit":1}', took: '1.2 s' },
  } satisfies Record<string, Step | Step[] | ((of: never) => Step)>;
};

/** The jobs, in the order of their chips. */
export const JOBS = ['checkout', 'push', 'link', 'perf', 'views', 'flow'] as const;

/** The example session of each job, in the words of a language. */
export const jobsOf = (t: Words): Record<(typeof JOBS)[number], Step[]> => {
  const c = t.console;
  const moves = movesOf(t);
  const ask = (words: string): Step => ({ say: [{ kind: 'ask', text: `${c.you}: ${words}` }] });
  const flow = (action: string, took: string): Step => ({
    call: 'run_flow',
    args: JSON.stringify({ action, file: FLOW }),
    took,
  });
  return {
    checkout: [
      ask(c.checkout.ask),
      ...moves.read,
      { wait: 700 },
      { reading: false },
      ...moves.add,
      ...moves.place,
      { say: line`  ${warn(c.checkout.ended)}` },
      moves.crashes,
      { say: line`  ${c.checkout.crashed} ${FATAL}\n  ${STACK}` },
    ],
    push: [ask(c.push.ask), ...moves.push],
    link: [ask(c.link.ask), ...moves.link],
    perf: [
      ask(c.perf.ask),
      ...moves.launches,
      { call: 'measure_performance', args: '{"metric":"scroll","swipes":5}', took: '9.4 s' },
      { gauge: ['frames', READINGS.frames] },
      { gauge: ['memory', READINGS.memory] },
      { say: line`  ${c.perf.scroll}` },
    ],
    views: [
      ask(c.views.ask),
      { call: 'read_screen', args: '{"views":true}', took: '12 ms' },
      {
        say: line`  ${c.views.framework} ${ok('SwiftUI')}\n  UIWindow > UIHostingController 0,0 402x874\n   UIKitNavigationBar 0,62 402x54\n   UICollectionView #products 0,116 402x620`,
      },
    ],
    // what the agent did once runs again with no model: the same taps, to the same crash
    flow: [
      ask(c.flow.ask),
      flow('save', '20 ms'),
      { say: line`  ${c.flow.saved}` },
      flow('run', '4.1 s'),
      ...PRODUCTS.flatMap((_, i): Step[] => [{ tap: refOf(i) }, moves.cart(i + 1), { wait: 250 }]),
      ...moves.place.slice(1),
      { say: line`  ${warn(c.flow.replayed)}` },
    ],
  };
};
