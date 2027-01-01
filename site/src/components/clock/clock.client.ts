import { BROKE, FIX, HOP } from '../mascot/signals.ts';
import { countOf, priceIn } from '../shop/price.ts';
import type { Shop, Tap, Till } from '../shop/till.ts';
import type { Tip } from './hand.ts';
import { clockOf, endOf, momentAt, nextStop, type Run } from './run.ts';

/**
 * The clock at the top of the page. One moment is shown at a time, by the slider, the slip, the buttons or the keys, and
 * the phone, the bags and the slip are drawn from it. A press on the phone takes it: from then on it is live, and each
 * tap goes on the same clock as the agent's.
 */

type Word = 'you' | 'tapped' | 'died' | 'noRequest' | 'quiet' | 'take' | 'live' | 'play' | 'pause';
type Given = {
  shop: Shop;
  run: Run;
  log: string;
  words: Record<Word, string> & { slips: Record<Tip, [string, string]> };
};

const root = document.querySelector<HTMLElement>('[data-clock]');
if (root) {
  const $ = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const all = (selector: string) => root.querySelectorAll<HTMLElement>(selector);
  /** Writes what it is given where the page has a place for it. */
  const say = (facts: Record<string, string | number>) => {
    for (const at of all('[data-say]')) {
      const fact = facts[at.dataset['say'] ?? ''];
      if (fact !== undefined) at.textContent = String(fact);
    }
  };
  /** Scrolls a box, and never the page, until a part of it is at its middle. */
  const centre = (box: HTMLElement, part: HTMLElement) => {
    const top = part.getBoundingClientRect().top - box.getBoundingClientRect().top;
    box.scrollTop += top - box.clientHeight / 2;
  };
  const tell = (signal: string) => document.dispatchEvent(new CustomEvent(signal));
  const given = JSON.parse($('[data-given]').textContent ?? '') as Given;
  const { shop, log, words } = given;
  const range = $<HTMLInputElement>('[data-range]');
  const lanes = $('[data-lanes]');
  const steps = $('[data-steps]');
  const play = $('[data-play]');
  const take = $('[data-take]');
  const placed = $('[data-say="placed"]');
  let { run } = given;
  let now = range.valueAsNumber;
  let live = false;
  let fixed = false;
  let playing = 0;
  let touched = 0;
  let drawn = '';

  /** What a visitor's own taps need, asked for when they reach for the phone. */
  let hand: typeof import('./hand.ts') | undefined;
  const reach = async () => (hand ??= await import('./hand.ts'));

  const drawPhone = ({ screen, product, cart, placed: paid }: Till, pressed?: Tap) => {
    const count = countOf(cart);
    const { name = '', cents = 0 } = shop.goods[product] ?? {};
    say({
      count,
      name,
      price: priceIn(cents),
      mine: cart[product] ?? 0,
      placed: `Order placed: ${priceIn(paid ?? 0)}`,
    });
    $('[data-screen]').dataset['screen'] = screen;
    for (const at of all('[data-is]')) at.hidden = at.dataset['is'] !== screen;
    $('[data-lines]').innerHTML = Object.entries(cart)
      .map(
        ([id, n]) =>
          `<li class="line">${shop.goods[Number(id)]?.name}<span class="dim">× ${n}</span></li>`,
      )
      .join('');
    $<HTMLButtonElement>('[data-on="checkout"]').disabled = !count;
    placed.hidden = paid === undefined;
    $('[data-on="place"]').parentElement!.hidden = !placed.hidden;
    for (const at of all('[data-down]')) at.removeAttribute('data-down');
    if (pressed) {
      const which = pressed.on === 'product' ? `[data-id="${pressed.id}"]` : '';
      const at = $(`[data-is="${screen}"] [data-on="${pressed.on}"]${which}`);
      at.dataset['down'] = '';
      centre($(`[data-is="${screen}"]`), at);
    }
    // the bags fall with the app, and the counter has room for three
    root.toggleAttribute('data-fell', screen === 'dead');
    all('[data-bag]').forEach((bag, n) => bag.toggleAttribute('hidden', n >= count));
  };

  /** Shows a moment: the whole of it is drawn when its step or its screen is another one, the grip each time. */
  const show = (t: number, stays = false) => {
    now = Math.min(endOf(run), Math.max(0, t));
    live = stays;
    lanes.style.setProperty('--now', String(now));
    range.value = String(now);
    say({ time: clockOf(now) });
    const { index, step, till, over, pressed } = momentAt(run, now);
    const key = [index, over, live, run.length].join();
    if (key === drawn) return;
    drawn = key;
    const died = step.bad && over;
    // the dragon coughs when the app dies before one's eyes, not when a crash is only looked up
    if (died && (playing || live)) tell(BROKE);
    drawPhone(till, pressed);
    const { request } = step;
    say({
      request: request ? `${request.method} ${request.path} ${request.status}` : words.noRequest,
      log: died ? log : words.quiet,
    });
    const told = live ? hand?.tipFor(shop, till) : 'past';
    if (told) {
      const [tip, more] = words.slips[told].map((line) =>
        line
          .replace('{count}', String(countOf(till.cart)))
          .replace('{price}', priceIn(till.placed ?? 0)),
      ) as [string, string];
      say({ tip, more, ...(live && { status: `${tip} ${more}` }) });
    }
    const rows = [...all('[data-at]')];
    for (const at of rows) at.ariaCurrent = null;
    const row = rows.findLast((at) => Number(at.dataset['at']) <= now);
    if (row) {
      row.ariaCurrent = 'step';
      centre(steps, row);
      range.ariaValueText = row.innerText.replace(/\s+/g, ' ');
    }
    take.textContent = live ? words.live : words.take;
    take.ariaPressed = String(live);
  };

  const turns = (on: boolean) => {
    play.toggleAttribute('data-playing', on);
    play.ariaLabel = play.title = on ? words.pause : words.play;
  };
  const stop = () => {
    cancelAnimationFrame(playing);
    playing = 0;
    turns(false);
  };
  const start = () => {
    let then = performance.now();
    if (now >= endOf(run)) show(0);
    const turn = (at: number) => {
      show(now + at - then);
      then = at;
      if (now >= endOf(run)) stop();
      else playing = requestAnimationFrame(turn);
    };
    playing = requestAnimationFrame(turn);
    turns(true);
  };

  /** A tap of the visitor's, on the clock after everything before it. Without one the app is opened again. */
  const go = async (tapped?: Tap) => {
    // whoever pressed something else, such as the switch further down, stays where they are
    const here = root.contains(document.activeElement);
    const { add, closed, marksOf } = await reach();
    const waited = performance.now() - touched;
    touched = performance.now();
    const next = tapped
      ? add(shop, run, tapped, waited)
      : add(shop, run, { on: 'open' }, waited, closed(fixed));
    const step = next.at(-1);
    if (next === run || !step) return;
    run = next;
    const { rows, ...marks } = marksOf(step, words);
    for (const [lane, html] of Object.entries(marks))
      $(`[data-lane="${lane}"]`).insertAdjacentHTML('beforeend', html);
    steps.insertAdjacentHTML('beforeend', rows);
    range.max = String(endOf(run));
    lanes.style.setProperty('--all', range.max);
    show(endOf(run), true);
    if (!here) return;
    const { before, after } = step;
    // the button that was pressed may be gone with its screen: a key's next stop is the new one
    if (after.screen !== before.screen)
      $(`[data-is="${after.screen}"]`).focus({ preventScroll: true });
    if (after.placed !== undefined) {
      placed.focus({ preventScroll: true });
      tell(HOP);
    }
  };

  root.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('button') : null;
    if (!button) return;
    const { on, id, at, go: to } = button.dataset;
    const was = playing;
    stop();
    if (on && live) void go({ on, id: Number(id) } as Tap);
    else if (on || button === take) {
      // what is shown is a picture of then: the first press comes back to now, as the visitor left it or with the app
      // opened again where a run took it down
      const last = run.at(-1);
      if (last?.who === 'you' && !last.bad) show(endOf(run), true);
      else if (!live) void go();
    } else if (at) show(Number(at));
    else if (to) show(nextStop(run, now, Number(to) || 1, to === 'crash'));
    else if (button === play && !was) start();
  });
  // on the way to the phone already, so the first tap waits for nothing
  for (const near of ['pointerover', 'focusin'])
    root.addEventListener(near, () => void reach(), { once: true, passive: true });
  range.addEventListener('input', () => {
    stop();
    show(range.valueAsNumber);
  });
  // from step to step by the arrows, and with Shift from crash to crash
  range.addEventListener('keydown', (event) => {
    const way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
    if (!way || event.metaKey || event.altKey || event.ctrlKey) return;
    event.preventDefault();
    stop();
    show(nextStop(run, now, way, event.shiftKey));
  });
  // the fix a visitor puts in further down the page is in the phone too
  document.addEventListener(FIX, (event) => {
    fixed = (event as CustomEvent<boolean>).detail;
    stop();
    void go();
  });
  root.dataset['moving'] = '';
}
