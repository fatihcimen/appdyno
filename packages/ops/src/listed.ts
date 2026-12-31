import { asCommands, callsTools } from '@appdyno/core';
import { inputSchemaOf, type Op } from './tool.js';

/** What an input says in the list on every tool that has it, where the tool's own words below do not say otherwise. */
const SHARED: Record<string, string> = {
  device: 'serial',
  app: 'id, else selected',
  read: 'screen after',
  overwrite: 'replace the file',
  ref: 'of a read: @k3f9',
  x: 'tap units',
  y: 'tap units',
};

/**
 * What the list says of an input, where that is less than its op's own words: a client reads the list whole in every
 * session, and pays for each word of it. Each says what the input's name does not, as a client may show one tool's
 * arguments alone. The op's words stay the full ones, for the command line's help and for what a refused argument is
 * told; an input that is not here is listed by them.
 */
export const LISTED: Record<string, Record<string, string>> = {
  list_devices: {
    selected: 'only the one in use, with its OS',
    cloud: 'BrowserStack, TestMu: pixel 16',
  },
  use_device: {
    app: 'id, for later calls',
    device: 'serial; pool:ios, pool:android: a free one',
    as: 'a name, letter first',
    share: 'even if held',
  },
  manage_simulator: {
    action: 'systems: OS images, here and to download',
    name: 'create: a model or system; shutdown, none: all started here',
    device: 'old word for name',
  },
  set_device: {
    name: 'restore: all back',
    value:
      'on, off, landscape_left; location: 41.01,28.98; text_size: Android 1.3, iOS extra-large; locale: tr-TR; network: slow, full; battery: 0-100; biometric: match, nomatch; call: a number; keychain: reset; preset: dark_mode=on locale=tr-TR',
    title: 'sms: sender; preset: its name',
    app: 'for locale',
  },
  read_screen: {
    selector: 'only these, with bounds; text: part of a label',
    raw: 'every node, as data',
    views: 'with selector: its constraints',
  },
  take_screenshot: {
    points: '1 pixel a tap unit',
    width: 'in pixels',
    watchMs: 'what moves, in words',
    strip: 'watchMs: frames too',
    file: 'save full size: .png, .jpg',
    inline: 'false: file only',
    ref: 'crop to it',
    marks: 'draw refs',
  },
  check_element: {
    selector: 'text: part of a label',
    check: 'what must hold',
    equals: 'check text: all of it',
    expect: 'false: must not hold',
    timeoutMs: '0 looks once',
  },
  check_screen: {
    check: 'a _baseline saves what the others compare with',
    name: 'of the image',
    dir: 'of images or details',
    tolerance: 'visual: % of pixels',
    masks: 'not compared',
    types: 'only these findings',
    maxIssues: 'accessibility: to list',
    standard: 'for accessibility',
    settings: 'audit under each',
    baseline: 'file of known findings',
    design: 'Figma link or JSON file',
    node: "the frame's id",
  },
  tap_screen: {
    selector: 'text: part of a label',
    count: '2: double tap',
    holdMs: 'a long press',
  },
  swipe_screen: {
    direction: 'up shows what is below',
    selector: 'text: part of a label',
    until: 'as { text: Settings }',
    maxSwipes: 'for until',
    distance: 'in tap units',
    exact: 'no fling',
    to: 'ref, selector or x,y',
    durationMs: 'default 300, sideways 200',
    holdMs: 'to: first, to lift a row',
    scale: 'over 1 zooms in',
    pointers: 'a path a finger, t in ms',
  },
  type_text: {
    text: 'characters, no keys',
    selector: 'text: part of a label',
    replace: 'clear it first',
    submit: 'press enter after',
  },
  press_key: {
    key: 'held keys first: command+a',
    count: 'times',
  },
  run_steps: {
    steps:
      'each { tool, ...its arguments }, as { tool: tap_screen, selector: { text: OK } }, or { tool: wait, ms }',
  },
  answer_alert: {
    answer: "allow (once, the least), deny or a button's label",
  },
  ask_person: {
    reason: 'what to do',
    timeoutS: 'to wait',
  },
  show_mirror: {
    action: 'stats: frame rates',
    quality: 'of the picture',
    wifi: 'a paired iPhone',
  },
  launch_app: {
    restart: 'end it first',
    args: 'Android: key=value',
    env: 'iOS',
    language: 'tr; en-XA: long words, ar-XB: right to left',
    probe: 'for read_screen views',
  },
  manage_app: {
    action: 'run_job: Android; suspend, resume, signal, await_exit: iPhone',
    path: 'install: .apk .aab .ipa .zip, none: builds found; build_and_run: the project',
    files: 'split APKs',
    fresh: 'install: uninstall first',
    service: 'location, photos… or job id',
    scheme: 'or Gradle module',
    configuration: 'as Debug',
    args: 'of build_and_run; signal: SIGTERM',
    env: 'of build_and_run',
    all: 'system apps too',
    background: 'stop: as the system, state kept',
  },
  transfer_files: {
    action: 'pull: into folder path; push: from it; media: photos, videos',
    path: "on this Mac; list, prefs, sql: in the app's data",
    key: 'prefs: which',
    value: 'prefs: to set, null removes; sql: a SELECT; list: levels',
  },
  open_link: {
    settings: 'a page, as privacy',
    links: 'app id: list its links',
    verify: 'links: check them again',
    restart: 'end the app first',
  },
  send_push: {
    title: 'of the alert',
    body: 'its text',
    image: 'rich: a URL',
    data: "{ orderId: '42' }",
    payload: 'the whole JSON instead',
  },
  read_logs: {
    source: 'app: its log',
    since: 'ISO time or 5m',
    level: 'and worse',
    contains: 'only with these words',
    limit: 'newest, default 200',
    symbols: '.dSYM or folder of .so',
  },
  capture_network: {
    action:
      'read: a list, or one by id; check: wait for one, or none; release: a held one; send: one by id again, or new by edit, for real',
    via: "start: left out, the best for the app; probe: restarts a debuggable app; proxy: connects the device, a real phone too, to appdyno's proxy, or to proxy's; set_device certificate appdyno then opens its HTTPS; dart: Flutter; trace: iPhone, read at stop; packets, bytes: only counts",
    proxy: 'yours, host:port',
    bodies: 'keep them, for has, path, shape, diff, from',
    har: 'a file to read',
    id: 'from read',
    ids: 'read, save: only these',
    path: 'of id: a value, data.items[0].id',
    shape: 'of id: keys and types',
    diff: 'of id: against this one',
    after: 'past this id',
    contains: 'part of the URL',
    method: 'as POST',
    status: '404, 4xx, problem: all that went wrong, failed: no answer came',
    limit: 'default 50',
    save: 'to this .har',
    rules:
      "each 'host/path* method=POST status=500 body={…}', or delayMs=, fail=offline, to=host, hold, set=path=value. [] clears",
    add: 'keep other rules',
    rule: 'id to replace, [] removes',
    has: "path=value or text in a body; first 'response: ' or 'header: Name=': only there",
    edit: 'url= method= body= status= Name: value a.b=value',
    timeoutMs: 'check: to wait',
    absent: 'check: none may come',
    count: 'check: exactly',
    from: 'mock: request id, .har or .rules',
    unmatched: 'fail: nothing else goes out',
    strict: 'fail on a 5xx or no answer',
    throttle: 'slow, 3g, offline, flaky, bytes/s; full: none',
  },
  inspect_app: {
    action: 'web_elements: the DOM; web_measure: boxes, style; rn_logs: JS console',
    page: 'id, title or URL',
    selector: 'CSS, as #buy',
    js: 'web_eval: code',
    metro: 'rn_: its address',
    target: 'from rn_targets',
    ms: 'rn_logs: to listen',
    name: 'from ax_list',
  },
  record_session: {
    kind: 'report: steps, video, logs; timeline: video, touches, frames, requests, log on one clock; flight: the last seconds, kept on a crash or stall; measure: crashes, busy time; bug: by write',
    action: 'write: save it now',
    file: 'video: .mp4, .mov',
    maxSeconds: 'video: then stops',
    dir: 'for other kinds',
  },
  measure_performance: {
    metric: 'frames: why slow, hangs; heap: leaks; snapshot: CPU, memory now',
    cpuWindowMs: 'snapshot: CPU read',
    also: 'snapshot; startInfo: why it last started; surface: a game',
    batteryWindowMs: 'also battery: to read',
    scenario: 'to keep it under',
    remeasure: 'more if undecided, to 3',
    mode: 'cold ends the app',
    repeats: 'launch: starts; scroll: rounds',
    compile: 'Android: before launch',
    trace: 'launch: where time went',
    baselineProfile: 'Android: starts with and without',
    probe: 'iOS simulator: frame probe, by itself for scroll, frames; restarts the app',
    baseline: "launch: 3 runs, as compare_performance's baseline",
    direction: 'frames, cpu: scroll meanwhile',
    swipes: 'scroll: in a round',
    selector: 'the list',
    seconds: 'to record',
    what: 'xct_: Apple tests',
    dsym: '.dSYM or folder',
    profile: 'Android heap: top allocations',
  },
  compare_performance: {
    app: 'none: last measured',
    action:
      "baseline: add the last runs, 3 needed; budget: set kind's max, min; why: a regression's cause; reference: the good build, for why",
    scenario: 'it was kept under',
    deviceClass: 'runs of one kind',
    last: 'newest runs',
    replace: 'baseline: anew',
    kind: 'launch.ttid_ms, iOS launch.until_ms, frames.p95_ms; a wrong one lists them',
    max: "in kind's unit",
    min: "in kind's unit",
    format: 'junit: for CI',
    dsym: 'why, iOS: a .dSYM',
  },
  run_flow: {
    action: 'save: one stopped with no file; export, import: Maestro YAML',
    file: 'import: a .yaml or folder',
    to: 'test: report folder; export: .yaml; import: folder, none only shows',
    from: 'first step, from 1',
    params: 'NAME=value, ${NAME} in the file',
    envFile: 'NAME=value lines',
    iterations: 'times, for compare_performance',
    remeasure: 'more if undecided, to 3',
    retries: 'test: of a failed flow',
    tags: 'flows with any',
    devices: 'run, test: several at once, serials',
  },
  debug_app: {
    at: 'Cart.swift:31, a function, or throw; clear: none is all',
    expression: 'evaluate: as items.count',
    frame: 'its # in the stack',
    seconds: 'wait: at most',
  },
};

/**
 * A person's jobs of a tool: the actions, and the arguments that only they take. They are commands, and no part of the
 * list, which every session pays for. A call that names one is answered as before.
 */
export const UNLISTED: Record<string, { actions: string[]; arguments: string[] }> = {
  compare_performance: {
    actions: ['dashboard', 'functions', 'prune', 'query'],
    arguments: ['limitGb', 'dryRun', 'from', 'to', 'trace', 'sql', 'table', 'limit'],
  },
};

/** Each tool's arguments by name, as a hint names them. */
const ARGUMENTS = new Map(
  Object.entries(LISTED).map(([tool, own]) => [
    tool,
    [...Object.keys(SHARED), ...Object.keys(own), ...(UNLISTED[tool]?.arguments ?? [])],
  ]),
);

/** What to do next, worded by the tools' names, as whoever reads it takes it: at a terminal by their commands. */
export const hintSaid = (hint: string) => (callsTools() ? hint : asCommands(hint, ARGUMENTS));

/** An op's arguments as the list has them: `inputSchemaOf`, with the list's words and none of a person's jobs. */
export function listedSchemaOf(op: Op) {
  const schema = inputSchemaOf(op);
  const jobs = UNLISTED[op.name];
  const properties = Object.entries(
    (schema.properties ?? {}) as Record<string, { description?: string; enum?: string[] }>,
  ).filter(([name]) => !jobs?.arguments.includes(name));
  return {
    ...schema,
    properties: Object.fromEntries(
      properties.map(([name, p]) => {
        const said = LISTED[op.name]?.[name] ?? SHARED[name];
        const actions =
          jobs && name === 'action' && p.enum?.filter((action) => !jobs.actions.includes(action));
        return [
          name,
          { ...p, ...(said && { description: said }), ...(actions && { enum: actions }) },
        ];
      }),
    ),
  };
}
