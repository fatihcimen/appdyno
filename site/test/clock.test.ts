import assert from 'node:assert/strict';
import { test } from 'node:test';
import { add, closed, marksOf, recorded, tapFor, tipFor } from '../src/components/clock/hand.ts';
import { clockOf, endOf, momentAt, nextStop, type Run } from '../src/components/clock/run.ts';
import { opened, type Tap } from '../src/components/shop/till.ts';
import { CATALOG, DISCOUNTS, RECORDED, callsOf } from '../src/shop.ts';

const shop = { goods: CATALOG, discounts: DISCOUNTS };
const run = recorded(
  shop,
  callsOf(RECORDED).map(([name, ms]) => [name ? tapFor(shop, name) : null, ms]),
);
const place = run.at(-1);
/** A visitor's taps after the recorded run, each with no wait before it. */
const mine = (taps: Tap[], from: Run = run) =>
  taps.reduce((sofar, on) => add(shop, sofar, on, 0), from);

test('the recorded calls lie one after another on the clock, each as long as it took', () => {
  assert.equal(run.length, RECORDED.calls.length);
  let now = 0;
  for (const [i, step] of run.entries()) {
    assert.equal(step.t, now);
    assert.equal(step.ms, RECORDED.calls[i]?.ms);
    now += step.ms;
  }
  assert.equal(endOf(run), now);
});

test('the run ends as the recording did: the last tap takes the app down', () => {
  assert.equal(place?.name, 'Place order');
  assert.equal(place?.after.screen, 'dead');
  assert.deepEqual(
    run.map((step) => step.bad),
    run.map((_, i) => i === run.length - 1),
  );
  assert.deepEqual(place?.before.cart, { 0: 3 });
});

test('a moment shows the screen a tap met and where it landed, then the screen it led to', () => {
  const beans = run[1];
  assert.ok(beans);
  const during = momentAt(run, beans.t + 10);
  assert.equal(during.till.screen, 'catalog');
  assert.deepEqual(during.pressed, { on: 'product', id: 0 });
  // the next call starts where this one ends, so the product's screen is what the next tap met
  const next = momentAt(run, beans.t + beans.ms);
  assert.equal(next.till.screen, 'product');
  assert.deepEqual(next.pressed, { on: 'add' });
  const last = momentAt(run, endOf(run));
  assert.equal(last.till.screen, 'dead');
  assert.equal(last.pressed, undefined);
});

test('the arrows stop at every step, at the crash and at the end, and go no further', () => {
  const stops = [0];
  for (let t = 0; t < endOf(run);) stops.push((t = nextStop(run, t, 1)));
  assert.deepEqual(stops, [...run.map((step) => step.t), endOf(run)]);
  assert.equal(nextStop(run, 0, 1), run[1]?.t);
  assert.equal(nextStop(run, 100, -1), run[1]?.t);
  assert.equal(nextStop(run, 78, -1), 0);
  assert.equal(nextStop(run, 0, -1), 0);
  assert.equal(nextStop(run, endOf(run), 1), endOf(run));
});

test('from problem to problem there is one in the recorded run, and two once a visitor broke it too', () => {
  const crash = endOf(run);
  assert.equal(nextStop(run, 0, 1, true), crash);
  assert.equal(nextStop(run, crash, -1, true), crash, 'the one there is, from itself');
  const both = mine([
    { on: 'open' },
    { on: 'product', id: 2 },
    { on: 'add' },
    { on: 'add' },
    { on: 'add' },
    { on: 'cart' },
    { on: 'checkout' },
    { on: 'place' },
  ]);
  assert.equal(nextStop(both, crash, 1, true), endOf(both));
  assert.equal(nextStop(both, endOf(both), -1, true), crash);
});

test("a visitor's taps go on the same clock, after the agent's, and a long wait is cut short", () => {
  const first = add(shop, run, { on: 'open' }, 90_000);
  const step = first.at(-1);
  assert.equal(step?.who, 'you');
  assert.ok(step && step.t > endOf(run) && step.t - endOf(run) < 2_000, String(step?.t));
  assert.deepEqual(step?.after, opened());
  // a tap that does nothing where it lands leaves no mark
  assert.equal(add(shop, first, { on: 'checkout' }, 0), first);
});

test('each tap has the request it sent, and the one that broke the app sent none', () => {
  assert.equal(run[0]?.request, undefined);
  assert.match(run[1]?.request?.path ?? '', /^\/products\//);
  assert.equal(run[2]?.request?.method, 'POST');
  assert.equal(place?.request, undefined);
  for (const { t, ms, request } of run)
    if (request) assert.ok(request.at >= t && request.at + request.ms <= t + ms, request.path);
});

test("the app's own words lead to the tap they name", () => {
  assert.deepEqual(tapFor(shop, 'Coffee beans'), { on: 'product', id: 0 });
  assert.deepEqual(tapFor(shop, 'Cart (3)'), { on: 'cart' });
  assert.throws(() => tapFor(shop, 'Nothing of the kind'), /no tap/);
});

test('one who has the phone is told what to try next, up to the crash and past the fix', () => {
  const buy: Tap[] = [
    { on: 'open' },
    { on: 'product', id: 0 },
    { on: 'add' },
    { on: 'add' },
    { on: 'add' },
    { on: 'cart' },
    { on: 'checkout' },
    { on: 'place' },
  ];
  const told = (fixed: boolean) => {
    let sofar: Run = add(shop, run, buy[0] ?? { on: 'open' }, 0, closed(fixed));
    const tips = [tipFor(shop, sofar.at(-1)?.after ?? opened())];
    for (const on of buy.slice(1)) {
      sofar = add(shop, sofar, on, 0);
      tips.push(tipFor(shop, sofar.at(-1)?.after ?? opened()));
    }
    return [...new Set(tips)];
  };
  assert.deepEqual(told(false), ['start', undefined, 'cart', 'ready', 'dead']);
  assert.deepEqual(told(true), ['mended', undefined, 'cart', 'ready', 'fixed']);
});

test('a tap is drawn with its request, and a crash on the line of what was logged', () => {
  const words = { you: 'You', tapped: 'Tap {name}', died: 'The app died' };
  const opens = add(shop, run, { on: 'open' }, 0);
  const beans = add(shop, opens, { on: 'product', id: 0 }, 0).at(-1);
  assert.ok(beans);
  const drawn = marksOf(beans, words);
  assert.match(drawn.rows, /You: Tap Coffee beans/);
  assert.match(drawn.asked, /^<i /);
  assert.equal(drawn.logged, '');
  assert.ok(place);
  const broke = marksOf(place, words);
  assert.equal(broke.asked, '');
  assert.match(broke.logged, /data-bad/);
  assert.match(broke.rows, new RegExp(`data-at="${endOf(run)}" data-who="crash"`));
});

test('a moment is written as a clock writes it', () => {
  assert.equal(clockOf(0), '0:00.0');
  assert.equal(clockOf(8189), '0:08.1');
  assert.equal(clockOf(61_250), '1:01.2');
});
