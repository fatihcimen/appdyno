import type { Parts } from './stage.ts';

/** Where a visitor's "rest" is kept, so the dragon stays at rest on the next visit. */
const KEY = 'appdyno:mascot';

const find = <T extends Element>(selector: string) => document.querySelector<T>(selector);
const parts = {
  layer: find<HTMLElement>('.mascot-layer'),
  view: find<HTMLCanvasElement>('.mascot-view'),
  body: find<HTMLButtonElement>('.mascot-body'),
  still: find<HTMLElement>('.mascot-still'),
};
/** The buttons that send it to rest: one in a corner of the window, one at the page's foot. */
const rests = [...document.querySelectorAll<HTMLButtonElement>('.mascot-rest')];
const corner = rests.find((rest) => rest.classList.contains('corner'));

const still = matchMedia('(prefers-reduced-motion: reduce)');
/** A visitor who asked for no motion or for less data gets the picture, and nothing is fetched. */
const mayMove = () =>
  !still.matches && !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;

// a browser may refuse the storage, as in a private window: the dragon then forgets, and still obeys
const resting = () => {
  try {
    return localStorage.getItem(KEY) === 'off';
  } catch {
    return false;
  }
};
const remember = (off: boolean) => {
  try {
    if (off) localStorage.setItem(KEY, 'off');
    else localStorage.removeItem(KEY);
  } catch {
    // nothing to keep it in
  }
};

// what the buttons say now, kept here too: a storage refused would forget it
let asleep = false;

/** What of the dragon is in the window now: the box it runs in, or its picture. */
const seen = new Set<Element>();
/** The corner's button stands by what it is about: the dragon as it runs, or the picture of the one at rest. */
const follow = () => {
  const about = asleep ? parts.still : parts.layer;
  corner?.toggleAttribute('data-away', !about || !seen.has(about));
};
const sight = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries)
    if (isIntersecting) seen.add(target);
    else seen.delete(target);
  follow();
});
for (const part of [parts.layer, parts.still]) if (part) sight.observe(part);

/** Shows the buttons, or not, and what a press of one would do. */
const show = (shown: boolean, off = resting()) => {
  asleep = off;
  for (const rest of rests) {
    const words = (off ? rest.dataset['wake'] : rest.dataset['rest']) ?? '';
    rest.hidden = !shown;
    rest.textContent = words;
    if (rest === corner) rest.title = words;
    rest.toggleAttribute('data-off', off);
  }
  follow();
};

let scene: Promise<{ close: () => void } | undefined> | undefined;

/** Brings the scene, the one large script of the page: after the page has loaded, and only where it may move. */
const wake = () => {
  const { layer, view, body, still } = parts;
  if (scene || !layer || !view || !body || !still) return;
  const all: Parts = { layer, view, body, still };
  scene = import('./stage.ts')
    .then(({ open }) => open(all))
    // the buttons come with the dragon itself, not before it: until then there is nothing to rest
    .then((opened) => {
      show(true, false);
      return opened;
    })
    // no WebGL, or a model that did not come: the picture stays, and there is nothing to send to rest
    .catch(() => {
      show(false);
      return undefined;
    });
};

const sleep = () => {
  void scene?.then((open) => open?.close());
  scene = undefined;
};

for (const rest of rests)
  rest.addEventListener('click', () => {
    const off = !asleep;
    remember(off);
    show(true, off);
    if (off) sleep();
    else wake();
  });
still.addEventListener('change', () => {
  show(mayMove());
  if (!mayMove()) sleep();
  else if (!resting()) wake();
});

if (mayMove()) {
  // one who sent it to rest before is offered to wake it at once
  show(resting());
  const start = () => {
    if (resting() || !mayMove()) return;
    if ('requestIdleCallback' in window) requestIdleCallback(wake, { timeout: 2000 });
    else setTimeout(wake, 200);
  };
  // the scene waits for the visitor's first move: until then the page is read, and its large script would only be
  // in the way of the first touch, most of all on a phone
  const FIRST = ['pointermove', 'pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
  const moved = () => {
    for (const name of FIRST) removeEventListener(name, moved);
    if (document.readyState === 'complete') start();
    else addEventListener('load', start, { once: true });
  };
  for (const name of FIRST) addEventListener(name, moved, { passive: true });
}
