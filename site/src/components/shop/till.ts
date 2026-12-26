/**
 * The shop example as a visitor can play it: its screens, its cart, and the bug it keeps. Pure, and by the example's
 * own prices and discounts, so what breaks here is what breaks in the app.
 */

export type Shop = { goods: { name: string; cents: number }[]; discounts: number[] };

/** How many of each product, by its place in the catalog. */
type Cart = Record<number, number>;

export type Screen = 'catalog' | 'product' | 'cart' | 'checkout' | 'dead';

export type Till = {
  screen: Screen;
  /** The product shown, by its place in the catalog. */
  product: number;
  cart: Cart;
  /** What was paid, once an order is placed. */
  placed?: number;
  /** Whether the bug is fixed. */
  fixed: boolean;
  /** The screens under this one, for Back. */
  under: Screen[];
};

export type Tap =
  { on: 'product'; id: number } | { on: 'add' | 'cart' | 'checkout' | 'place' | 'back' | 'open' };

/** The app as it opens: its catalog, and nothing in the cart. */
export const opened = (fixed = false): Till => ({
  screen: 'catalog',
  product: 0,
  cart: {},
  fixed,
  under: [],
});

export const countOf = (cart: Cart) => Object.values(cart).reduce((sum, n) => sum + n, 0);

/** What a cart costs in cents, or nothing where a line reads past the end of the discounts: the app dies there. */
export const totalOf = ({ goods, discounts }: Shop, cart: Cart, fixed: boolean) => {
  let sum = 0;
  for (const [id, quantity] of Object.entries(cart)) {
    const discount = discounts[fixed ? Math.min(quantity, discounts.length - 1) : quantity];
    if (discount === undefined) return undefined;
    const cents = (goods[Number(id)]?.cents ?? 0) * quantity;
    sum += cents - Math.floor((cents * discount) / 100);
  }
  return sum;
};

/**
 * What the till on the counter shows, in cents: what is in the cart, or what was just paid. Nothing where it cannot be
 * added up, which is seen from the third bag on, before Place order dies of it.
 */
export const dueOf = (shop: Shop, till: Till) =>
  till.placed ?? totalOf(shop, till.cart, till.fixed);

const to = (till: Till, screen: Screen): Till => ({
  ...till,
  screen,
  under: [...till.under, till.screen],
});

/** The app after a tap. One that does nothing there gives it back as it was. */
export const tap = (shop: Shop, till: Till, tapped: Tap): Till => {
  if (till.screen === 'dead') return tapped.on === 'open' ? opened(till.fixed) : till;
  switch (tapped.on) {
    case 'product':
      return { ...to(till, 'product'), product: tapped.id };
    case 'add':
      return {
        ...till,
        cart: { ...till.cart, [till.product]: (till.cart[till.product] ?? 0) + 1 },
      };
    case 'cart':
      return to(till, 'cart');
    case 'checkout':
      return countOf(till.cart) ? to(till, 'checkout') : till;
    case 'place': {
      const placed = totalOf(shop, till.cart, till.fixed);
      return placed === undefined
        ? { ...till, screen: 'dead', under: [] }
        : { ...till, placed, cart: {} };
    }
    case 'back': {
      const screen = till.under.at(-1);
      if (!screen) return till;
      const { placed: _, ...rest } = till;
      return { ...rest, screen, under: till.under.slice(0, -1) };
    }
    case 'open':
      return till;
  }
};
