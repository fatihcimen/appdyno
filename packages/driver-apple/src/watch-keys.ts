import { sleep, throwIfCancelled } from '@appdyno/core';
import { DeviceError, NODE_FLAGS as F, type TextResult, type Tree } from '@appdyno/protocol';
import { holdsText } from './sim-keys.js';

type Node = Tree['nodes'][number];
type Point = { x: number; y: number };

/** What typing on a watch asks of it: the app's read, the read of its keyboard (another process's), and a touch. */
export type WatchKeyboard = {
  read: () => Promise<Tree>;
  /** The keyboard's keys and its field, or undefined while it is not up. */
  keyboard: () => Promise<Tree | undefined>;
  tap: (p: Point) => Promise<void>;
};

const KEYBOARD_MS = 5_000;
/** Between a key and the next look at the keyboard, whose keys change case or plane after some. */
const KEY_GAP_MS = 120;
/** The keys that change the plane: to digits and back. */
const PLANES = ['numbers', 'letters'];

const centre = (n: Node): Point => ({
  x: Math.round((n.b[0] + n.b[2]) / 2),
  y: Math.round((n.b[1] + n.b[3]) / 2),
});
const shown = (n: Node) => (n.f & F.visible) !== 0;
const keyNamed = (t: Tree, label: string) =>
  t.nodes.find((n) => shown(n) && (n.d ?? '') === label && (n.c === 'Key' || n.c === 'Button'));
const fieldOf = (t: Tree, at?: Point) =>
  t.nodes.find(
    (n) =>
      shown(n) &&
      (n.f & F.editable) !== 0 &&
      (!at || (n.b[0] <= at.x && at.x <= n.b[2] && n.b[1] <= at.y && at.y <= n.b[3])),
  );
/** What the keyboard's own field holds: its text view's value, where it is not the field's placeholder. */
const typed = (t: Tree) => t.nodes.find((n) => n.c === 'TextView' || n.c === 'TextField')?.t ?? '';

/** What the keyboard's letters, digits and space type; anything else is refused before a key is touched. */
const TYPED = /^[A-Za-z0-9 ]$/;

const noKey = (c: string) =>
  new DeviceError(
    'UNSUPPORTED',
    `the watch's keyboard has no key for ${JSON.stringify(c)}: letters, digits and space are typed`,
  );

/** A key the keyboard did not show, after others were touched: what is in its field is part of the text. */
const keyMissing = (c: string) => {
  const e = new DeviceError(
    'TIMEOUT',
    `the watch's keyboard showed no key for ${JSON.stringify(c)}`,
  );
  e.sent = true;
  return e;
};

async function until<T>(look: () => Promise<T | undefined>, ms: number) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await look();
    if (v !== undefined || Date.now() >= end) return v;
    await sleep(100);
  }
}

/** The key that types `c` from the keyboard as it stands: the letter, the shift before it, or the plane's switch. */
function keyFor(t: Tree, c: string): Node | undefined {
  if (c === ' ') return keyNamed(t, 'space');
  const own = keyNamed(t, c);
  if (own) return own;
  const other = c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase();
  if (other !== c && keyNamed(t, other)) return keyNamed(t, 'shift');
  // a digit is on the other plane, and back from it a letter
  return PLANES.map((p) => keyNamed(t, p)).find((n) => n !== undefined);
}

/**
 * Text typed on a watch as a person types it: the field touched opens the system's keyboard, a process of its own over
 * the app, whose keys are found by their labels and touched one by one, each after a look at what the keyboard shows
 * (the first letter capitalized by itself, a plane of digits); Done puts the text in the field, read back there.
 * Keys sent as a hardware keyboard's do not reach a watch's text input.
 */
export async function typeOnWatch(
  text: string,
  opts: { at?: Point; replace?: boolean },
  k: WatchKeyboard,
): Promise<TextResult> {
  // eslint-disable-next-line @typescript-eslint/no-misused-spread -- a key types one code point
  const stray = [...text].find((c) => !TYPED.test(c));
  if (stray !== undefined) throw noKey(stray);
  const start = Date.now();
  let keyboard = await k.keyboard();
  const before = keyboard ? undefined : fieldOf(await k.read(), opts.at);
  if (!keyboard) {
    if (!before) throw new DeviceError('NOT_FOUND', 'no text field there to type into');
    await k.tap(centre(before));
    keyboard = await until(k.keyboard, KEYBOARD_MS);
    if (!keyboard) throw new DeviceError('TIMEOUT', "the watch's keyboard did not come up");
  }
  const focusMs = Date.now() - start;
  // a delete counts once the keyboard's field shows it went: one of five was lost in 1 of 20 runs, and a letter stayed
  let left = opts.replace ? (before?.t ?? typed(keyboard)).length : 0;
  for (let tries = left * 2 + 2; left > 0 && tries > 0; tries--) {
    const del = keyNamed(keyboard, 'delete');
    if (!del) break;
    const held = typed(keyboard);
    await k.tap(centre(del));
    await sleep(KEY_GAP_MS);
    keyboard = (await k.keyboard()) ?? keyboard;
    if (typed(keyboard) !== held) left--;
  }
  const was = typed(keyboard);
  // eslint-disable-next-line @typescript-eslint/no-misused-spread -- a key types one code point
  for (const c of [...text]) {
    // a plane's switch or a shift comes before the letter: at most two, then the letter itself
    for (let tries = 0; ; tries++) {
      throwIfCancelled('the text');
      const key = keyFor(keyboard, c);
      if (!key || tries > 2) throw keyMissing(c);
      await k.tap(centre(key));
      await sleep(KEY_GAP_MS);
      const pressed = key.d === c || (c === ' ' && key.d === 'space');
      keyboard = (await k.keyboard()) ?? keyboard;
      if (pressed) break;
    }
  }
  const holds = holdsText(typed(keyboard), was, text, opts.replace === true);
  const done = keyNamed(keyboard, 'Done');
  if (done) await k.tap(centre(done));
  const field = await until(async () => {
    if (await k.keyboard()) return undefined;
    return fieldOf(await k.read(), opts.at) ?? null;
  }, KEYBOARD_MS);
  const now = field?.t ?? '';
  return {
    mode: 'keys',
    focusMs,
    verified: field ? holdsText(now, before?.t ?? was, text, opts.replace === true) : holds,
  };
}
