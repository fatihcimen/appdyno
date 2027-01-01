/** A price as the app writes it, in dollars as the US writes them. Apart from the page's build, for a script to have, as is `msIn`. */
export const priceIn = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

/** A time as the page's reader writes a number: 1,378 ms in English, 1.378 ms in Turkish. */
export const msIn = (ms: number, lang: string) =>
  `${ms.toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-US')} ms`;

/** How many things are in a cart: how many there are of each, by its place in the catalog. */
export const countOf = (cart: Record<number, number>) =>
  Object.values(cart).reduce((sum, n) => sum + n, 0);
