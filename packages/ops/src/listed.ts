import { inputSchemaOf, type Op } from './tool.js';

/** What an input says in the list on every tool that has it, where the tool's own words below do not say otherwise. */
const SHARED: Record<string, string> = { device: 'serial', app: '', read: '', overwrite: '' };

/**
 * What the list says of an input, where that is less than its op's own words: a client reads the list whole in every
 * session, and pays for each word of it. '' is no word: the tool's description names the input, or its name says it. The
 * op's words stay the full ones, for the command line's help and for what a refused argument is told; an input that is
 * not here is listed by them. Add one here once the list has grown past its budget, not before.
 */
export const LISTED: Record<string, Record<string, string>> = {
  list_devices: {
    selected: 'only the one in use, with its OS',
    cloud: 'BrowserStack, TestMu: pixel 16',
  },
  use_device: {
    device: 'serial; pool:ios, pool:android: a free one',
    as: '',
    share: '',
  },
  manage_simulator: {
    action: 'systems: OS images, here and to download',
    name: 'create: a model or system; shutdown, none: all started here',
    device: 'old word for name',
  },
  set_device: {
    name: 'restore: all back',
    value:
      'on, off, landscape_left; location: 41.01,28.98; text_size: Android 1.3, iOS extra-large; locale: tr-TR; network: slow, full; battery: 0-100; biometric: match, nomatch; call: a number; keychain: reset; preset: dark_mode=on locale=tr-TR. A wrong one is told what goes',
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
    width: '',
    watchMs: '',
    strip: 'watchMs: frames too',
    file: 'save full size: .png, .jpg',
    inline: 'false: file only',
    ref: 'crop to it',
    marks: 'draw refs',
  },
  check_element: {
    ref: 'as @k3f9',
    selector: 'text: part of a label',
    check: '',
    equals: 'check text: all of it',
    expect: 'false: must not hold',
    timeoutMs: '',
  },
  check_screen: {
    check: 'a _baseline saves what the others compare with',
    name: 'of the image',
    dir: 'of images or details',
    tolerance: 'visual: % of pixels',
    masks: 'not compared',
    types: 'only these findings',
    maxIssues: '',
    standard: '',
    settings: 'audit under each',
    baseline: 'file of known findings',
    design: 'Figma link or JSON file',
    node: "the frame's id",
  },
  tap_screen: {
    ref: '',
    x: '',
    y: '',
    selector: 'text: part of a label',
    count: '',
    holdMs: '',
  },
  swipe_screen: {
    direction: 'up shows what is below',
    ref: '',
    x: '',
    y: '',
    selector: 'text: part of a label',
    until: '',
    maxSwipes: '',
    distance: 'in tap units',
    exact: 'no fling',
    to: '',
    durationMs: '',
    holdMs: 'to: first, to lift a row',
    scale: 'over 1 zooms in',
    pointers: 'a path a finger, t in ms',
  },
  type_text: {
    text: '',
    ref: '',
    x: '',
    y: '',
    selector: 'text: part of a label',
    replace: '',
    submit: '',
  },
  press_key: {
    key: '',
    count: '',
  },
  run_steps: {
    steps:
      'each { tool, ...its arguments }, as { tool: tap_screen, selector: { text: OK } }, or { tool: wait, ms }',
  },
  answer_alert: {
    answer: "allow (once, the least), deny or a button's label",
  },
  ask_person: {
    reason: '',
    timeoutS: '',
  },
  show_mirror: {
    action: 'stats: frame rates',
    quality: '',
    wifi: 'a paired iPhone',
  },
  launch_app: {
    restart: '',
    args: 'Android: key=value',
    env: 'iOS',
    language: 'tr; en-XA: long words, ar-XB: right to left',
    probe: 'for read_screen views',
  },
  manage_app: {
    action: 'run_job: Android; suspend, resume, signal, await_exit: iPhone',
    path: 'install: .apk .aab .ipa .zip, none: builds found; build_and_run: the project',
    files: 'split APKs',
    fresh: '',
    service: 'location, photos… or job id',
    scheme: 'or Gradle module',
    configuration: '',
    args: 'of build_and_run; signal: SIGTERM',
    env: '',
    all: 'system apps too',
    background: 'stop: as the system does, state kept',
  },
  transfer_files: {
    action: 'pull: into folder path; push: from it; media: photos, videos',
    path: "on this Mac; list, prefs, sql: in the app's data",
    key: 'prefs: which',
    value: 'prefs: to set, null removes; sql: a SELECT; list: levels',
  },
  open_link: {
    settings: 'a page, as privacy',
    links: 'app id: only list its links',
    verify: 'links: check App Links again',
    restart: 'end the app first',
  },
  send_push: {
    title: '',
    body: '',
    image: 'rich: a URL',
    data: "{ orderId: '42' }",
    payload: 'the whole JSON instead',
  },
  read_logs: {
    source: '',
    since: 'ISO time or 5m',
    level: 'and worse',
    contains: 'only with these words',
    limit: '',
    symbols: '.dSYM or folder of .so',
  },
  capture_network: {
    action:
      'read: a list, or one by id; check: wait for one, or none; release: a held one; send: one by id again, or new by edit, for real',
    via: "start: probe: restarts a debuggable app; proxy: appdyno's own or proxy host:port; dart: Flutter; trace: iPhone, read at stop; packets, bytes: only counts",
    proxy: '',
    bodies: 'keep them, for has, path, shape, diff, from',
    har: 'a file to read instead',
    id: 'from read',
    ids: '',
    path: 'of id: a value, data.items[0].id',
    shape: 'of id: keys and types',
    diff: 'of id: against this one',
    after: 'past this id',
    contains: 'part of the URL',
    method: '',
    status: '404, 4xx, failed',
    limit: '',
    save: 'to this .har',
    rules:
      "each 'host/path* method=POST status=500 body={…}', or delayMs=, fail=offline, to=host, hold, set=path=value; a wrong one is told all. [] clears",
    add: 'keep other rules',
    rule: 'id of one to replace, [] removes',
    has: "path=value or text in a body; first 'response: ' or 'header: Name=': only there",
    edit: 'url= method= body= status= Name: value a.b=value',
    timeoutMs: '',
    absent: 'check: none may come',
    count: 'check: exactly',
    from: 'mock: request id, .har or .rules',
    unmatched: 'fail: nothing else goes out',
    strict: 'fail on a failed request',
    throttle: 'slow, 3g, offline, flaky, bytes/s; full: none',
  },
  inspect_app: {
    action: 'web_elements: the DOM; web_measure: boxes, style; rn_logs: JS console',
    page: 'id, title or URL',
    selector: 'CSS, as #buy',
    js: '',
    metro: '',
    target: 'from rn_targets',
    ms: '',
    name: 'from ax_list',
  },
  record_session: {
    kind: 'report: steps, video, logs; timeline: video, touches, frames, requests, log on one clock; flight: the last seconds, kept on a crash or stall, or now by write; measure: crashes, busy time; bug: by write',
    action: '',
    file: 'video: .mp4, .mov',
    maxSeconds: '',
    dir: 'for other kinds',
  },
  measure_performance: {
    metric: 'frames: why slow, hangs; heap: leaks; snapshot: CPU, memory now',
    cpuWindowMs: '',
    also: 'snapshot; startInfo: why it last started; surface: a game',
    batteryWindowMs: '',
    scenario: '',
    remeasure: 'more runs if undecided, to 3',
    mode: '',
    repeats: '',
    compile: '',
    trace: 'launch: where time went',
    baselineProfile: 'Android: starts with and without',
    probe: 'iOS simulator: frame probe, by itself for scroll, frames; restarts the app',
    baseline: "launch: 3 runs, as compare_performance's baseline",
    direction: 'frames, cpu: scroll meanwhile',
    swipes: '',
    x: '',
    y: '',
    selector: 'the list',
    seconds: '',
    what: 'xct_: Apple tests',
    dsym: '',
    profile: 'Android heap: top allocations',
  },
  compare_performance: {
    action:
      "baseline: add the last runs, 3 needed; budget: set kind's max, min; why: a regression's cause; reference: the good build, for why; functions: diff cpu runs; query: a trace",
    limitGb: 'prune: to keep',
    dryRun: '',
    from: 'functions: earlier run',
    to: 'functions: later run',
    scenario: '',
    deviceClass: '',
    last: 'newest runs',
    replace: 'baseline: anew',
    kind: 'launch.ttid_ms, iOS launch.until_ms, frames.p95_ms; a wrong one lists them',
    max: '',
    min: '',
    format: '',
    dsym: '',
    trace: '',
    sql: 'of a .pftrace',
    table: 'of a .trace',
    limit: '',
  },
  run_flow: {
    action: 'save: one stopped with no file; export, import: Maestro YAML',
    file: 'import: a .yaml or folder',
    to: 'test: report folder; export: .yaml; import: folder, none only shows',
    from: 'first step, from 1',
    params: 'NAME=value, ${NAME} in the file',
    envFile: '',
    iterations: 'times, for compare_performance',
    remeasure: 'more if undecided, to 3',
    retries: '',
    tags: 'flows with any',
  },
};

/** An op's arguments as the list has them: `inputSchemaOf`, with the list's words. */
export function listedSchemaOf(op: Op) {
  const schema = inputSchemaOf(op);
  const properties = Object.entries((schema.properties ?? {}) as Record<string, object>);
  return {
    ...schema,
    properties: Object.fromEntries(
      properties.map(([name, p]) => {
        const { description, ...rest } = p as { description?: string };
        const said = LISTED[op.name]?.[name] ?? SHARED[name] ?? description;
        return [name, said ? { ...rest, description: said } : rest];
      }),
    ),
  };
}
