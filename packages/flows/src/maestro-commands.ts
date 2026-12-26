import type { FlowStep } from './format.js';
import { MAESTRO_KEYS, SCROLL } from './maestro.js';
import { appOf, launch } from './maestro-launch.js';
import {
  act,
  checks,
  Options,
  step,
  targetOf,
  under,
  wrong,
  type Cx,
  type Steps,
  type Target,
} from './maestro-options.js';
import { COPIED, flowString, NO_JAVASCRIPT, NoForm, wordsOf } from './maestro-words.js';
import type { Y } from './maestro-yaml.js';

const MOST_TAPS = 50;

function press(action: 'tap' | 'double_tap' | 'long_press', o: Options): Steps {
  const target = targetOf(o);
  o.leftOut(
    ['retryTapIfNoChange', 'waitUntilVisible', 'waitToSettleTimeoutMs', 'delay'],
    'a tap here waits for its target to hold still, then for the screen to settle, and is sent once',
  );
  const times = o.number('repeat') ?? 1;
  if (!Number.isInteger(times) || times < 1 || times > MOST_TAPS)
    throw new NoForm(`repeat ${times}: a flow has a line for each, ${MOST_TAPS} at most`);
  const [last] = act(action, target).slice(-1);
  return [
    ...checks(target),
    ...Array<FlowStep[]>(times)
      .fill(last ? [last] : [])
      .flat(),
  ];
}

const MOST_WAIT_MS = 600_000;
const LEAST_WAIT_MS = 300;
/** What a flow's step waits unless it says otherwise. */
const WAIT_MS = 10_000;

/** A wait's time as a flow has it, said where it is not the same. */
function waitOf(o: Options, key: string): number | undefined {
  const asked = o.number(key);
  if (asked === undefined) return undefined;
  const ms = Math.round(Math.min(MOST_WAIT_MS, Math.max(LEAST_WAIT_MS, asked)));
  if (ms !== asked) o.cx.say(`${key} ${asked} is ${ms} ms here`);
  return ms === WAIT_MS ? undefined : ms;
}

function shown(target: Target, timeoutMs?: number): Steps {
  const { selector, states, part } = target;
  if (states.length > 0) return checks(target, { timeoutMs });
  if (
    timeoutMs === undefined &&
    selector.id !== undefined &&
    selector.text !== undefined &&
    !part
  ) {
    const { text, ...named } = selector;
    return [step('assert', { check: 'text', equals: text }, named)];
  }
  return [step('assert', { timeoutMs }, selector)];
}

function notShown(o: Options): Steps {
  const target = targetOf(o, true);
  if (target.states.length === 0) return [step('assert', { check: 'absent' }, target.selector)];
  o.cx.say('it has to be there here, in another state: there it may also be gone');
  return checks({ ...target, states: target.states.map(([s, yes]) => [s, !yes]) });
}

function waitUntil(o: Options): Steps {
  const timeoutMs = waitOf(o, 'timeout');
  const steps: Steps = [];
  if (o.has('visible')) {
    const target = under(o, 'visible');
    steps.push(
      ...(target.states.length > 0
        ? checks(target, { timeoutMs })
        : [step('wait_for', { timeoutMs }, target.selector)]),
    );
  }
  if (o.has('notVisible')) {
    const target = under(o, 'notVisible', true);
    if (target.states.length > 0)
      throw new NoForm('a wait for an element to leave a state', 'assert <selector> check=enabled');
    steps.push(step('wait_for', { gone: true, timeoutMs }, target.selector));
  }
  if (steps.length === 0) throw wrong('it waits for nothing: it has no visible and no notVisible');
  return steps;
}

const KEYS = new Map([
  ...Object.entries(MAESTRO_KEYS).map(([ours, theirs]) => [theirs.toLowerCase(), ours] as const),
  ['back', 'back'],
  ['escape', 'escape'],
]);

function key(o: Options): Steps {
  const named = o.needs('key');
  const ours = KEYS.get(named.toLowerCase());
  if (!ours) throw new NoForm(`press_key has no ${named}`);
  return [step('press_key', { key: ours })];
}

/** The most a `press_key` presses in one step. */
const MOST_PRESSES = 100;

function erase(o: Options): Steps {
  // Maestro's own count, where none is given
  const count = o.number('charactersToErase') ?? 50;
  if (!Number.isInteger(count) || count < 1 || count > 1_000) throw wrong('it erases 1 to 1000');
  const steps: Steps = [];
  for (let left = count; left > 0; left -= MOST_PRESSES)
    steps.push(step('press_key', { key: 'delete', count: Math.min(left, MOST_PRESSES) }));
  return steps;
}

const DIRECTIONS = ['up', 'down', 'left', 'right'];

function directionOf(o: Options): string | undefined {
  const way = o.text('direction')?.toLowerCase();
  if (way !== undefined && !DIRECTIONS.includes(way)) throw wrong(`there is no direction ${way}`);
  return way;
}

function swipe(o: Options): Steps {
  if (o.has('start') || o.has('end'))
    throw new NoForm(
      'a flow has no swipe from point to point in percents',
      'swipe up, down, left or right, with id= or text= of what it is on; or scroll_to an element',
    );
  const direction = directionOf(o);
  if (!direction) throw wrong('it has no direction');
  const ms = o.number('duration');
  const durationMs = ms === undefined ? undefined : Math.min(5_000, Math.max(50, Math.round(ms)));
  if (durationMs !== ms) o.cx.say(`duration ${String(ms)} is ${String(durationMs)} ms here`);
  o.leftOut(['waitToSettleTimeoutMs'], 'a swipe here waits for the screen to settle');
  if (!o.has('from')) return [step('swipe', { direction, durationMs })];
  return act('swipe', under(o, 'from'), { direction, durationMs });
}

/** Maestro names the way the view goes; a flow, as a swipe does, the way the finger goes. */
const FINGER = Object.fromEntries(Object.entries(SCROLL).map(([ours, theirs]) => [theirs, ours]));

function scrollUntil(o: Options): Steps {
  const way = FINGER[(directionOf(o) ?? 'down').toUpperCase()];
  const target = under(o, 'element');
  const whole = o.text('visibilityPercentage') === '100' ? [] : ['visibilityPercentage'];
  o.leftOut(
    ['timeout', 'speed', 'centerElement', 'waitToSettleTimeoutMs', ...whole],
    'scroll_to counts its swipes, 10 unless maxSwipes= says otherwise, and ends where the element can be tapped',
  );
  const at = way === 'up' ? undefined : way;
  return [step('scroll_to', { direction: at }, target.selector), ...checks(target)];
}

/** A picture's name as a flow has it, one word with no folder. */
function pictureOf(o: Options): string {
  const path = o.needs('path');
  const name = path
    .replace(/^.*[\\/]/, '')
    .replace(/\.png$/i, '')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  if (!name) throw wrong('its path names no picture');
  if (name !== path.replace(/\.png$/i, ''))
    o.cx.say(`kept as ${name}.png, where the run keeps its pictures`);
  return name;
}

const wholeScreen = (o: Options) =>
  o.leftOut(
    ['cropOn'],
    'a flow keeps the whole screen; a visual step takes mask= for what is not to count',
  );

/** `on` or `off` for Maestro's `Enabled` and `Disabled`. */
function switched(o: Options, name: string): Steps {
  const value = o.needs('value').toLowerCase();
  if (value !== 'enabled' && value !== 'disabled') throw wrong(`there is no value ${value}`);
  return [step('setting', { name, value: value === 'enabled' ? 'on' : 'off' })];
}

const ORIENTATIONS = ['portrait', 'landscape_left', 'landscape_right', 'upside_down'];

function orientation(o: Options): Steps {
  const asked = o.needs('orientation').toLowerCase().replaceAll('_', '');
  const value = ORIENTATIONS.find((x) => x.replaceAll('_', '') === asked);
  if (!value) throw wrong(`there is no orientation ${asked}`);
  return [step('setting', { name: 'orientation', value })];
}

function media(o: Options): Steps {
  const files = o.at('files');
  if (files?.kind !== 'list') throw wrong('it takes a list of files');
  o.cx.say('a file is found from the folder the run starts in, not from the flow');
  return files.items.map((y) => {
    if (y.kind !== 'word') throw wrong('a file is one path');
    return step('setting', { name: 'media', value: flowString(wordsOf(y.text, o.cx)) });
  });
}

function location(o: Options): Steps {
  const [lat, lon] = [o.number('latitude'), o.number('longitude')];
  if (lat === undefined || lon === undefined) throw wrong('it needs latitude and longitude');
  return [step('set_location', { lat, lon })];
}

const refuse = (why: string, instead?: string) => () => {
  throw new NoForm(why, instead);
};
/** A command whose end a flow has with no step: the difference is said, and nothing written. */
const without =
  (why: string) =>
  (o: Options): Steps => {
    o.at('path');
    o.at('timeout');
    o.cx.say(why);
    return [];
  };
const random = refuse(
  'a flow draws no text at random',
  'param NAME among its first lines and type "${NAME}": a run gives it (--param NAME=…), or a prepare step',
);
const noToggle = (name: string) =>
  refuse('a flow sets a state, and turns none round', `setting ${name} on, or off`);
const noModel = refuse(
  'a flow asks no model',
  'assert with the words to be seen; audit for accessibility; or check_screen by an agent',
);
const RECORDED = 'a flow films nothing: appdyno test --video always keeps a video of each file';

/** Each command with what a bare word of it stands for, and its steps. */
const COMMANDS: Record<string, { short?: string; steps: (o: Options) => Steps }> = {
  tapOn: { short: 'text', steps: (o) => press('tap', o) },
  doubleTapOn: { short: 'text', steps: (o) => press('double_tap', o) },
  longPressOn: { short: 'text', steps: (o) => press('long_press', o) },
  assertVisible: { short: 'text', steps: (o) => shown(targetOf(o)) },
  assertNotVisible: { short: 'text', steps: notShown },
  extendedWaitUntil: { steps: waitUntil },
  inputText: { short: 'text', steps: (o) => [step('type', { text: flowString(o.needs('text')) })] },
  eraseText: { short: 'charactersToErase', steps: erase },
  pressKey: { short: 'key', steps: key },
  back: { steps: () => [step('press_key', { key: 'back' })] },
  hideKeyboard: { steps: () => [step('hide_keyboard')] },
  scroll: { steps: () => [step('swipe', { direction: 'up' })] },
  swipe: { steps: swipe },
  scrollUntilVisible: { steps: scrollUntil },
  launchApp: { short: 'appId', steps: launch },
  stopApp: { short: 'appId', steps: (o) => [step('stop', { app: appOf(o) })] },
  killApp: { short: 'appId', steps: (o) => [step('stop', { app: appOf(o), background: true })] },
  clearState: { short: 'appId', steps: (o) => [step('clear', { app: appOf(o) })] },
  clearKeychain: { steps: () => [step('setting', { name: 'keychain', value: 'reset' })] },
  openLink: {
    short: 'link',
    steps: (o) => {
      o.leftOut(['browser', 'autoVerify'], 'the device opens the link by its own choice of app');
      return [step('open_link', { url: flowString(o.needs('link')) })];
    },
  },
  takeScreenshot: {
    short: 'path',
    steps: (o) => {
      wholeScreen(o);
      return [step('screenshot', { name: pictureOf(o) })];
    },
  },
  assertScreenshot: {
    short: 'path',
    steps: (o) => {
      wholeScreen(o);
      o.cx.say('the baseline is the flow’s own: run it once with --update-baselines');
      // 100 - 99.9 is 0.09999999999999432
      const tolerance = Number((100 - (o.number('thresholdPercentage') ?? 95)).toFixed(3));
      return [step('visual', { name: pictureOf(o), tolerance })];
    },
  },
  setLocation: { steps: location },
  setOrientation: { short: 'orientation', steps: orientation },
  setAirplaneMode: { short: 'value', steps: (o) => switched(o, 'airplane') },
  setDarkMode: { short: 'value', steps: (o) => switched(o, 'dark_mode') },
  toggleAirplaneMode: { steps: noToggle('airplane') },
  toggleDarkMode: { steps: noToggle('dark_mode') },
  addMedia: { short: 'files', steps: media },
  waitForAnimationToEnd: {
    steps: without('no step: each step here waits for the screen to settle, 3 s at most'),
  },
  startRecording: { short: 'path', steps: without(RECORDED) },
  stopRecording: { steps: without(RECORDED) },
  copyTextFrom: {
    steps: refuse('a flow keeps no copied text', 'assert <selector> check=text equals="…"'),
  },
  pasteText: { steps: refuse('a flow keeps no copied text', 'type "…"') },
  setClipboard: { steps: refuse('a flow keeps no copied text', 'type "…" where it is pasted') },
  runScript: {
    short: 'file',
    steps: () => {
      throw NO_JAVASCRIPT('script');
    },
  },
  evalScript: {
    short: 'script',
    steps: () => {
      throw NO_JAVASCRIPT('JavaScript');
    },
  },
  assertTrue: {
    short: 'condition',
    steps: () => {
      throw NO_JAVASCRIPT('JavaScript');
    },
  },
  inputRandomText: { steps: random },
  inputRandomNumber: { steps: random },
  inputRandomEmail: { steps: random },
  inputRandomPersonName: { steps: random },
  inputRandomCityName: { steps: random },
  inputRandomCountryName: { steps: random },
  inputRandomColorName: { steps: random },
  travel: {
    steps: refuse(
      'a flow drives no route from points',
      'setting location route.gpx, the points in a GPX file',
    ),
  },
  setPermissions: {
    steps: refuse('a flow sets no permission', 'alert allow, or alert deny, where the app asks'),
  },
  assertDarkMode: { steps: refuse('a flow checks no setting', 'setting dark_mode on, before it') },
  assertLightMode: {
    steps: refuse('a flow checks no setting', 'setting dark_mode off, before it'),
  },
  assertNoDefectsWithAI: { steps: noModel },
  assertWithAI: { steps: noModel },
  extractTextWithAI: { steps: noModel },
};

/** One command's name and value: `- back`, `- action: back` and `- tapOn: Send` alike. */
export function commandOf(y: Y): { name: string; value: Y | undefined } {
  if (y.kind === 'word') return { name: y.text, value: undefined };
  if (y.kind !== 'map') throw wrong('a command is a name with its options');
  const [first, ...more] = [...y.entries];
  if (!first || more.length > 0) throw wrong('an item of the list is one command');
  const [name, value] = first;
  return name === 'action' && value.kind === 'word'
    ? { name: value.text, value: undefined }
    : { name, value };
}

/** The steps one command is, or a refusal that says why it has none. The commands that hold others are not among them. */
export function stepsOf(name: string, value: Y | undefined, cx: Cx): FlowStep[] {
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  if (!command) throw new NoForm(`no command ${name} of Maestro's is known to this import`);
  const o = new Options(value, cx, command.short);
  const steps = command.steps(o);
  o.done();
  return steps;
}

/** `assertTrue` of what `copyTextFrom` took: the text, or the name of the text, it is to be or not to be. */
const COPIED_IS = new RegExp(
  String.raw`^\s*\$\{\s*${COPIED.replace('.', '\\.')}\s*(===?|!==?)\s*((['"])[^'"\\]*\3|[A-Za-z_$][\w$.]*)\s*\}\s*$`,
);

/**
 * `copyTextFrom` with the checks right after it that say what the text is: one check of the element's whole text each,
 * and how many commands they are; none where nothing after it says so.
 */
export function copiedChecks(value: Y | undefined, after: Y[], cx: Cx) {
  const wanted: { equals: string; yes: boolean }[] = [];
  for (const y of after) {
    const { name, value: said } = commandOf(y);
    if (name !== 'assertTrue') break;
    const check = new Options(said, cx, 'condition');
    const condition = check.at('condition');
    const is = condition?.kind === 'word' ? COPIED_IS.exec(condition.text) : undefined;
    if (!is || /^(null|undefined|true|false)$/.test(is[2] ?? '')) break;
    check.done();
    const equals = flowString(wordsOf(`\${${is[2] ?? ''}}`, cx));
    wanted.push({ equals, yes: is[1]?.startsWith('=') === true });
  }
  if (wanted.length === 0) return undefined;
  const o = new Options(value, cx, 'text');
  const target = targetOf(o);
  o.done();
  const steps = [
    ...checks(target),
    ...wanted.map(({ equals, yes }) =>
      step('assert', { check: 'text', equals, ...(!yes && { expect: false }) }, target.selector),
    ),
  ];
  return { steps, commands: 1 + wanted.length };
}
