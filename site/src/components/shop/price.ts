/** A price as the app writes it, in dollars as the US writes them. Apart from the page's build, for a script to have. */
export const priceIn = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
