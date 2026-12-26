import { BROKE, FIX, HOP, WATCH } from '../mascot/signals.ts';
import { priceIn } from './price.ts';
import { countOf, dueOf, opened, tap, type Shop, type Tap, type Till } from './till.ts';

/**
 * The shop example in a visitor's hands: each tap goes to the till, and the phone, the bags on the counter and the slip
 * the till beside it prints are drawn from what it says. The dragon hops when an order is placed, and coughs when the app dies.
 */

type Slips = Record<
  'start' | 'mended' | 'cart' | 'ready' | 'placed' | 'dead' | 'fixed',
  [string, string]
>;

for (const play of document.querySelectorAll<HTMLElement>('[data-play]')) {
  const $ = <T extends HTMLElement>(selector: string) => play.querySelector<T>(selector);
  const all = (selector: string) => play.querySelectorAll<HTMLElement>(selector);
  const shop = JSON.parse(play.dataset['shop'] ?? '{}') as Shop;
  const slips = JSON.parse(play.dataset['slips'] ?? '{}') as Slips;
  const glass = $('[data-screen]');
  const slip = $('[data-slip]');
  let till = opened();

  /** What the slip says of where the visitor is, or nothing new. */
  const slipFor = (now: Till): keyof Slips | undefined => {
    if (now.screen === 'dead') return 'dead';
    if (now.placed !== undefined) return now.fixed ? 'fixed' : 'placed';
    const most = Math.max(0, ...Object.values(now.cart));
    if (most >= shop.discounts.length) return 'ready';
    if (countOf(now.cart)) return 'cart';
    if (now.under.length) return undefined;
    // back at the shop's door with the fix in, there is nothing left to break
    return now.fixed ? 'mended' : 'start';
  };

  let said = '';
  const say = () => {
    const key = slipFor(till);
    if (!key || !slip) return;
    const filled = slips[key].map((line) =>
      line
        .replace('{count}', String(countOf(till.cart)))
        .replace('{price}', priceIn(till.placed ?? 0)),
    );
    if (filled.join() === said) return;
    said = filled.join();
    const [title = '', text = ''] = filled;
    const put = (selector: string, words: string) => {
      const at = $(selector);
      if (at) at.textContent = words;
    };
    put('[data-slip-title]', title);
    put('[data-slip-text]', text);
    put('[data-slip-status]', `${title} ${text}`);
    const watch = $('[data-slip-watch]');
    if (watch) watch.hidden = key !== 'dead';
    slip.removeAttribute('data-new');
    void slip.offsetWidth;
    slip.setAttribute('data-new', '');
  };

  const draw = () => {
    if (glass) glass.dataset['screen'] = till.screen;
    for (const screen of all('[data-is]')) screen.hidden = screen.dataset['is'] !== till.screen;
    const count = countOf(till.cart);
    for (const at of all('[data-count]')) at.textContent = String(count);
    const product = shop.goods[till.product];
    for (const at of all('[data-name]')) at.textContent = product?.name ?? '';
    for (const at of all('[data-price]')) at.textContent = priceIn(product?.cents ?? 0);
    for (const at of all('[data-mine]')) at.textContent = String(till.cart[till.product] ?? 0);
    const lines = $('[data-lines]');
    lines?.replaceChildren(
      ...Object.entries(till.cart).map(([id, quantity]) => {
        const li = document.createElement('li');
        li.className = 'line';
        const name = document.createElement('span');
        name.textContent = shop.goods[Number(id)]?.name ?? '';
        const times = document.createElement('span');
        times.className = 'dim';
        times.textContent = `× ${quantity}`;
        li.append(name, times);
        return li;
      }),
    );
    const checkout = $<HTMLButtonElement>('[data-on="checkout"]');
    if (checkout) checkout.disabled = !count;
    const placed = $('[data-placed]');
    const place = $('[data-on="place"]')?.parentElement;
    if (placed && place) {
      placed.hidden = till.placed === undefined;
      place.hidden = !placed.hidden;
      placed.textContent = `Order placed: ${priceIn(till.placed ?? 0)}`;
    }
    const due = dueOf(shop, till);
    const shown = $<HTMLElement>('[data-due]');
    if (shown) {
      shown.textContent = due === undefined ? '$--.--' : priceIn(due);
      shown.toggleAttribute('data-lost', due === undefined);
    }
    // the counter has room for three
    if (till.screen !== 'dead') {
      play.removeAttribute('data-fell');
      for (const bag of play.querySelectorAll('[data-bag]'))
        bag.toggleAttribute('hidden', Number(bag.getAttribute('data-bag')) >= count);
    } else play.setAttribute('data-fell', '');
    say();
  };

  const go = (tapped: Tap) => {
    const before = till;
    till = tap(shop, till, tapped);
    if (till === before) return;
    draw();
    // the button that was pressed may be gone with its screen: a key's next stop is the new one
    if (till.screen !== before.screen)
      $(`[data-is="${till.screen}"]`)?.focus({ preventScroll: true });
    if (till.screen === 'dead') document.dispatchEvent(new CustomEvent(BROKE));
    else if (till.placed !== undefined && before.placed === undefined) {
      // Place order gave its place to what it came to, which is said next
      $('[data-placed]')?.focus({ preventScroll: true });
      document.dispatchEvent(new CustomEvent(HOP));
    }
  };

  play.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('[data-on]') : null;
    if (!(button instanceof HTMLElement)) return;
    go({ on: button.dataset['on'], id: Number(button.dataset['id'] ?? 0) } as Tap);
  });
  $('[data-slip-watch]')?.addEventListener('click', () => {
    document.dispatchEvent(new CustomEvent(WATCH));
  });
  // the fix a visitor puts in further down the page is in the phone too
  document.addEventListener(FIX, (event) => {
    till = opened((event as CustomEvent<boolean>).detail);
    draw();
  });
}
