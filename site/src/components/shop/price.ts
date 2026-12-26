/** A price as the app writes it, in dollars as the US writes them. Apart from the page's build, for a script to have, as is `msIn`. */
export const priceIn = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

/** A time as the page's reader writes a number: 1,378 ms in English, 1.378 ms in Turkish. */
export const msIn = (ms: number, lang: string) =>
  `${ms.toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-US')} ms`;
