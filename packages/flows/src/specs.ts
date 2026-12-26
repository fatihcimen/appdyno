/** What a step's line may hold beside its action. */
export type Spec = {
  /** Words in order; `?` at the end of a name: may be left out. */
  words?: string[];
  /** Selectors, and x, y where `point` too: a target. `needed`: a step that has no meaning without one. */
  target?: 'optional' | 'needed' | 'point' | 'point-needed';
  text?: string[];
  number?: string[];
  bool?: string[];
  /** Keys that may repeat, each a string, kept in order. */
  list?: string[];
};

/**
 * What the app is made before each go at a flow, its setup's first step included: `keep` leaves it as it is, `stop`
 * ends it so that a launch starts it cold, `clear` empties its data too. A `fresh` line says it for a file, over what
 * the project's `.appdyno/test.json` says for all of them.
 */
export const FRESH = ['keep', 'stop', 'clear'] as const;
export type Fresh = (typeof FRESH)[number];

/**
 * A step's name, `as=checkout.submit`: lowercase words joined by dots, the first starting with a letter, so that it
 * never reads as a step's number. A measure keeps the step's numbers by it, wherever the step moves.
 */
export const STEP_ID = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/;

/** Each step of a flow's file, and the words and arguments its line takes. */
export const SPECS = {
  /** `probe`: with the view probe in the app, as `launch_app` puts it in. */
  launch: { words: ['app?'], text: ['language'], list: ['arg', 'env'], bool: ['probe'] },
  /** `background`: ended as the system ends an app in the background, its saved state kept. */
  stop: { words: ['app?'], bool: ['background'] },
  /** The app's data emptied and the app ended, where it stands: before the setup it is a `fresh clear` line. */
  clear: { words: ['app?'] },
  tap: { target: 'point-needed' },
  long_press: { target: 'point-needed', number: ['durationMs'] },
  double_tap: { target: 'point-needed' },
  type: {
    words: ['text'],
    target: 'point',
    bool: ['replace', 'submit'],
  },
  press_key: { words: ['key'], number: ['count'] },
  swipe: {
    words: ['direction'],
    target: 'point',
    number: ['distance', 'durationMs'],
    bool: ['exact'],
  },
  scroll_to: { target: 'needed', text: ['direction'], number: ['maxSwipes'] },
  wait_for: { target: 'needed', bool: ['gone'], number: ['timeoutMs'] },
  /** Time let pass with no condition, `wait 5000`, as a video plays before the next step reads it. */
  wait: { words: ['ms'] },
  /** `check=count`: how many elements the selector names, `equals=` a number or within `min=` and `max=`. */
  assert: {
    target: 'needed',
    text: ['check', 'equals'],
    bool: ['expect'],
    number: ['timeoutMs', 'min', 'max'],
  },
  /** With a text, puts it on the device's clipboard; with `equals=` or `contains=`, checks what the clipboard holds. */
  clipboard: { words: ['text?'], text: ['equals', 'contains'], number: ['timeoutMs'] },
  /** The app posted a notification whose title or text has `contains=`, as the device reads it: one shown, not dismissed. */
  notification: { text: ['contains'], number: ['timeoutMs'] },
  /**
   * The screen's accessibility audit, failed by more findings than `max=` that pass `gate=`: 0 unless given. `gate=`:
   * `all` (unless given) counts every finding, `certain` the failed WCAG findings that are certain, `likely` those that
   * are likely too. `types=` names the kinds, by commas; `standard=` what they are counted against; `settings=` checks
   * again under each, by commas, as `check_screen` does, and `rtl` and `long` start the flow again in a pseudo-language.
   * `each`: from here to the end of the file, every new screen is audited once, as if this line stood there. Against a
   * baseline, `baseline=` from the project's root or the project's own where it has one, only the new findings count.
   */
  audit: {
    text: ['types', 'standard', 'gate', 'settings', 'baseline'],
    number: ['max'],
    bool: ['each'],
  },
  open_link: { words: ['url?'], text: ['settings'] },
  set_location: { words: ['lat', 'lon'] },
  alert: { words: ['answer'] },
  hide_keyboard: {},
  /** A picture of the screen, kept as `name`.png where the run keeps what it saves. */
  screenshot: { words: ['name'] },
  /** The screen against the baseline of that name, in the `baselines` folder beside the flow's file. */
  visual: { words: ['name'], number: ['tolerance'], list: ['mask'] },
  /** A device setting, as `set_device` takes it; `setting restore` puts back what was changed. */
  setting: { words: ['name', 'value?'], text: ['app', 'title'] },
  /**
   * A rule for the app's requests, as `capture_network` `mock` takes one: `host/path` with `*`, then what it does. With no
   * request, `from` makes rules of a HAR file's answers and `unmatched=fail` fails what no rule takes; `hold` holds a
   * request, `hold=answer` its answer, until it is let go or `holdMs` pass. All of it holds until the file ends.
   */
  mock: {
    words: ['request?'],
    text: [
      'method',
      'query',
      'regex',
      'op',
      'type',
      'body',
      'fail',
      'to',
      'from',
      'unmatched',
      'hold',
    ],
    number: ['status', 'delayMs', 'times', 'turn', 'holdMs'],
    list: ['header', 'has', 'when', 'set'],
    bool: ['off', 'hold'],
  },
  /** A press at the target, carried in a straight line to `to=`: a point `x,y`, or an element by selector words. */
  drag: { target: 'point-needed', text: ['to'], number: ['holdMs', 'durationMs'] },
  /** A push to the app, as `send_push` sends one of that type: each `data=` is a `key=value` of its data. */
  push: {
    words: ['type'],
    text: ['app', 'title', 'body', 'image', 'payload'],
    list: ['data'],
  },
  /** A click in a web view, on what the CSS selector finds in the page showing, or in the one `page=` names. */
  web_click: { words: ['css'], text: ['page'] },
  /**
   * `network strict`: from here a step fails when a request of the app's got a 5xx or failed on its way, and no rule
   * made it; `network strict off` ends that. `network throttle lossy`: the app's network as slow as `capture_network`
   * `throttle` makes it, by its name or by its parts, `network throttle delayMs=300 loss=5`. Each holds until the file
   * ends.
   */
  network: { words: ['name', 'value?'], text: ['delayMs', 'down', 'up', 'loss'] },
  /**
   * The app made a request, as `capture_network` `check` waits for one: by a part of its address, its method, its status and
   * what its body holds. It looks only at requests since the run began. `none`: it made none in the whole wait, and
   * `count=`: exactly that many.
   */
  request: {
    words: ['part?'],
    text: ['method', 'status', 'has'],
    number: ['timeoutMs', 'count'],
    bool: ['none'],
  },
  /**
   * A preparation the project names in `.appdyno/test.json`, whose command runs on this Mac: each `gives=` is a name
   * it prints a value for, as a `NAME=value` line, which the steps after it take.
   */
  prepare: { words: ['name'], list: ['gives'] },
  /** An action the format has no step for: replay stops here rather than go on without it. */
  unrecorded: { words: ['what'] },
  /** Another flow's steps go here: `composeFlow` replaces it before anything runs. */
  run: { words: ['file'] },
} as const satisfies Record<string, Spec>;
