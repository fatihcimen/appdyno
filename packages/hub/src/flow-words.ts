import { basename } from 'node:path';
import type { Action, Flag, Flow, FlowSelector, FlowStep } from '@appdyno/flows';

/**
 * A step as the Flow pane says it: a row of the Mac app's words, then what goes in its places, as the screen or the file
 * named it. No action's name and no selector's key reaches a person: the window puts the values in its own language's row.
 */
export type Says = [string, ...string[]];

/** A step's row in the Flow pane: what it does, why a person should look at it, its time and its name. */
export type FlowRow = {
  says: Says;
  note?: string;
  /** How a replay finds what it acts on, by what the file names it by: never a selector's keys. */
  by?: Says;
  /** When it was recorded, in ms from the start of the recording. */
  at?: number;
  as?: string;
  /** How it went in a replay, and how long it took. */
  ran?: 'running' | 'passed' | 'failed' | 'skipped';
  ms?: number;
};

/** What names a step's target to a person: its words, else what the screen showed for its id, else the id. */
const targetOf = (sel: FlowSelector | undefined, names: ReadonlyMap<string, string>) =>
  sel?.text ?? (sel?.id ? (names.get(sel.id) ?? sel.id) : undefined);

const text = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');

/**
 * How a replay finds a step's target, by what the file names it by: its id, its words, both, or only what it is and its
 * place among its kind. None where nothing names it, as a point of the screen, which its note says.
 */
const byOf = (sel: FlowSelector | undefined): Says | undefined =>
  !sel
    ? undefined
    : sel.id && sel.text
      ? ['by its id %@ and its words', sel.id]
      : sel.id
        ? ['by its id %@', sel.id]
        : sel.text
          ? ['by its words']
          : ['by what it is and its place'];

/** Where a window's recording goes, as the pane says it before Stop and the toast after. */
export const SAVED_WHERE = {
  goal: "in the goal's folder",
  tests: 'in the folder of your tests',
  desktop: 'to the Desktop',
} as const;

/** Every way a row says how a replay finds its target. */
export const everyWayFound = () =>
  [{ id: 'a', text: 'b' }, { id: 'a' }, { text: 'b' }, { role: 'button' }].map(
    (sel) => byOf(sel)?.[0] ?? '',
  );

/** One row for a step with a target, another for one at a point of the screen. */
const at = (named: string, unnamed: string) => (_: FlowStep, t: string | undefined) =>
  (t ? [named, t] : [unnamed]) as Says;

/** A row with no value. */
const just = (words: string) => () => [words] as Says;

/** A row with the step's own argument in it, where the step has it. */
const given =
  (key: string, named: string, unnamed: string) =>
  (st: FlowStep): Says => {
    const v = text(st.args[key]);
    return v ? [named, v] : [unnamed];
  };

const SAYS: Record<Action, (st: FlowStep, target: string | undefined) => Says> = {
  launch: given('app', 'Open the app %@', 'Open the app'),
  stop: given('app', 'Close the app %@', 'Close the app'),
  clear: given('app', 'Clear the data of %@', 'Clear the app’s data'),
  tap: at('Tap “%@”', 'Tap a point of the screen'),
  long_press: at('Touch and hold “%@”', 'Touch and hold a point of the screen'),
  double_tap: at('Double-tap “%@”', 'Double-tap a point of the screen'),
  type: (st) => {
    const v = text(st.args.text);
    // a secret, or what no read named, is typed by its name at a run: its value is in no file
    const name = /^\$\{(\w+)\}$/.exec(v)?.[1];
    return name ? ['Type the value %@', name] : v ? ['Type “%@”', v] : ['Type'];
  },
  press_key: (st) => ['Press the %@ key', text(st.args.key).replaceAll('_', ' ')],
  swipe: (st) => {
    const way = text(st.args.direction);
    return [['up', 'down', 'left', 'right'].includes(way) ? `Swipe ${way}` : 'Swipe'];
  },
  scroll_to: at('Scroll to “%@”', 'Scroll'),
  wait_for: (st, t) =>
    st.args.gone === true ? ['Wait for “%@” to go', t ?? ''] : ['Wait for “%@”', t ?? ''],
  wait: (st) => ['Wait %@ s', String(Number(st.args.ms) / 1000)],
  assert: (st, t) =>
    st.args.expect === false
      ? ['Check that “%@” does not show', t ?? '']
      : ['Check that “%@” shows', t ?? ''],
  clipboard: given('text', 'Put “%@” on the clipboard', 'Check the clipboard'),
  notification: just('Check for a notification'),
  audit: just('Check accessibility'),
  open_link: given('url', 'Open the link %@', 'Open a link'),
  set_location: just('Set the location'),
  alert: given('answer', 'Answer the alert with “%@”', 'Answer the alert'),
  hide_keyboard: just('Hide the keyboard'),
  screenshot: just('Take a screenshot'),
  visual: given('name', 'Compare the screen with “%@”', 'Compare the screen'),
  setting: just('Change a device setting'),
  mock: just('Answer the app’s requests'),
  drag: at('Drag “%@”', 'Drag from a point of the screen'),
  push: just('Send a push'),
  web_click: just('Click in the web page'),
  network: just('Watch the network'),
  request: just('Check a request'),
  prepare: given('name', 'Prepare “%@”', 'Prepare'),
  // an import's names the file, the line and the command that has no step
  unrecorded: (st) => {
    const command = /\.ya?ml:\d+ (\S+): /.exec(text(st.args.what))?.[1];
    return command
      ? ['Maestro’s “%@” has no step here', command]
      : ['A step that could not be recorded'];
  },
  run: (st) => ['Run “%@”', basename(text(st.args.file))],
};

/** Why a person should look at a step, by its flag, in a person's words. */
const NOTES: Record<Flag, string> = {
  coordinates: 'Nothing named this spot: a replay touches the same point of the screen',
  ambiguous: 'Several elements matched: a replay takes the same one by its place',
  running: 'The app was open already: a replay goes on from the screen it is on',
  review: 'A number read off the screen: set what the step should expect',
};

/** Every note the pane may show of a step or of a whole recording. */
export const FLOW_NOTES = (): string[] => [...Object.values(NOTES), MOVED, UNRECORDED];

const UNRECORDED = 'A replay stops here';

/** A flow's end on another screen than its start, as `notesOf` says it to an agent. */
export const MOVED =
  'It ended on another screen than it began on: an app that reopens its last screen starts a replay there';

/** A step in the pane's words, by what the screen showed for each id it names. */
export const stepSays = (st: FlowStep, names: ReadonlyMap<string, string> = new Map()) =>
  SAYS[st.action](st, targetOf(st.selector, names));

/**
 * Every row a step may be said by, each action with and without what it names, a value, a secret and each direction:
 * what the Mac app's table must hold.
 */
export const everyStepSaid = () => {
  const ways: FlowStep['args'][] = [
    {},
    {
      app: 'a',
      text: 'hi',
      url: 'u',
      key: 'enter',
      ms: 1500,
      answer: 'OK',
      name: 'n',
      file: 'f.flow',
    },
    { text: '${PASS}', gone: true, expect: false },
    { what: 'login.yaml:5 evalScript: a flow runs no JavaScript' },
    ...['up', 'down', 'left', 'right'].map((direction) => ({ direction })),
  ];
  const said = (Object.keys(SAYS) as Action[]).flatMap((action) =>
    ways.flatMap((args) =>
      [undefined, { text: 'X' }].map(
        (selector) =>
          stepSays({ action, line: 0, args, flags: [], ...(selector && { selector }) })[0],
      ),
    ),
  );
  return [...new Set(said)];
};

/** Each of a flow's steps as the pane lists it; `at`: when each was recorded. */
export const flowRows = (
  flow: Pick<Flow, 'steps'>,
  names: ReadonlyMap<string, string>,
  at: readonly number[] = [],
): FlowRow[] =>
  flow.steps.map((st, i) => {
    const notes = [
      ...st.flags.map((f) => NOTES[f]),
      ...(st.action === 'unrecorded' ? [UNRECORDED] : []),
    ];
    const when = at[i];
    const by = byOf(st.selector);
    return {
      says: stepSays(st, names),
      ...(notes.length > 0 && { note: notes.join('. ') }),
      ...(by && { by }),
      ...(when !== undefined && { at: when }),
      ...(st.id && { as: st.id }),
    };
  });

/** Why a replay's step failed, by its error's code: the run's own words name refs, selectors and the nearest lines. */
const FAILED: Record<string, Says> = {
  NOT_FOUND: ['Not on the screen'],
  AMBIGUOUS: ['Several elements matched it'],
  CHECK_FAILED: ['The check did not hold'],
  APP_NOT_RUNNING: ['The app closed'],
  DEVICE_GONE: ['The device stopped answering'],
  OFFLINE: ['The device stopped answering'],
  APP_STOPPED: ['The app was stopped in a debugger'],
  AGENT_UNAVAILABLE: ['The device stopped answering'],
  DEVICE_LOCKED: ['The device is locked'],
  SCREEN_OFF: ['The screen is off'],
  TIMEOUT: ['The device did not answer in time'],
};

/**
 * Why a replay's step failed, in a person's words: a wait by how long it waited, else by the error's code. What no code
 * names is the first line the run gave, without what it lists for an agent after it.
 */
export function failedSays(st: FlowStep | undefined, code: string | undefined, said: string): Says {
  const ms = /after (\d+) ms/.exec(said)?.[1];
  if (st?.action === 'wait_for' && code === 'TIMEOUT' && ms)
    return [
      st.args.gone === true ? 'Still there after %@ s' : 'Did not show in %@ s',
      String(Number(ms) / 1000),
    ];
  if (st?.action === 'assert' && code === 'CHECK_FAILED')
    return [st.args.expect === false ? 'It showed' : 'It did not show'];
  return (code ? FAILED[code] : undefined) ?? [said.split(/; nearest: |\n/)[0] ?? said];
}

/** The same said with what the step looked for, where no step stands beside it to name that. */
const WITH: Record<string, string> = {
  'Not on the screen': '“%@” is not on the screen',
  'Several elements matched it': 'Several elements matched “%@”',
  'Did not show in %@ s': '“%@” did not show in %@ s',
  'Still there after %@ s': '“%@” was still there after %@ s',
  'It showed': '“%@” showed',
  'It did not show': '“%@” did not show',
};

/** Why a step failed, away from its flow's steps, as a run's page lists its failures. */
export function failedWith(st: FlowStep | undefined, code: string | undefined, said: string): Says {
  const [why, ...values] = failedSays(st, code, said);
  const target = targetOf(st?.selector, new Map());
  const named = target === undefined ? undefined : WITH[why];
  return named === undefined || target === undefined
    ? [why, ...values]
    : [named, target, ...values];
}

/** Every row a failure may be said by. */
export const everyFailureSaid = () => [
  ...new Set([
    ...Object.values(FAILED).map((s) => s[0]),
    ...Object.values(WITH),
    'Not run',
    'Still there after %@ s',
    'Did not show in %@ s',
    'It showed',
    'It did not show',
  ]),
];

/** The notes a save gave beyond its steps', in a person's words: an end on another screen. */
export const endNote = (notes: readonly string[]) =>
  notes.some((n) => n.startsWith('the end:')) ? MOVED : undefined;

/**
 * What a recording's steps are called and when each was written: the names the screens read gave its ids, kept as first
 * seen, and each step's time from the recording's start.
 */
export function recordedSteps() {
  const names = new Map<string, string>();
  const stamps: number[] = [];
  let began = Date.now();
  let done: number | undefined;
  return {
    names: (): ReadonlyMap<string, string> => names,
    /** When the recording began, as its steps' times count from it. */
    began: () => began,
    /** A recording begins, of the screen read first: what was named and timed of the last one goes. */
    begin(list: readonly { id?: string; label: string }[] = []) {
      names.clear();
      stamps.length = 0;
      began = Date.now();
      rememberNames(names, list);
    },
    seen: (list: readonly { id?: string; label: string }[]) => rememberNames(names, list),
    /** The steps listed next were done at `at`, before they were written: typing goes down at what ends it. */
    doneAt(at: number) {
      done = at;
    },
    /** A flow's steps as the pane lists them; `recorded`: the recording's, with when each was written, one rewritten kept. */
    rows(flow: Pick<Flow, 'steps'>, recorded: boolean) {
      if (!recorded) return flowRows(flow, names);
      stamps.length = Math.min(stamps.length, flow.steps.length);
      while (stamps.length < flow.steps.length) stamps.push((done ?? Date.now()) - began);
      done = undefined;
      return flowRows(flow, names, stamps);
    },
  };
}

/** The names a screen gives the ids it shows, kept as first seen: what a recorded step's id was called. */
export function rememberNames(
  names: Map<string, string>,
  list: readonly { id?: string; label: string }[],
) {
  for (const e of list) {
    if (names.size >= 2_000) return;
    if (e.id && e.label.trim() && !names.has(e.id)) names.set(e.id, e.label.trim());
  }
}
