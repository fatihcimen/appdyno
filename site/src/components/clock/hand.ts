import { opened, tap, type Shop, type Tap, type Till } from '../shop/till.ts';
import { clockOf, endOf, type Request, type Run, type Step } from './run.ts';

/**
 * What puts a tap on the clock: the recorded calls as the page is built, and a visitor's own once they reach for the
 * phone, which is when a page asks for this. Pure.
 */

/** How long a visitor's tap is drawn, and the longest wait before one that is kept. */
const TAP = 400;
const WAIT = 1200;

/** What each tap is called on the screen. */
const NAMES = {
  add: 'Add to cart',
  cart: 'Cart',
  checkout: 'Checkout',
  place: 'Place order',
  back: 'Back',
  open: 'Shop',
} as const;
const nameOf = (shop: Shop, tapped: Tap) =>
  tapped.on === 'product' ? (shop.goods[tapped.id]?.name ?? '') : NAMES[tapped.on];

/** The tap a name on the screen stands for. */
export const tapFor = (shop: Shop, name: string): Tap => {
  const id = shop.goods.findIndex((product) => product.name === name);
  if (id >= 0) return { on: 'product', id };
  // the cart's button counts what is in it
  const bare = name.replace(/ \(\d+\)$/, '');
  const on = (Object.keys(NAMES) as (keyof typeof NAMES)[]).find((key) => NAMES[key] === bare);
  if (!on) throw new Error(`no tap is named ${name}`);
  return { on };
};

const CALLS: Partial<Record<Tap['on'], [string, string, number]>> = {
  product: ['GET', '/products/', 200],
  add: ['POST', '/cart', 201],
  cart: ['GET', '/cart', 200],
  checkout: ['GET', '/delivery', 200],
  place: ['POST', '/orders', 201],
};
const requestOf = (tapped: Tap, t: number, ms: number): Request | undefined => {
  const call = CALLS[tapped.on];
  if (!call) return undefined;
  const [method, path, status] = call;
  return {
    method,
    path: tapped.on === 'product' ? path + (tapped.id + 1) : path,
    status,
    at: Math.round(t + ms * 0.25),
    ms: Math.round(ms * 0.3),
  };
};

const stepOf = (shop: Shop, who: Step['who'], before: Till, tapped: Tap, t: number, ms: number) => {
  const after = tap(shop, before, tapped);
  const bad = after.screen === 'dead';
  const request = bad ? undefined : requestOf(tapped, t, ms);
  const name = nameOf(shop, tapped);
  return { t, ms, who, tapped, name, before, after, bad, ...(request && { request }) };
};

/** A recorded call: the tap it made, or none where the screen was read, and how long it took. */
export type Call = readonly [Tap | null, number];

/** The recorded calls as steps, one after another. */
export const recorded = (shop: Shop, calls: readonly Call[]): Run => {
  const run: Step[] = [];
  for (const [tapped, ms] of calls) {
    const last = run.at(-1);
    const t = last ? last.t + last.ms : 0;
    const before = last?.after ?? opened();
    run.push(
      tapped
        ? stepOf(shop, 'agent', before, tapped, t, ms)
        : { t, ms, who: 'agent', name: '', before, after: before, bad: false },
    );
  }
  const [first, ...rest] = run;
  if (!first) throw new Error('a run has a call');
  return [first, ...rest];
};

/** The run with a visitor's tap after it, `waited` ms after the one before. One that does nothing leaves it as it was. */
export const add = (shop: Shop, run: Run, tapped: Tap, waited: number, from?: Till): Run => {
  const before = from ?? (run.at(-1) ?? run[0]).after;
  const t = Math.round(endOf(run) + Math.min(WAIT, Math.max(TAP / 2, waited)));
  const step = stepOf(shop, 'you', before, tapped, t, TAP);
  return step.after === before ? run : [...run, step];
};

/** The app opened again, as a tap on its icon finds it. */
export const closed = (fixed: boolean): Till => ({ ...opened(fixed), screen: 'dead' });

/** What the slip says to one who has the phone, by its name among the words. */
export type Tip = 'past' | 'start' | 'mended' | 'cart' | 'ready' | 'placed' | 'dead' | 'fixed';
/** The tip for where they are, or none where there is nothing new to say. */
export const tipFor = ({ discounts }: Shop, till: Till): Tip | undefined => {
  if (till.screen === 'dead') return 'dead';
  if (till.placed !== undefined) return till.fixed ? 'fixed' : 'placed';
  const most = Math.max(0, ...Object.values(till.cart));
  if (most >= discounts.length) return 'ready';
  if (most) return 'cart';
  if (till.under.length) return undefined;
  return till.fixed ? 'mended' : 'start';
};

/** A visitor's step as the page draws it: its marks by their lane, and its lines on the slip. */
export const marksOf = (
  { t, ms, name, request, bad }: Step,
  words: { you: string; tapped: string; died: string },
) => {
  const mark = (at: number, long: number) =>
    `<i style="--t:${at};--d:${long}"${bad ? ' data-bad' : ''}></i>`;
  const row = (who: string, said: string, at: number) =>
    `<li><button type="button" data-at="${at}" data-who="${who}"><span>${said}</span><time>${clockOf(at)}</time></button></li>`;
  return {
    you: mark(t, ms),
    asked: request ? mark(request.at, request.ms) : '',
    logged: bad ? mark(t + ms, 0) : '',
    rows:
      row('you', `${words.you}: ${words.tapped.replace('{name}', name)}`, t) +
      (bad ? row('crash', words.died, t + ms) : ''),
  };
};
