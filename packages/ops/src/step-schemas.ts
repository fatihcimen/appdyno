import { CROWN_WORDS, must, SYSTEM_VIEWS, type SystemView } from '@appdyno/core';
import { KEYS, MODIFIERS, type Key, type Modifier } from '@appdyno/protocol';
import { z } from 'zod';
import { BUTTONS } from './keys.js';

/** The screen in the answer after an action: its changes, all of it, or nothing. */
export const Read = z.enum(['diff', 'full', 'none']).default('diff').describe('the screen after');

/** An app by its id, where a tool falls back on the selected one. */
export const App = z.string().max(200).optional().describe('default: the selected app');

// a check, not a pattern: a pattern in the schema costs the catalog on every tool that takes a ref
export const Ref = z
  .string()
  .refine((r) => /^@[a-z0-9]{1,10}(-\d{1,3})?$/.test(r), 'a ref as the screen shows it (@k3f9)');

// a check, not a schema bound, for the same reason as Ref
export const Coord = z.number().refine((v) => v >= 0 && v <= 10_000, 'a point on the screen');

export const Selector = z
  .object({
    text: z.string().optional(),
    id: z.string().optional(),
    role: z.string().optional(),
    // a check, not .int(): its safe-integer bounds would cost the catalog on every tool with a selector
    index: z.number().refine(Number.isInteger, 'a whole number').optional(),
  })
  .strict();

/** What a call that names no element is to do: where the words it may name are. */
export const NAME_AN_ELEMENT = 'read_screen lists the elements, each by its ref, role and words';

/** What a call whose selector several elements match is to do. */
export const PICK_ONE = 'give the selector an index, 0 for the first listed, or use a ref';

// a selector made by hand may hold a key set to undefined
export const showSelector = (sel: z.infer<typeof Selector>) =>
  Object.entries<unknown>(sel)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
    .join(' ');

export const Target = {
  ref: Ref.optional(),
  x: Coord.optional(),
  y: Coord.optional(),
  selector: Selector.optional(),
};

/** What a target is given by, said the same by each tool that takes one; which of them wins, each tool says itself. */
export const AIM = {
  ref: 'as read_screen gives it: @k3f9',
  x: 'with y, in tap units',
  y: 'tap units from the top',
  selector: 'by text (all or part of a label), id or role; index, from 0, of several',
};

export const Direction = z.enum(['up', 'down', 'left', 'right']);

/** A key as a tool takes it: the wire's `volumeUp` is `volume_up`. */
export const keyName = (k: Key) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

const WIRE_KEY: Record<string, Key | undefined> = Object.fromEntries(
  KEYS.map((k) => [keyName(k), k]),
);

export const viewNamed = (words: string) => SYSTEM_VIEWS.find((v): v is SystemView => v === words);

/** What a key is also called. */
const KEY_WORDS: Record<string, string | undefined> = {
  return: 'enter',
  esc: 'escape',
  backspace: 'delete',
};

/** A key's words as press_key lists them: what is held and a name in small letters, `return` as `enter`. */
function keyNamed(words: string) {
  const parts = words.split('+');
  const last = must(parts.pop(), 'a key');
  const named = last.length > 1 ? last.toLowerCase() : last;
  return [...parts.map((p) => p.toLowerCase()), KEY_WORDS[named] ?? named].join('+');
}

/** `command+a` as the wire has it: what is held, then the key by its name whatever its case, or a letter or digit. */
export function keyPress(words: string): { key: string; modifiers: Modifier[] } | undefined {
  const parts = words.split('+').map((p) => p.toLowerCase());
  // a capital letter alone would be a shift as well: a name is read whatever its case
  const given = must(words.split('+').pop(), 'a key');
  const named = given.length > 1 ? given.toLowerCase() : given;
  parts.pop();
  const last = KEY_WORDS[named] ?? named;
  const key = WIRE_KEY[last] ?? (/^[a-z0-9]$/.test(last) ? last : undefined);
  const modifiers = parts.filter((m): m is Modifier => MODIFIERS.includes(m as Modifier));
  if (!key || modifiers.length !== parts.length || (parts.length > 0 && BUTTONS.has(key)))
    return undefined;
  return { key, modifiers };
}

// a check, not an enum: 36 more words would cost the catalog more than the names in the description
/** Whether these words name a key, a view of the system a key opens, or a watch's crown. */
export const isKey = (k: string) =>
  !!keyPress(k) ||
  !!viewNamed(k.toLowerCase()) ||
  (CROWN_WORDS as readonly string[]).includes(k.toLowerCase());

/** What a key is, said to a caller that gave none. */
export const A_KEY = `a key: ${Object.keys(WIRE_KEY).join(', ')}, or a small letter or digit, held keys first: command+a (${MODIFIERS.join(', ')})`;

const KeyWords = z
  .string()
  .refine(isKey, A_KEY)
  // as press_key lists it, whatever case or other name it was given in: what reads the key after reads that
  .transform((k) => keyNamed(k));

export const WAIT_MS = 5_000;

export const MAX_WAIT_MS = 15_000;

export const SCROLL_MAX = 10;

export const Check = z.enum([
  'exists',
  'absent',
  'text',
  'enabled',
  'checked',
  'selected',
  'focused',
  'moves',
]);

const TapStep = z.object({ action: z.literal('tap'), ...Target }).strict();

/** How long a long press holds where nothing says. */
export const LONG_PRESS_MS = 800;

const LongPressStep = z
  .object({
    action: z.literal('long_press'),
    ...Target,
    durationMs: z.number().int().min(100).max(5_000).optional(),
  })
  .strict();

export const SwipeStep = z
  .object({
    action: z.literal('swipe'),
    direction: Direction,
    ...Target,
    // a share of the screen reads as a few tap units, and is refused so
    distance: z
      .number()
      .min(10, 'tap units, as x and y are: 10 to 5000')
      .max(5_000, 'tap units, as x and y are: 10 to 5000')
      .optional(),
    durationMs: z.number().int().min(50).max(5_000).optional(),
    exact: z.boolean().optional(),
  })
  .strict();

/** What one call types, in characters. */
export const MAX_TYPED = 500;

export const TypeStep = z
  .object({
    action: z.literal('type_text'),
    text: z.string().max(MAX_TYPED),
    ...Target,
    replace: z.boolean().optional(),
    submit: z.boolean().optional(),
  })
  .strict();

export const KeyStep = z
  .object({
    action: z.literal('press_key'),
    key: KeyWords,
    count: z.number().int().min(1).max(100).optional(),
  })
  .strict();

const DoubleTapStep = z.object({ action: z.literal('double_tap'), ...Target }).strict();

const DragStep = z
  .object({
    action: z.literal('drag'),
    ...Target,
    to: z.object(Target).strict(),
    durationMs: z.number().int().min(50).max(10_000).optional(),
    holdMs: z.number().int().min(0).max(5_000).optional(),
  })
  .strict();

export const WaitStep = z
  .object({
    action: z.literal('wait_for'),
    ref: Ref.optional(),
    selector: Selector.optional(),
    gone: z.boolean().default(false),
    timeoutMs: z.number().int().min(300).max(MAX_WAIT_MS).default(WAIT_MS),
  })
  .strict();

export const AssertStep = z
  .object({
    action: z.literal('assert'),
    ref: Ref.optional(),
    selector: Selector.optional(),
    check: Check.default('exists'),
    equals: z.string().max(2_000).optional(),
    expect: z.boolean().default(true),
    timeoutMs: z.number().int().min(0).max(MAX_WAIT_MS).default(0),
  })
  .strict();

export const ScrollStep = z
  .object({
    action: z.literal('scroll_to'),
    selector: Selector,
    direction: Direction.default('up'),
    maxSwipes: z.number().int().min(1).max(50).default(SCROLL_MAX),
    x: Coord.optional(),
    y: Coord.optional(),
  })
  .strict();

export const Step = z.discriminatedUnion('action', [
  TapStep,
  LongPressStep,
  DoubleTapStep,
  DragStep,
  SwipeStep,
  TypeStep,
  KeyStep,
  WaitStep,
  AssertStep,
  ScrollStep,
]);

export type Step = z.infer<typeof Step>;

/** The steps that only look and touch nothing: what they are given is what they look for on the screen. */
export const LOOKS_ONLY: ReadonlySet<string> = new Set<Step['action']>(['wait_for', 'assert']);
