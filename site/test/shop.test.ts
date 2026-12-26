import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dueOf, opened, tap, totalOf, type Tap, type Till } from '../src/components/shop/till.ts';
import { CATALOG, DISCOUNTS, FLOW, msOf, priceOf } from '../src/shop.ts';

const shop = { goods: CATALOG, discounts: DISCOUNTS };
const play = (taps: Tap[], from: Till = opened()) =>
  taps.reduce((till, on) => tap(shop, till, on), from);
/** The checkout as the example's flow taps it, with a number of bags. */
const order = (bags: number): Tap[] => [
  { on: 'product', id: 0 },
  ...Array.from({ length: bags }, (): Tap => ({ on: 'add' })),
  { on: 'cart' },
  { on: 'checkout' },
  { on: 'place' },
];

test("the shop's discounts are the example's own", () => {
  assert.deepEqual(DISCOUNTS, [0, 0, 5]);
});

test('one bag and two are placed at their price, and the cart is empty after', () => {
  for (const [bags, price] of [
    [1, '$14.50'],
    [2, '$27.55'],
  ] as const) {
    const till = play(order(bags));
    assert.equal(till.screen, 'checkout');
    assert.equal(priceOf(till.placed ?? 0), price);
    assert.deepEqual(till.cart, {});
  }
});

test('three bags take the app down at Place order, as the bug in the example does', () => {
  const till = play(order(3));
  assert.equal(till.screen, 'dead');
  assert.equal(till.placed, undefined);
});

test('one product three times breaks, three products once each do not', () => {
  const each = [0, 1, 2].flatMap((id): Tap[] => [
    { on: 'product', id },
    { on: 'add' },
    { on: 'back' },
  ]);
  const till = play([...each, { on: 'cart' }, { on: 'checkout' }, { on: 'place' }]);
  assert.equal(till.placed, 1450 + 4900 + 2200);
});

test('the till on the counter shows what is due, then what was paid, and nothing it cannot add up', () => {
  const due = (taps: Tap[], from?: Till) => dueOf(shop, play(taps, from));
  assert.equal(due([]), 0);
  assert.equal(due(order(2).slice(0, 3)), 2755);
  assert.equal(due(order(2)), 2755);
  // the third bag is where the discounts end, before the app has died of it, and after
  assert.equal(due(order(3).slice(0, 4)), undefined);
  assert.equal(due(order(3)), undefined);
  assert.equal(due(order(3), opened(true)), 4133);
  assert.equal(due([...order(3), { on: 'open' }]), 0);
});

test("a call's time is written as its reader writes a number", () => {
  assert.equal(msOf(13596, 'en'), '13,596 ms');
  assert.equal(msOf(13596, 'tr'), '13.596 ms');
  assert.equal(msOf(161, 'tr'), '161 ms');
});

test('with the fix in, three bags are placed at the price the flow asserts', () => {
  const till = play(order(3), opened(true));
  assert.equal(`assert text="Order placed: ${priceOf(till.placed ?? 0)}"`, FLOW.at(-1));
});

test('an app that died opens anew: an empty cart, and the fix as it was', () => {
  const till = play([...order(3), { on: 'open' }]);
  assert.deepEqual(till, opened());
  assert.deepEqual(play([{ on: 'open' }], { ...opened(true), screen: 'dead' }), opened(true));
});

test('Back goes where the visitor came from, and nowhere from the first screen', () => {
  const inCart = play([{ on: 'product', id: 4 }, { on: 'cart' }]);
  assert.equal(inCart.screen, 'cart');
  const back = tap(shop, inCart, { on: 'back' });
  assert.deepEqual([back.screen, back.product], ['product', 4]);
  assert.equal(play([{ on: 'back' }, { on: 'back' }], back).screen, 'catalog');
});

test('an empty cart has no checkout, and a dead app takes no tap but the one that opens it', () => {
  assert.equal(play([{ on: 'cart' }, { on: 'checkout' }]).screen, 'cart');
  const dead = play(order(3));
  assert.equal(tap(shop, dead, { on: 'add' }), dead);
});

test('a total is in whole cents, each line rounded down as the example does', () => {
  assert.equal(totalOf(shop, { 0: 2, 3: 1 }, false), 2755 + 600);
  assert.equal(totalOf(shop, { 0: 3 }, false), undefined);
});
