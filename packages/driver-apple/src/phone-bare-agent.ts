import { decodePng, pngChange, readPicture, sleep } from '@appdyno/core';
import {
  DeviceError,
  KEY_USAGES,
  PROTOCOL,
  type ActParams,
  type Key,
  type METHODS,
  type Method,
  type Modifier,
  type Tree,
} from '@appdyno/protocol';
import type { z } from 'zod';
import { bareTree } from './phone-bare-tree.js';
import { layoutOf, RUNNER_HINT, strokesFor, type Stroke } from './phone-keys.js';
import type { BarePhoneLink } from './phone-stream-port.js';
import { HOME_SCREEN_APP } from './platform-screen.js';
import { settle } from './simsettle.js';
import { HID_MODIFIERS } from './simtouch.js';

/**
 * What the runner answers, answered by the phone's own services with nothing installed on it: reads by the screen's
 * picture and the accessibility walk, touches and keys by its input services, settling on the host by its pictures.
 */

type Answer = { result: unknown; binary?: Buffer };
type Params<M extends Method> = z.output<(typeof METHODS)[M]['params']>;
export type BareAgent = { [M in Method]?: (params: Params<M>) => Promise<Answer> };

/** A tap's finger rests this long; the spikes' taps did, 70 of 70. */
const TAP_MS = 60;
const DOUBLE_TAP_GAP_MS = 100;
/** A moving finger is reported once a frame. */
const MOVE_MS = 16;
/** Between strokes: the spikes typed 8 of 8 texts true so. */
const KEY_GAP_MS = 30;
/** After a tap that gives a field the focus, before its letters. */
const FOCUS_MS = 800;
/** A picture takes 0.5 to 1.6 s: a reaction has begun by the first, so stillness is awaited from it. */
const FIRST_MS = 500;
const REACTED_MS = 150;
/**
 * Stored bytes two pictures of a still screen differ by at most, measured on an iPhone 13 Pro Max: a field's caret
 * blinking 11,187; one letter typed into it 29,805; a still screen 0.
 */
const STILL_BYTES = 16_000;
/** A dark screen's picture: every sampled pixel this close to black. */
const DARK_SUM = 30;
const DARK_STEP = 97;
const KEYBOARD = 7;
const [DOWN, UP] = [1, 2] as const;
const SELECT_ALL = 0x04;
const DELETE = 0x2a;
const RETURN = 0x28;

const isDark = (png: Buffer) => {
  const img = decodePng(png);
  if (!img) return false;
  for (let i = 0; i < img.data.length; i += img.channels * DARK_STEP)
    if ((img.data[i] ?? 0) + (img.data[i + 1] ?? 0) + (img.data[i + 2] ?? 0) > DARK_SUM)
      return false;
  return true;
};

/**
 * Each phone's last read, while its picture is the screen's to the byte: a look at a screen that did not change, as a
 * wait's hold, is the picture alone, with no scan, no walk and no app in front asked. Kept only where the scan was the
 * accurate one and the walk answered: a second look at a fast scan's picture finds the accurate words.
 */
const lastRead = new WeakMap<BarePhoneLink, { picture: Buffer; tree: Tree }>();

/** The screen as its picture shows it, named where the walk names it; `shot`: a picture just taken of it. */
export async function readScreen(link: BarePhoneLink, shot?: Buffer): Promise<Tree> {
  const start = Date.now();
  const picture = shot ?? (await link.picture());
  const dark = link.dark();
  const kept = lastRead.get(link);
  if (kept && !dark && pngChange(kept.picture, picture) === 0)
    return { ...kept.tree, elapsedMs: Date.now() - start };
  // a dimmed lock screen is read no further: its words are a person's, and its walk answers nothing for 5 s
  const [{ words, level }, walk, front] = await Promise.all([
    dark ? { words: [], level: 'accurate' as const } : readPicture(picture),
    dark ? undefined : link.elements().catch(() => undefined),
    link.front(),
  ]);
  const tree = bareTree({
    words,
    walk: walk ?? [],
    size: link.screen,
    front,
    level,
    dark: dark || (!words.length && isDark(picture)),
    elapsedMs: Date.now() - start,
  });
  if (level === 'accurate' && walk) lastRead.set(link, { picture, tree });
  else lastRead.delete(link);
  return tree;
}

type Point = { x: number; y: number; t: number };

/** One finger along its points, each at its time from the first; a finger that stays where it is is not moved. */
async function finger(link: BarePhoneLink, points: Point[]) {
  const { w, h } = link.screen;
  const touch = (p: 0 | 1 | 2, x: number, y: number) =>
    link.input({ kind: 'touch', p, x: x / w, y: y / h });
  const [first, ...rest] = points;
  if (!first) return;
  await touch(0, first.x, first.y);
  // from here, as the first finger may wait for the phone to take one: late moves sent in one go are a fling
  const start = Date.now();
  const until = (t: number) => sleep(Math.max(0, start + t - Date.now()));
  let last = first;
  for (const next of rest) {
    const still = next.x === last.x && next.y === last.y;
    const moves = still ? 0 : Math.max(1, Math.floor((next.t - last.t) / MOVE_MS));
    for (let i = 1; i <= moves; i++) {
      const f = i / moves;
      await until(last.t + (next.t - last.t) * f);
      await touch(1, last.x + (next.x - last.x) * f, last.y + (next.y - last.y) * f);
    }
    await until(next.t);
    last = next;
  }
  await touch(2, last.x, last.y);
}

/** A key with what is held during it, then the gap before the next. */
async function chord(link: BarePhoneLink, usage: number, held: number[]) {
  const key = (u: number, state: 1 | 2) =>
    link.input({ kind: 'key', page: KEYBOARD, usage: u, state });
  for (const m of held) await key(m, DOWN);
  await key(usage, DOWN);
  await key(usage, UP);
  for (const m of [...held].reverse()) await key(m, UP);
  await sleep(KEY_GAP_MS);
}

const stroked = (link: BarePhoneLink, s: Stroke) =>
  chord(link, s.usage, [
    ...(s.shift ? [HID_MODIFIERS.shift] : []),
    ...(s.option ? [HID_MODIFIERS.option] : []),
  ]);

/** A key by its name, or a letter or digit where the phone's layout has it. */
async function pressKey(link: BarePhoneLink, name: string, modifiers: Modifier[] = []) {
  const held = modifiers.map((m) => HID_MODIFIERS[m]);
  if (name.length === 1) {
    const [s] = strokesFor(name, link.keyboard);
    if (s) await chord(link, s.usage, [...held, ...(s.shift ? [HID_MODIFIERS.shift] : [])]);
    return;
  }
  const at = KEY_USAGES[name as Key];
  if (!at) throw new DeviceError('UNSUPPORTED', `an iPhone has no ${name} key`);
  if (at.page === KEYBOARD) await chord(link, at.usage, held);
  else if (held.length)
    throw new DeviceError('UNSUPPORTED', `${name} is a button, which takes no modifier keys`);
  else await link.input({ kind: 'button', name });
}

async function send(link: BarePhoneLink, a: ActParams) {
  const at = (p: { x: number; y: number }, t: number): Point => ({ x: p.x, y: p.y, t });
  switch (a.kind) {
    case 'tap':
      return finger(link, [at(a, 0), at(a, TAP_MS)]);
    case 'doubleTap':
      await finger(link, [at(a, 0), at(a, TAP_MS)]);
      await sleep(DOUBLE_TAP_GAP_MS);
      return finger(link, [at(a, 0), at(a, TAP_MS)]);
    case 'longPress':
      return finger(link, [at(a, 0), at(a, a.durationMs)]);
    case 'swipe':
      return finger(link, [at(a.from, 0), at(a.to, a.durationMs)]);
    case 'gesture':
      if (a.pointers.length > 1)
        throw new DeviceError(
          'UNSUPPORTED',
          `a gesture of ${a.pointers.length} fingers: an iPhone driven with nothing installed takes one`,
          RUNNER_HINT,
        );
      return finger(link, a.pointers[0] ?? []);
    case 'key':
      return pressKey(link, a.key, a.modifiers);
  }
}

/** The settle and the read an action asks for, by pictures of the screen until two in a row are the same. */
async function after(
  link: BarePhoneLink,
  asked: { quietMs: number; maxMs: number } | undefined,
  read: 'none' | 'hash' | 'tree',
  actionAt: number,
) {
  const still = asked
    ? await settle<Buffer>({
        actionAt,
        quietMs: asked.quietMs,
        firstMs: FIRST_MS,
        reactedMs: REACTED_MS,
        maxMs: asked.maxMs,
        pollMs: 0,
        before: undefined,
        read: () => link.picture(),
        same: (a, b) => pngChange(a, b) <= STILL_BYTES,
        busy: () => false,
      })
    : undefined;
  const tree = read === 'none' ? undefined : await readScreen(link, still?.last);
  return {
    ...(still && {
      settle: {
        settled: still.settled,
        ms: still.elapsedMs,
        reads: still.reads,
        quietMs: asked?.quietMs,
      },
    }),
    ...(tree && { hash: tree.hash }),
    ...(tree && read === 'tree' && { tree }),
  };
}

/** The agent's answers on this phone; what a runner alone can do is not among them. */
export function bareAgent(
  link: BarePhoneLink,
  screenshot: (
    format: 'png' | 'jpeg',
    maxPx?: number,
  ) => Promise<{ meta: unknown; data: Buffer } | undefined>,
): BareAgent {
  return {
    hello: () =>
      Promise.resolve({
        result: {
          agentVersion: 'bare',
          protocol: PROTOCOL,
          platform: 'ios',
          osVersion: link.osVersion,
          model: link.model,
          screen: { ...link.screen, rotation: 0 },
        },
      }),
    'tree.get': async () => ({ result: await readScreen(link) }),
    'app.foreground': async () => ({ result: { pkg: (await link.front()) ?? HOME_SCREEN_APP } }),
    // the app read is the one in front, whichever it is
    'app.target': () => Promise.resolve({ result: {} }),
    act: async (p) => {
      await send(link, p.action);
      const letter = p.action.kind === 'key' && p.action.key.length === 1;
      const layout = letter ? layoutOf(link.keyboard) : undefined;
      return {
        result: { ...(await after(link, p.settle, p.read, Date.now())), ...(layout && { layout }) },
      };
    },
    'text.keys': async (p) => {
      for (const s of strokesFor(p.text, link.keyboard)) await stroked(link, s);
      return { result: { focusMs: 0 } };
    },
    'text.set': async (p) => {
      // refused before anything is touched
      const strokes = strokesFor(p.text, link.keyboard);
      if (p.at) {
        await finger(link, [
          { ...p.at, t: 0 },
          { ...p.at, t: TAP_MS },
        ]);
        await sleep(FOCUS_MS);
      }
      if (p.replace) {
        await chord(link, SELECT_ALL, [HID_MODIFIERS.command]);
        await chord(link, DELETE, []);
      }
      for (const s of strokes) await stroked(link, s);
      // read back where the walk reaches the field: a secure one, or one it does not reach, says nothing
      const value = await link.typedValue().catch(() => undefined);
      const verified =
        value === undefined ? undefined : p.replace ? value === p.text : value.endsWith(p.text);
      const submit = p.submit && verified !== false;
      if (submit) await chord(link, RETURN, []);
      const done = Date.now();
      const layout = layoutOf(link.keyboard);
      return {
        result: {
          ...(await after(link, p.settle, p.read, done)),
          mode: 'keys',
          focusMs: p.at ? FOCUS_MS : 0,
          ...(verified !== undefined && { verified }),
          ...(p.submit && { submitted: submit }),
          ...(layout && { layout }),
          // what the screen shows the field holding: a secret's is never said
          ...(verified === false && value !== undefined && !p.secret && { landed: value }),
        },
      };
    },
    screenshot: async (p) => {
      const shot = await screenshot(p.format, p.maxPx);
      if (!shot) throw new DeviceError('DEVICE_GONE', 'the phone gave no picture of its screen');
      return { result: shot.meta, binary: shot.data };
    },
  };
}
