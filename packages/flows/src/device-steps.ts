import { AUDIT_SETTINGS, THROTTLE_SAYS, throttleOf } from '@appdyno/core';
import type { FlowStep } from './format.js';
import { mockRule } from './mock.js';
import { FlowError, quote, show, tokens } from './tokens.js';

/** As `check_screen` `visual` takes a name: no folder in it, so a picture stays in the folder it is kept in. */
const PICTURE_NAME = /^[\w.-]{1,100}$/;
const NUMBER = String.raw`(\d+(?:\.\d+)?)`;
// a mask may start off the screen's edge
const PLACE = String.raw`(-?\d+(?:\.\d+)?)`;
const RECT = new RegExp(`^${PLACE},${PLACE},${NUMBER},${NUMBER}$`);
/** A status a request is asked for by: one, a class of them, all that went wrong, or that no answer came. */
export const STATUS = /^(\d{3}|\dxx|problem|failed)$/;
const MASK_KEYS = ['id', 'role', 'text'] as const;

const POINT = new RegExp(`^${NUMBER},${NUMBER}$`);

/** Where a `drag` step lets go: a point `x,y` in tap units, or an element by selector words, as `id=bin`. */
export function dropOf(value: string, line = 0): { x: number; y: number } | { selector: Mask } {
  const [x, y] = POINT.exec(value)?.slice(1).map(Number) ?? [];
  if (x !== undefined && y !== undefined) return { x, y };
  const wrong = new FlowError(`to is x,y or id=, role=, text=: ${value}`, line);
  return { selector: wordsOf(value, line, wrong) };
}

/** What a `visual` step leaves out of its comparison, as `check_screen` `visual` takes it. */
export type Mask = {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  id?: string;
  role?: string;
  text?: string;
};

/** A mask's words in a flow: `x,y,w,h` in tap units, or selector words, `id=clock` or `role=image text="Map"`. */
export function maskOf(value: string, line = 0): Mask {
  const wrong = () => new FlowError(`a mask is x,y,w,h or id=, role=, text=: ${value}`, line);
  const rect = RECT.exec(value)?.slice(1).map(Number);
  if (rect) {
    const [x, y, w, h] = rect;
    if (!w || !h) throw new FlowError(`a mask has a width and a height: ${value}`, line);
    return { x, y, w, h };
  }
  return wordsOf(value, line, wrong());
}

/** Selector words in one value, `id=clock` or `role=image text="Map"`: what names an element inside a step's argument. */
function wordsOf(value: string, line: number, wrong: FlowError) {
  const words: Mask = {};
  for (const t of tokens(value, line)) {
    const key = MASK_KEYS.find((k) => k === t.key);
    if (!key) throw wrong;
    words[key] = t.value;
  }
  if (Object.keys(words).length === 0) throw wrong;
  return words;
}

/** A mask as a flow writes it, which `maskOf` reads back. */
export function maskText(m: Mask): string {
  const words = [
    ...(m.id !== undefined ? [`id=${show(m.id)}`] : []),
    ...(m.role !== undefined ? [`role=${show(m.role)}`] : []),
    ...(m.text !== undefined ? [`text=${quote(m.text)}`] : []),
  ];
  return words.length > 0 ? words.join(' ') : [m.x, m.y, m.w, m.h].map(Number).join(',');
}

/** The settings a line names with no value, each a one-shot that takes none, or none it needs. */
export const VALUELESS_SETTINGS: readonly string[] = ['shake', 'memory_warning', 'unlock'];

/** A `mock` line is a rule, or with no request what rules are made of and what becomes of a request none takes. */
function checkMock(st: FlowStep, line: number) {
  const { from, unmatched, ...rule } = st.args;
  if (st.args.request !== undefined) return void mockRule(st, line);
  if (from === undefined && unmatched === undefined)
    throw new FlowError('mock needs request', line);
  if (Object.keys(rule).length > 0)
    throw new FlowError('mock: with no request, only from= and unmatched=', line);
  if (unmatched !== undefined && unmatched !== 'pass' && unmatched !== 'fail')
    throw new FlowError(`mock: unmatched is pass or fail: ${String(unmatched)}`, line);
}

/** The longest a check waits, as the tools' own. */
const MAX_WAIT_MS = 15_000;

/** The longest a run waits for an element: a sync, an upload or a first start takes minutes, where a tool's call may not. */
const MAX_ELEMENT_WAIT_MS = 600_000;

/** What an audit step counts against its `max=`: the failed WCAG findings that are certain, those likely too, or all. */
export const AUDIT_GATES = ['certain', 'likely', 'all'];

/**
 * The gate of an audit step that names none: every finding, as 1.4 counted and as the platform's own test audit does.
 * What a team accepted is kept in its baseline file, and `gate=` narrows a step. A recording writes it, so that its
 * count stays the count of the gate it was made with.
 */
export const AUDIT_GATE = 'all' as const;

const whole = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** What the checks a run makes itself need: a count, what the clipboard holds, a notification's words, an audit's threshold. */
function checkOwnStep(st: FlowStep, line: number) {
  const a = st.args;
  const no = (why: string) => new FlowError(`${st.action}: ${why}`, line);
  const ranged = a.min !== undefined || a.max !== undefined;
  // a check of what moves watches once, for a tool's own most: still that long, it would pass for the ten minutes asked
  const forElement =
    st.action === 'wait_for' ||
    (st.action === 'assert' && a.check !== 'count' && a.check !== 'moves');
  const most = forElement ? MAX_ELEMENT_WAIT_MS : MAX_WAIT_MS;
  if (a.timeoutMs !== undefined && !(whole(a.timeoutMs) && Number(a.timeoutMs) <= most))
    throw no(`timeoutMs is 0 to ${most}`);
  if (st.action === 'assert' && a.check !== 'count') {
    if (ranged) throw no('min and max are for check=count');
    // read by no other check, so a step that gives it passed whatever the element says
    if (a.equals !== undefined && a.check !== 'text')
      throw no('equals is for check=text or check=count');
    return;
  }
  if (st.action === 'assert') {
    if (st.selector?.index !== undefined) throw no('check=count counts every match: no index');
    if (a.expect !== undefined) throw no('check=count takes no expect: give the count');
    if ((a.equals !== undefined) === ranged)
      throw no('check=count takes equals=3, or min= and max=, one or the other');
    // a name is filled when the flow runs
    if (a.equals !== undefined && !/^\d+$|\$\{/.test(String(a.equals)))
      throw no(`equals is a count: ${String(a.equals)}`);
    if ([a.min, a.max].some((v) => v !== undefined && !whole(v)))
      throw no('min and max are whole numbers');
  }
  if (st.action === 'clipboard') {
    const given = [a.text, a.equals, a.contains].filter((v) => v !== undefined).length;
    if (given !== 1)
      throw no('a text to put there, or equals= or contains= to check what it holds, one of them');
    if (a.text !== undefined && a.timeoutMs !== undefined) throw no('timeoutMs is for a check');
  }
  if (st.action === 'notification' && a.contains === undefined)
    throw no('contains= the words its title or text has');
  if (st.action === 'audit' && a.max !== undefined && !whole(a.max))
    throw no('max is a whole number of findings');
  if (st.action === 'audit' && a.gate !== undefined && !AUDIT_GATES.includes(String(a.gate)))
    throw no(`gate is ${AUDIT_GATES.join(', ')}`);
  const unknown = String(a.settings ?? '')
    .split(',')
    .filter((x) => x && !AUDIT_SETTINGS.includes(x));
  if (st.action === 'audit' && unknown.length)
    throw no(`settings are ${AUDIT_SETTINGS.join(', ')}, by commas: not ${unknown.join(', ')}`);
}

const THROTTLE_PARTS = ['delayMs', 'down', 'up', 'loss'] as const;

/**
 * The throttle a `network throttle` line names, as `capture_network` `throttle` takes it: its name, or its parts as
 * `delayMs=300 loss=5`; none where it names neither.
 */
export function throttleWords(a: FlowStep['args']) {
  const parts = THROTTLE_PARTS.flatMap((k) => (a[k] === undefined ? [] : [`${k}=${String(a[k])}`]));
  return a.value === undefined ? parts.join(' ') || undefined : String(a.value);
}

/** A `network` line: `strict` on or off, or `throttle` and a throttle's word, checked here unless a name fills it in. */
function checkNetwork(a: FlowStep['args'], line: number) {
  const parted = THROTTLE_PARTS.some((k) => a[k] !== undefined);
  const value = throttleWords(a);
  if (a.name === 'strict' && !parted && ['on', 'off', undefined].includes(value)) return;
  if (a.name !== 'throttle')
    throw new FlowError('network: strict, strict on, strict off, or throttle and its name', line);
  if (parted && a.value !== undefined)
    throw new FlowError(
      `network throttle: a name or its parts, not both: ${String(a.value)}`,
      line,
    );
  if (value === undefined)
    throw new FlowError(`network throttle needs a name: ${THROTTLE_SAYS}`, line);
  if (value.includes('${')) return;
  try {
    throttleOf(value);
  } catch {
    throw new FlowError(`network throttle is ${THROTTLE_SAYS}, not ${value}`, line);
  }
}

/** The most requests a `request` step counts, and `capture_network` `check`: each is named where the count is not met. */
export const MAX_COUNT = 50;

/** A `request` line: a status as a check takes one, and `none` or a count, one of them. */
function checkRequest(st: FlowStep, line: number) {
  const a = st.args;
  if (a.status !== undefined && !STATUS.test(String(a.status)))
    throw new FlowError(
      `request: status is 404, 4xx, problem or failed: ${String(a.status)}`,
      line,
    );
  if (a.none === true && a.count !== undefined)
    throw new FlowError('request: none is count=0: give one of them', line);
  if (a.count !== undefined && !(whole(a.count) && Number(a.count) <= MAX_COUNT))
    throw new FlowError(`request: count is 0 to ${MAX_COUNT}`, line);
}

/** What a `screenshot`, `visual` or `setting` line needs beyond its words, refused as its line's error. */
export function checkDeviceStep(st: FlowStep, line: number) {
  const a = st.args;
  if (['assert', 'wait_for', 'clipboard', 'audit', 'notification'].includes(st.action))
    checkOwnStep(st, line);
  if (st.action === 'mock') checkMock(st, line);
  if (st.action === 'wait' && !(whole(a.ms) && Number(a.ms) >= 1 && Number(a.ms) <= MAX_WAIT_MS))
    throw new FlowError(`wait: ms is 1 to ${MAX_WAIT_MS}`, line);
  if (st.action === 'network') checkNetwork(a, line);
  if (st.action === 'request') checkRequest(st, line);
  if (st.action === 'drag') {
    if (a.to === undefined)
      throw new FlowError('drag needs to: a point x,y or an element, as to="id=bin"', line);
    // a name is filled when the flow runs
    const drop = String(a.to).includes('${') ? undefined : dropOf(String(a.to), line);
    if (drop && 'x' in drop && !st.flags.includes('coordinates'))
      throw new FlowError('drag: a point to let go at is flagged !coordinates', line);
  }
  for (const name of st.action === 'prepare' ? ((a.gives as string[] | undefined) ?? []) : [])
    if (!/^[A-Z_][A-Z0-9_]*$/.test(name))
      throw new FlowError(`prepare: gives names are like MY_NAME: ${name}`, line);
  if ((st.action === 'screenshot' || st.action === 'visual') && !PICTURE_NAME.test(String(a.name)))
    throw new FlowError(
      `${st.action}: a name is letters, digits, dot, dash and underscore: ${String(a.name)}`,
      line,
    );
  if (st.action === 'visual') {
    if (typeof a.tolerance === 'number' && !(a.tolerance >= 0 && a.tolerance <= 100))
      throw new FlowError('visual: tolerance is a percent of the pixels, 0 to 100', line);
    for (const m of (a.mask as string[] | undefined) ?? []) maskOf(m, line);
  }
  if (st.action !== 'setting') return;
  // said without the line's words: one of them may be the passcode
  if (
    a.name === 'passcode' ||
    (a.name === 'preset' &&
      String(a.value ?? '')
        .split(/[\s,]+/)
        .some((pair) => /^passcode(=|$)/i.test(pair)))
  )
    throw new FlowError(
      'setting: a file holds no passcode, in a preset line either. Save it before the run, by appdyno passcode set, and open the device with setting unlock',
      line,
    );
  if (a.name === 'restore' && Object.keys(a).length > 1)
    throw new FlowError(
      'setting restore puts back every setting changed: it takes nothing more',
      line,
    );
  if (a.name !== 'restore' && a.value === undefined && !VALUELESS_SETTINGS.includes(String(a.name)))
    throw new FlowError(
      `setting ${String(a.name)} needs a value, as in setting dark_mode on`,
      line,
    );
}
