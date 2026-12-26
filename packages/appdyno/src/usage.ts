import { TOOLSET_NAMES } from '@appdyno/ops';
import type { ParseArgsConfig } from 'node:util';

/** A flag as `parseArgs` takes it, with what usage says of it: a new flag is written here, once. */
type Flag = NonNullable<ParseArgsConfig['options']>[string] & {
  /** The word for its value. */
  says?: string;
  /** The command means nothing without it: no brackets. */
  needed?: boolean;
  /** Means something only beside this flag: said inside its brackets. */
  under?: string;
  /** Between this tool's own processes, not for people. */
  unsaid?: boolean;
};

type Flags = Record<string, Flag>;

/** A command: what it takes beside its flags, its flags, and what it is for. */
type Command = { takes?: string; flags?: Flags; what?: string };

const value = (says: string) => ({ type: 'string', says }) as const;
const values = (says: string) => ({ type: 'string', says, multiple: true }) as const;
const needed = (says: string) => ({ type: 'string', says, needed: true }) as const;
const under = (flag: string, says: string) => ({ type: 'string', says, under: flag }) as const;
const on = { type: 'boolean' } as const;
const unsaidValue = { type: 'string', unsaid: true } as const;
const unsaidOn = { type: 'boolean', unsaid: true } as const;
const ofApp = { device: value('S'), app: value('A') } as const;

/** In the order help lists them. */
export const COMMANDS = {
  mcp: {
    flags: {
      device: value('S'),
      app: value('A'),
      'allow-devices': value('RE'),
      'allow-apps': value('a,b'),
      'allow-urls': value('RE'),
      'allow-data-loss': value('virtual|all'),
      'allow-power': value('virtual|all'),
      'allow-write': values('dir'),
      'allow-build': on,
      'allow-cloud': on,
      locked: on,
      toolsets: value(TOOLSET_NAMES.join(',')),
      'no-home': on,
      'no-passcode': on,
      silent: on,
      quiet: on,
      takeover: on,
      share: on,
      animations: value('on|off'),
      measurements: value('dir'),
      'trace-limit-gb': value('N'),
      'flight-seconds': value('N'),
      'full-urls': on,
      'proxy-address': value('IP'),
      'proxy-client': value('IP'),
      'pool-max': value('N'),
      'no-install-consent': on,
      'accept-install-warnings': on,
      'no-fetch': on,
      http: value('127.0.0.1:PORT'),
      'end-with-parent': unsaidOn,
      'put-back-after': unsaidValue,
    },
    what: "the MCP server over stdio; with --http, on this Mac's loopback behind a token; --toolsets lists only those groups of tools, all of them when it is left out",
  },
  install: {
    flags: {
      yes: { type: 'boolean', short: 'y' },
      'dry-run': on,
      remove: on,
      check: on,
      serial: under('check', 'S'),
      moved: unsaidOn,
    },
    what: 'add this server to the MCP clients on this Mac, or take it out; --check changes nothing: it starts what each client runs, and with --serial has that device read through it',
  },
  update: {
    flags: { check: on },
    what: 'move to the latest release, verified before anything changes; --check changes nothing',
  },
  path: {
    flags: { remove: on },
    what: 'from the app: put this appdyno on the PATH of every shell, or take it off',
  },
  devices: {
    flags: { cloud: value('words'), json: unsaidOn },
    what: 'the connected devices; --cloud, instead, the phones BrowserStack and TestMu offer whose names hold the words, each as --device takes it',
  },
  version: { what: 'which version this is' },
  goal: {
    takes: 'reproduce_bug|check_slowdown|make_regression_test',
    flags: { ...ofApp, flow: value('file'), measure: value('launch|scroll|file'), new: on },
    what: "a goal's steps for the device and app in use, each call filled in, as its MCP prompt gives them; it opens the goal on the device, or goes on with it; --new closes the one open there and begins this one",
  },
  test: {
    takes: '<dir or files>',
    flags: {
      device: values('S'),
      install: values('build'),
      param: values('NAME=value'),
      'env-file': value('F'),
      tag: values('T'),
      'exclude-tag': values('T'),
      shard: value('i/n'),
      timings: under('shard', 'file'),
      parallel: on,
      'each-device': { type: 'boolean', under: 'parallel' },
      force: { type: 'boolean', under: 'parallel' },
      artifacts: value('dir'),
      junit: value('file'),
      sarif: value('file'),
      'pr-body': value('file'),
      'no-report': on,
      'no-annotations': on,
      share: on,
      wait: value('S'),
      retries: value('N'),
      'fail-on-flaky': { type: 'boolean', under: 'retries' },
      'update-baselines': on,
      measure: on,
      iterations: under('measure', 'N'),
      measurements: under('measure', 'dir'),
      'measure-tag': under('measure', 'T'),
      remeasure: under('measure', 'N'),
      inconclusive: under('measure', 'fail|pass'),
      'min-samples': under('measure', 'N'),
      'no-setup': on,
      'no-passcode': on,
      video: value('off|on-failure|always'),
      'record-network': on,
      'replay-network': on,
      scenarios: value('a,b'),
      faults: on,
      'fault-budget': under('faults', 'N'),
      lane: unsaidValue,
    },
    what: 'replay flows, one after another, on each device, and leave one verdict, one page, JUnit and a pull request text in the artifacts folder (--no-report: the record and JUnit alone); --sarif writes a SARIF 2.1.0 log of the steps that failed and the accessibility findings of its audits, for GitHub code scanning; in a GitHub Actions job it prints an annotation for each step that failed and each finding the gate of an audit step counted, 50 at most, unless --no-annotations or APPDYNO_NO_ANNOTATIONS=1; --shard 2/4 runs the second of four parts of the files, the same parts on every machine, balanced by what each file took with --timings (a run.json, or the timings.json test merge writes); --parallel runs them in lanes, a process and a device each (--device pool:ios:3 is three), each lane taking the next file as it is free, or every file on each device with --each-device, into one verdict; with --measure it measures the files tagged perf (--measure-tag) after the lanes, one device at a time; --retries runs a failed file again and calls it flaky, which --fail-on-flaky fails the run for (exit 1); --update-baselines saves what visual steps compare with, and writes the accessibility baseline audit steps compare with where it is named or there; where the project keeps .appdyno/network-baseline.json, a DRIFT line says each place the JSON answers of a file changed shape from it, which fails nothing, and --update-baselines writes it; --measure keeps each as a scenario, by step, and exits 1 when the gate calls one slower, 3 when it could not decide one (--inconclusive fail: 1, pass: 0); --no-setup runs the steps of each file alone on the app as it stands, with no setup, teardown, fresh or cleanup; --video on-failure keeps a video of each file that failed, always of every file, made by the device and not painted over; --record-network writes the answers the server gave a file in a go that passed, cleaned, to a HAR beside it (login.flow: login.har), and --replay-network runs each file on that HAR, with no server, failing a request it does not hold; --scenarios a,b runs each file once in each scenario, the rules of appdyno-network/a.rules or of a .rules file named by its path, a case each named file@a; --faults runs each file once, then again for each endpoint it called, the first 3 (--fault-budget N), with a 500, no network, a timeout and a cut JSON body, a case each, failed where the app crashed, a screen did not settle, was blank or did not change; --device pool:ios leases a free device of the pool, waited for up to --wait seconds (300 unless given), as long as a device another process holds is waited for with --wait',
  },
  'test merge': {
    takes: '<dir>...',
    flags: {
      out: needed('dir'),
      'allow-mixed': on,
      junit: value('file'),
      sarif: value('file'),
      'pr-body': value('file'),
      inconclusive: value('fail|pass'),
    },
    what: "several runs' folders, as shards leave them, into one record, verdict, page, JUnit and pull request text, with --sarif one SARIF log, and timings.json for the next split's --timings; exit 1 when any part failed or a shard is missing, 3 when the gate could not decide a measured file (--inconclusive fail: 1, pass: 0), 2 when they cannot be one run",
  },
  'test share': {
    takes: '<dir>',
    flags: { zip: value('file'), with: value('video'), without: value('video,logs,trees') },
    what: "what a run's folder holds, to read before it is sent to anyone; --zip packs it, with the kinds --without names left out, and asks which when it holds a video",
  },
  'test comment': {
    takes: '<dir>',
    flags: { out: value('file') },
    what: "the pull request text again, from a run's record; no device",
  },
  'pool up': {
    flags: { ios: value('N'), android: value('N'), from: values('S'), force: on },
    what: "appdyno's pool of devices for lanes brought to N simulators and M emulators up: its stopped ones booted first, then copies made of the --from after each count, a simulator's id or name or an AVD's, or of what the pool's others were made of; a simulator's copy is a clone named appdyno-pool-N, which Xcode lists, an emulator's an instance of the AVD that keeps nothing; refused past this Mac's free memory or one device for each two cores, unless --force",
  },
  'pool status': {
    flags: { json: on },
    what: "each device of the pool, running or not and who holds it, who waits for one, and this Mac's free memory and load",
  },
  'pool down': {
    flags: {},
    what: "the pool's devices shut down: a simulator's clone is kept to boot again",
  },
  'pool remove': {
    flags: { yes: on },
    what: "the pool's devices deleted, after a yes at the terminal or --yes: only those the pool made",
  },
  'simulator lean': {
    takes: '<udid|name>',
    flags: { keep: value('a,b'), undo: on },
    what: "the services a test device does not use turned off on that simulator, a person's own too, from its next boot, as a simulator appdyno makes has them; --keep names the features that stay on, as siri,widgets; --undo turns exactly those on again; it says which jobs it changed",
  },
  'simulator features': {
    takes: '[udid|name]',
    flags: { on: value('a,b'), off: value('a,b'), json: on },
    what: 'what a lean simulator has off, each by its name, with what stops working then; of the simulator named, whether each is on, and --on and --off change those alone, from its next boot',
  },
  'emulator lean': {
    takes: '<avd>',
    flags: { keep: value('a,b'), undo: on },
    what: "that AVD, a person's own too, starts lean from its next start by appdyno, as an emulator appdyno makes does: the RAM it was made with, no sound, no window of its own; --keep names what it starts with all the same, as sound; --undo starts it as before; nothing on the device changes",
  },
  'emulator features': {
    takes: '[avd|serial]',
    flags: { on: value('a,b'), off: value('a,b'), json: on },
    what: 'what a lean emulator does without, each by its name; of the AVD named, whether each is on, and --on and --off change those alone, from its next start by appdyno',
  },
  doctor: { flags: { serial: value('S') }, what: 'what this machine and that device lack' },
  'ios build': {
    flags: { 'no-fetch': on },
    what: "fetch or build the iOS runners now, a checkout's again where ios/ changed since, and sign the runner for each iPhone on a cable; --no-fetch builds the simulator's here and asks the network for nothing",
  },
  'ios team': {
    takes: '[id]',
    flags: { forget: on },
    what: 'the Apple team that signs the iPhone runner: with no id, the kept one and the teams Xcode holds; --forget forgets it',
  },
  'push setup': {
    takes: 'apns|fcm',
    flags: { forget: on },
    what: "a push service's credentials, which a person gives here and send_push uses; --forget deletes them",
  },
  passcode: {
    takes: 'set|forget|status',
    flags: { device: value('S') },
    what: "a device's passcode, saved for set_device unlock and never said back: set asks for it unseen at a terminal, or reads one line of standard input; forget deletes it; status says which devices have one",
  },
  'figma token': {
    flags: { forget: on },
    what: 'a Figma personal access token, for check_screen design to read a frame by its link: asked for unseen at a terminal, or one line of standard input, kept in the login Keychain and never said back; --forget deletes it',
  },
  'figma status': {
    flags: {},
    what: 'whether a Figma token is saved, the last answer Figma gave, and the size of the frames kept',
  },
  'figma forget': {
    flags: { cache: { type: 'boolean', needed: true } },
    what: 'the frames kept from Figma, deleted',
  },
  'tools install': {
    takes: '[adb|bundletool]',
    flags: { 'accept-license': on },
    what: "download the trace tools; adb: Google's platform-tools, under Google's terms; bundletool: what installs an .aab",
  },
  bench: {
    flags: {
      serial: needed('S'),
      n: value('50'),
      out: value('file'),
      'max-load': value('N'),
    },
    what: 'time reads, taps and typing on an Android device',
  },
  mirror: {
    takes: '[open]',
    flags: {
      device: values('S'),
      all: on,
      watch: { type: 'boolean', under: 'all' },
      max: value('N'),
      detach: on,
      quality: value('auto|high|standard'),
      codec: value('h264|hevc'),
      wifi: on,
      'no-input': on,
      headless: on,
      behind: unsaidOn,
      pair: on,
      row: unsaidValue,
      seconds: value('N'),
      takeover: on,
      record: value('file.mp4'),
      focus: on,
      'input-on-click': unsaidOn,
      'allow-devices': value('RE'),
    },
    what: 'a live window on a device, driven by mouse and keyboard',
  },
  'mirror close|status|stats': {},
  pair: {
    takes: '[address code]',
    flags: { device: value('S'), forget: on, help: { type: 'boolean', short: 'h', unsaid: true } },
    what: 'this Mac with a phone for Wi-Fi, once: an iPhone on its cable by --device, an Android phone by what it shows',
  },
  hub: {
    flags: {
      focus: on,
      behind: unsaidOn,
      appearance: unsaidValue,
      'allow-devices': value('RE'),
    },
    what: 'every device of this Mac in one window: start, stop, make one, open its window',
  },
  debug: {
    takes: 'stacks|break|clear|wait|variables|evaluate|over|into|out|continue|detach [place]',
    flags: { ...ofApp, when: value('C'), hits: value('N'), frame: value('N'), seconds: value('N') },
    what: 'a debugger on a running app: debug stacks says what each thread does now; debug break Cart.swift:31 stops it there, and the command that meets the breakpoint, as tap-screen, prints the stack and the variables; the app stays stopped until debug continue or debug detach, or 10 minutes with no command; evaluate and --when run code in the app, and ask first (--yes says yes)',
  },
  'perf compare|baseline|budget': {
    flags: {
      app: value('A'),
      scenario: value('S'),
      'device-class': value('C'),
      last: value('N'),
      replace: on,
      kind: value('K'),
      max: value('N'),
      min: value('N'),
      format: value('text|json|junit'),
      inconclusive: value('fail|pass'),
      'min-samples': value('N'),
      measurements: value('dir'),
    },
    what: 'the performance gate: exit 1 on a regression or a broken budget, 3 on a change it could not decide (--inconclusive fail: 1, pass: 0); --min-samples N, for a release, takes no pass of fewer samples or measured under load; budget takes --kind with --max or --min',
  },
  'perf why|reference': {
    flags: {
      app: value('A'),
      scenario: value('S'),
      'device-class': value('C'),
      device: value('S'),
      dsym: value('path'),
      format: value('text|json|junit'),
      inconclusive: value('fail|pass'),
      'min-samples': value('N'),
      measurements: value('dir'),
      share: on,
    },
    what: "the gate, and on a regression its cause, found on the device; reference: what that diffs against, on the baseline's build",
  },
  'perf comment': {
    flags: {
      out: needed('file'),
      app: value('A'),
      scenario: value('S'),
      'device-class': value('C'),
      'min-samples': value('N'),
      measurements: value('dir'),
    },
    what: "the gate's newest answers as Markdown in a file, for your own CI to post; no device",
  },
  'perf functions': {
    flags: { from: needed('pm-a'), to: needed('pm-b'), measurements: value('dir') },
    what: 'which functions moved between two kept profiles',
  },
  'perf prune': {
    flags: { 'limit-gb': value('N'), 'dry-run': on },
    what: 'kept traces and heap dumps down to the limit, 10 GB by default',
  },
  timeline: {
    flags: {
      app: needed('A'),
      device: value('S'),
      flow: value('file'),
      seconds: value('N'),
      dir: value('dir'),
      'full-urls': on,
    },
    what: 'video, touches, frames, requests, log and memory on one clock, in one file: for a flow, or for N seconds of your hands',
  },
  flight: {
    flags: {
      app: needed('A'),
      device: value('S'),
      seconds: value('N'),
      dir: value('dir'),
      'full-urls': on,
    },
    what: 'keeps the last N seconds of an app as a timeline, saved on a crash or a stall, until Ctrl-C',
  },
  measure: {
    takes: '-- command [args]',
    flags: {
      app: needed('A'),
      device: value('S'),
      scenario: value('name'),
      gate: on,
      inconclusive: under('gate', 'fail|pass'),
      'min-samples': under('gate', 'N'),
      dir: value('dir'),
      marks: value('both|log|stdout|off'),
      'until-stopped': on,
      wait: value('S'),
      measurements: value('dir'),
    },
    what: "watches the app with nothing of appdyno's on the device while your own test command runs: spans, crashes, the app's time at work; exits with the command's code, or where that passed, with --gate, as the gate: 1 on a regression, 3 on a change it could not decide (--inconclusive fail: 1, pass: 0)",
  },
  'perf dashboard': {
    flags: { app: value('A'), out: value('dir'), open: on, measurements: value('dir') },
    what: 'one page: what can be read on each device, what changed, what needs attention',
  },
  'perf survey': {
    flags: {
      app: needed('A'),
      device: value('S'),
      measurements: value('dir'),
      share: on,
    },
    what: 'every measure on that device in turn, then the page',
  },
} as const satisfies Record<string, Command>;

type Name = keyof typeof COMMANDS;

const spelled = (name: string, flag: Flag) =>
  `--${name}${flag.type === 'string' ? ` ${String(flag.says)}` : ''}`;

/** A command with its flags, as people type it. */
export function line(name: Name) {
  const { takes, flags = {} }: Command = COMMANDS[name];
  const all = Object.entries(flags).filter(([, f]) => !f.unsaid);
  const said = all
    .filter(([, f]) => !f.under)
    .map(([flag, f]) => {
      const inner = all.filter(([, x]) => x.under === flag).map(([n, x]) => `[${spelled(n, x)}]`);
      const whole = [spelled(flag, f), ...inner].join(' ');
      return f.needed ? whole : `[${whole}]${f.multiple ? '...' : ''}`;
    });
  // after `--` all is the command, so what it takes goes last there
  const last = takes?.startsWith('-- ');
  return [
    name,
    ...(takes && !last ? [takes] : []),
    ...said,
    ...(takes && last ? [takes] : []),
  ].join(' ');
}

/** The lines of what `prefix` starts, as an answer to words that make no call. */
export const usage = (prefix: string) =>
  (Object.keys(COMMANDS) as Name[])
    .filter((n) => n.startsWith(prefix))
    .map((n, i) => `${i ? '      ' : 'usage:'} appdyno ${line(n)}`)
    .join('\n');

/** What `--help` answers for a command of these tables; undefined for an operation, which words its own. */
export function helpFor(command: string | undefined, words: string[]) {
  if (!command || !(words.includes('--help') || words.includes('-h'))) return undefined;
  const starting = (prefix: string) =>
    (Object.keys(COMMANDS) as Name[]).filter((n) => n === prefix || n.startsWith(`${prefix} `));
  const sub = words[0]?.startsWith('-') ? undefined : words[0];
  const exact = sub ? starting(`${command} ${sub}`) : [];
  // `perf compare` goes on to its operation, as `debug break` does
  const toOp = sub && (command === 'perf' || command === 'debug');
  const names = exact.length > 0 || toOp ? exact : starting(command);
  if (names.length === 0) return undefined;
  return names
    .map((n, i) => {
      const { what }: Command = COMMANDS[n];
      return `${i ? '      ' : 'usage:'} appdyno ${line(n)}${what ? `\n       ${what}` : ''}`;
    })
    .join('\n');
}

const NAME_WIDTH = 17;

/** Every command, with what it is for. */
export const commandList = () =>
  (Object.keys(COMMANDS) as Name[])
    .map((n) => {
      const said = line(n);
      const { what }: Command = COMMANDS[n];
      if (!what) return `  ${said}`;
      return said.length < NAME_WIDTH
        ? `  ${said.padEnd(NAME_WIDTH)}${what}`
        : `  ${said}\n  ${''.padEnd(NAME_WIDTH)}${what}`;
    })
    .join('\n');
