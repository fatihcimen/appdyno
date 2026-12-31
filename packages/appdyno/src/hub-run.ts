import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { endChild, must, safeName, stateDir, type ViewerHubAsk } from '@appdyno/core';
import { failuresOf } from '@appdyno/hub';
import { readWhose, rerunWords } from '@appdyno/ops';
import { gateVerdict } from '@appdyno/perf';
import { parseArgs } from './args.js';
import { PROMPT } from './demo-command.js';
import { HELD_BY_HUB, HUB_STOP_MS } from './lifetime.js';
import { COMMANDS } from './usage.js';

/** What a person chose in the window, for a command to take, as the wire has it. */
type Asked = Omit<ViewerHubAsk<'clients'>, 'op' | 'action' | 'do' | 'stage'>;

/** A command of the table by its name, which cannot be renamed under this. */
const RUNNER = 'ios build' satisfies keyof typeof COMMANDS;
const TEAM = 'ios team' satisfies keyof typeof COMMANDS;

/** A word that would read as a flag is no app, device or folder: what comes from a window is checked at the door. */
const plain = (v: unknown): v is string => typeof v === 'string' && v !== '' && !v.startsWith('-');

const app = (a: Asked) => (plain(a.app) ? ['--app', a.app] : []);
const device = (a: Asked) => (plain(a.device) ? ['--device', a.device] : []);
const seconds = (a: Asked) =>
  a.seconds !== undefined && /^\d+$/.test(a.seconds) ? ['--seconds', a.seconds] : [];
/** What a command cannot run without: nothing, where one is missing. */
const needs = (ok: boolean, words: string[]) => (ok ? words : undefined);
/** A kind's count of devices for `pool up`, as the window's stepper gives it, and what its first is copied from. */
const counted = (flag: string, n: unknown, from: unknown) =>
  typeof n === 'string' && /^[1-9]$/.test(n)
    ? [flag, n, ...(plain(from) ? ['--from', from] : [])]
    : [];
const forced = (a: Asked) => (a.force === true ? ['--force'] : []);
/** A run in lanes as its sheet asks it, each device a lane or a pool name with its count, and its folder's artifacts. */
function lanes(a: Asked) {
  const devices = a.devices?.split(',') ?? [];
  if (!plain(a.folder) || devices.length === 0 || !devices.every(plain)) return undefined;
  return [
    'test',
    a.folder,
    '--parallel',
    ...devices.flatMap((d) => ['--device', d]),
    ...(a.each === true ? ['--each-device'] : []),
    ...(a.shard !== undefined && /^[1-9]\d*\/[1-9]\d*$/.test(a.shard) ? ['--shard', a.shard] : []),
    ...(a.measure === true ? ['--measure'] : []),
    ...forced(a),
    '--artifacts',
    join(a.folder, 'appdyno-artifacts'),
  ];
}
/** The kinds a copy of a run's folder keeps or leaves out, as `test share` names them, and nothing else. */
const kinds = (flag: string, v: unknown) =>
  typeof v === 'string' && /^(video|logs|trees)(,(video|logs|trees))*$/.test(v) ? [flag, v] : [];
/** The flags of a line `rerunOf` writes: all Run Again takes from a run's record, which may be of anyone's copy. */
const AGAIN = new Set([
  'device',
  'install',
  'env-file',
  'no-setup',
  'no-passcode',
  'video',
  'measure',
  'iterations',
  'remeasure',
  'replay-network',
  'scenarios',
]);

/** Where a run's file run again leaves what it writes: beside the run's folder, as all inside it counts as the run's. */
export const againIn = (folder: string) => join(dirname(resolve(folder)), 'appdyno-again');

/** Said of a file Run Again leaves to a person: at a terminal, the folder and what runs there are theirs to see. */
const THERE = 'run it again from a terminal there';

const within = (dir: string, path: string) => !/^\.\.(\/|$)/.test(relative(dir, path));

/** Where a path leads, by both ways one is read: a `..` goes back by its words, or from where the link before it leads. */
const leads = (path: string) => [realpathSync.native(resolve(path)), realpathSync.native(path)];

/** A flow's own folder, and its project's root as a run finds it: the nearest with `.appdyno` or `.git`, or its own. */
function rootOf(flow: string) {
  // as a run reads the path: one that goes down and back up is the file it leads to
  const own = dirname(resolve(flow));
  let root = own;
  const marked = (d: string) => existsSync(join(d, '.appdyno')) || existsSync(join(d, '.git'));
  while (!marked(root) && dirname(root) !== root) root = dirname(root);
  return { own, root: marked(root) ? root : own };
}

/**
 * Refuses a flow's file whose run would do more on this Mac than drive a device. `appdyno test` runs the commands a
 * project's `.appdyno/test.json` names with nothing asked, as a person at a terminal chose the project; a record's
 * project is whatever folder its copy names. A file of values is the project's only inside its root, by where it really
 * is.
 */
function refuseOwnCommands(flow: string, values: string[]) {
  // a folder's files may each have a project of their own
  if (!statSync(flow, { throwIfNoEntry: false })?.isFile())
    throw new Error(`${flow} is no flow's file on this Mac: ${THERE}`);
  const { root } = rootOf(flow);
  const config = join(root, '.appdyno', 'test.json');
  if (existsSync(config)) {
    let said: unknown;
    try {
      said = JSON.parse(readFileSync(config, 'utf8'));
    } catch {
      // what cannot be read here is not known to name none
    }
    const none =
      said !== null && typeof said === 'object' && !('prepare' in said) && !('cleanup' in said);
    if (!none)
      throw new Error(
        `${config} may name commands of the project's own, which run on this Mac: ${THERE}`,
      );
  }
  const outside = values.find((file) => !within(realpathSync(root), realpathSync(file)));
  if (outside !== undefined)
    throw new Error(`${outside} is outside the project of ${flow}: ${THERE}`);
}

/** Said of a record this Mac did not make: what it names, nobody here chose. */
const FOREIGN = 'the run was not made on this Mac';

/**
 * Refuses what a record made elsewhere may name beyond the flow's own project: it may be of a download or a colleague's,
 * and name any flow, build and billed phone. Its folder and each of the `files` it names lie in the project, by where
 * they really are.
 */
function refuseForeign(folder: string, flow: string, files: string[]) {
  const { own, root } = rootOf(flow);
  // a home folder kept in git is no project: what a person downloads lies in it too
  const holdsHome = (dir: string) => within(dir, realpathSync.native(homedir()));
  const [real, near] = [realpathSync.native(root), realpathSync.native(own)];
  const project = holdsHome(real) ? near : real;
  const isOutside = (path: string) => leads(path).some((to) => !within(project, to));
  if (isOutside(flow))
    throw new Error(`${FOREIGN}, and ${flow} leads out of its project: ${THERE}`);
  const outside =
    holdsHome(project) || isOutside(join(folder, 'run.json'))
      ? `its folder ${folder}`
      : files.find(isOutside);
  if (outside !== undefined)
    throw new Error(`${FOREIGN}, and ${outside} is outside the project of ${flow}: ${THERE}`);
}

/**
 * A run's file again, on its device, by the command its page shows for it, read back as `rerunOf` wrote it, and the
 * folder it starts in, where that is not the hub's. Each flag is one that line holds. A path that is not a whole one
 * begins in the folder the run was started in, which this Mac noted of its own runs: a record may have come in anyone's
 * copy, and what it says of a folder is not asked.
 */
function again(a: Asked): { words: string[]; from?: string } | undefined {
  if (!plain(a.folder) || typeof a.case !== 'number') return undefined;
  const { record, own, from } = readWhose(a.folder);
  const c = record.cases[a.case];
  if (!c) throw new Error(`the run in ${a.folder} has no file ${String(a.case + 1)}`);
  const [tool, command, ...rest] = rerunWords(c.rerun) ?? [];
  const { tokens } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: COMMANDS.test.flags,
    tokens: true,
  });
  const ours =
    tool === 'appdyno' &&
    command === 'test' &&
    tokens.filter((t) => t.kind === 'positional').length === 1 &&
    tokens.every(
      (t) =>
        t.kind === 'positional' ||
        (t.kind === 'option' && AGAIN.has(t.name) && (t.value === undefined || plain(t.value))),
    );
  if (!ours) throw new Error(`${c.rerun}: not a line this version of appdyno writes`);
  const flow = tokens.flatMap((t) => (t.kind === 'positional' ? [t.value] : []))[0] ?? '';
  const values = tokens.flatMap((t) =>
    t.kind === 'option' && (t.name === 'env-file' || t.name === 'scenarios') ? [t.value] : [],
  );
  const builds = tokens.flatMap((t) =>
    t.kind === 'option' && t.name === 'install' ? [t.value] : [],
  );
  const notWhole = [flow, ...values, ...builds].find((path) => !isAbsolute(path));
  if (notWhole !== undefined && from === undefined)
    throw new Error(`the run named ${notWhole} by a path from the folder it ran in: ${THERE}`);
  const words = ['test', ...rest, '--artifacts', againIn(a.folder)];
  const stands = from !== undefined && existsSync(from);
  if (notWhole !== undefined && !stands)
    throw new Error(`the run was started in ${String(from)}, which is gone`);
  // not made shorter, as a run does not: what a `..` after a link leads to is the system's to say
  const at = (path: string) => (isAbsolute(path) ? path : `${String(from)}/${path}`);
  if (!isAbsolute(flow) && !existsSync(at(flow)))
    throw new Error(`the run was started in ${String(from)}, and ${flow} is not there any more`);
  refuseOwnCommands(at(flow), values.map(at));
  if (own) return { words, ...(stands && { from }) };
  refuseForeign(a.folder, flow, [...values, ...builds]);
  // the window's list names a file on a device, and no more is run than a person chose there
  const inScenario = tokens.some((t) => t.kind === 'option' && t.name === 'scenarios');
  const label = inScenario ? c.label.replace(/@[^@/]*$/, '') : c.label;
  const named =
    `/${resolve(flow)}`.endsWith(`/${label}`) &&
    tokens.every((t) => t.kind !== 'option' || t.name !== 'device' || t.value === c.device);
  if (!named)
    throw new Error(
      `${FOREIGN}, and ${c.rerun} is not the file and device its list names, ${c.label} on ${c.device}: ${THERE}`,
    );
  return { words };
}

/** What Wireless debugging shows, and nothing that would read as anything else. */
const shown = (a: Asked): a is Asked & { address: string; code: string } =>
  plain(a.address) && /^[\w.:[\]%-]{1,64}$/.test(a.address) && /^\d{6}$/.test(a.code ?? '');

/**
 * All a person can run from the hub, each the command they could type: there is no second way to do any of it. Only
 * these run: nothing a window sends becomes a command by itself.
 */
export const HUB_RUNS: Record<string, (a: Asked) => string[] | undefined> = {
  baseline: (a) => needs(plain(a.app), ['perf', 'baseline', ...app(a)]),
  compare: (a) => needs(plain(a.app), ['perf', 'compare', ...app(a)]),
  why: (a) => needs(plain(a.app), ['perf', 'why', ...app(a), ...device(a)]),
  survey: (a) =>
    needs(plain(a.app) && plain(a.device), ['perf', 'survey', ...app(a), ...device(a)]),
  flows: (a) =>
    plain(a.folder) && plain(a.device)
      ? ['test', a.folder, ...device(a), '--artifacts', join(a.folder, 'appdyno-artifacts')]
      : undefined,
  // a copy into this Mac's own temporary folder: one beside the run could be checked in with the project
  share: (a) =>
    plain(a.folder) && isAbsolute(a.folder)
      ? [
          'test',
          'share',
          a.folder,
          '--zip',
          join(tmpdir(), `${basename(a.folder)}.zip`),
          ...kinds('--with', a.with),
          ...kinds('--without', a.without),
        ]
      : undefined,
  again: (a) => again(a)?.words,
  'pool-up': (a) => {
    const counts = [
      ...counted('--ios', a.ios, a.iosFrom),
      ...counted('--android', a.android, a.androidFrom),
    ];
    return needs(counts.length > 0, ['pool', 'up', ...counts, ...forced(a)]);
  },
  'pool-down': () => ['pool', 'down'],
  // the person's yes, in the window's own sheet, and nothing less
  'pool-remove': (a) => needs(a.yes === true, ['pool', 'remove', '--yes']),
  lanes,
  timeline: (a) =>
    needs(plain(a.app) && plain(a.device), ['timeline', ...app(a), ...device(a), ...seconds(a)]),
  // the sample app of Welcome, whose end names what a person pastes into their client: that client, just set up, may
  // hold the device by now, and the person chose it here
  demo: (a) => needs(plain(a.device), ['demo', ...device(a), '--share']),
  flight: (a) => needs(plain(a.app) && plain(a.device), ['flight', ...app(a), ...device(a)]),
  // the person's own tests run wherever they like, and Stop ends it; its folder is the state folder's, as an agent's
  // measure keeps it, not the person's home a window's command stands in
  measure: (a) =>
    plain(a.app) && plain(a.device)
      ? [
          'measure',
          ...app(a),
          ...device(a),
          '--until-stopped',
          '--dir',
          join(
            stateDir(),
            'measures',
            `${safeName(a.device)}-${new Date().toISOString().replace(/\W/g, '')}`,
          ),
        ]
      : undefined,
  dashboard: (a) => ['perf', 'dashboard', ...app(a)],
  tools: () => ['tools', 'install'],
  adb: () => ['tools', 'install', 'adb', '--accept-license'],
  runner: () => RUNNER.split(' '),
  // a team's id, as Xcode lists it: the person's choice in Connect a Phone
  team: (a) => (a.team && /^[A-Z0-9]{10}$/.test(a.team) ? [...TEAM.split(' '), a.team] : undefined),
  pair: (a) =>
    shown(a) ? ['pair', a.address, a.code] : needs(plain(a.device), ['pair', ...device(a)]),
  forget: (a) => needs(plain(a.device), ['pair', '--forget', ...device(a)]),
  'path-on': () => ['path'],
  'path-off': () => ['path', '--remove'],
  // Help, Report a Problem: the report an agent's record_session bug writes
  bug: () => ['record-session', 'bug', 'write'],
  update: () => ['update'],
};

/**
 * A page or a report a command wrote and named: from a word's start to `.html` at the end of its line or before its size
 * in brackets, as a folder's name may hold a space; else a path with no space wherever it stands.
 */
const MADE = [/(?:^|\s)(\/[^\n]*?\.html)(?=$| \()/gm, /(\/[^\s'"]+\.html)\b/g];
/** The copy `test share` packed, as it names it. */
const PACKED = [/^packed in (\/.+\.zip)$/gm];
/** The problem report `record-session bug write` wrote, and the new issue its link opens. */
const WROTE = [/^wrote (\/.+\.md)$/gm];
const ISSUE = [/(https:\/\/github\.com\/\S+\/issues\/new\S*)/g];

/** The last file of what a command said that one of `patterns` takes, the first pattern that takes one. */
const lastOf = (said: string, patterns: RegExp[]) =>
  patterns.map((p) => [...said.matchAll(p)].at(-1)?.[1]).find((file) => file !== undefined);

/** What the gate says by its words, as its exit code cannot. */
const GATE = new Set(['compare', 'why']);

/** What a sentence needs of what a command printed, so that no one has to read it. */
function countOf(name: string, said: string) {
  const tally =
    name === 'flows' || name === 'lanes'
      ? /(\d+) passed, (\d+) flaky, (\d+) failed(?:, (\d+) not run)?/.exec(said)
      : null;
  if (tally) {
    // a file a device that would not open kept from running has not passed
    const [passed, flaky, failed, notRun] = tally.slice(1).map((n) => Number(n) || 0) as [
      number,
      number,
      number,
      number,
    ];
    return {
      passed: passed + flaky,
      ...(flaky > 0 && { flaky }),
      failed: failed + notRun,
      all: passed + flaky + failed + notRun,
    };
  }
  const frames = name === 'timeline' ? /\b(\d+) frames\b/.exec(said) : null;
  return frames ? { frames: Number(frames[1]) } : undefined;
}

type Run = {
  child: ChildProcess;
  stopped: boolean;
  said: string;
  ending?: Promise<void>;
};
type Say = (said: Record<string, unknown>) => void;

/** The commands under way: one of a name at a time, each ending with the hub, however the hub ends. */
export class HubRuns {
  private readonly runs = new Map<string, Run>();

  constructor(
    private readonly self: string[],
    private readonly env: NodeJS.ProcessEnv,
    /** Where a command runs: an app opened from the Dock stands in `/`, where nothing can be written. */
    private readonly home: string,
  ) {}

  /** `perf`: where the baselines are that it is held to, but for a run made again from a folder of its own. */
  start(name: string, asked: Asked, say: Say, perf?: string) {
    let words: string[] | undefined;
    let from: string | undefined;
    try {
      if (name === 'again') ({ words, from } = again(asked) ?? {});
      else words = Object.hasOwn(HUB_RUNS, name) ? HUB_RUNS[name]?.(asked) : undefined;
    } catch (e) {
      // what a run's folder holds says why its file cannot run again
      say({
        run: { name, code: 2, line: `${name}: ${e instanceof Error ? e.message : String(e)}` },
      });
      return undefined;
    }
    if (!words) {
      say({ run: { name, code: 2, line: `${name}: something it needs is missing` } });
      return undefined;
    }
    if (this.runs.has(name)) return undefined;
    const child = spawn(must(this.self[0], 'the command'), [...this.self.slice(1), ...words], {
      env: {
        ...this.env,
        ...(perf && !from && { APPDYNO_PERF_DIR: perf }),
        [HELD_BY_HUB]: '1',
      },
      cwd: from ?? this.home,
      // a group of its own: Ctrl-C at a terminal reaches all a command started, and so must Stop
      detached: true,
      // its stdin is held for as long as this process lives, for it to see this process die
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const run: Run = { child, stopped: false, said: '' };
    this.runs.set(name, run);
    say({ run: { name, started: true, command: `appdyno ${words.join(' ')}` } });
    const heard = (chunk: Buffer) => {
      const text = chunk.toString();
      run.said += text;
      say({ run: { name, text } });
    };
    child.stdout.on('data', heard);
    child.stderr.on('data', heard);
    child.on('error', (e) => say({ run: { name, text: `${e.message}\n` } }));
    child.on('close', (code) => {
      this.runs.delete(name);
      // read whole, as a line may come in two pieces
      const file = lastOf(run.said, name === 'share' ? PACKED : name === 'bug' ? WROTE : MADE);
      const link = name === 'bug' ? lastOf(run.said, ISSUE) : undefined;
      const prompt = name === 'demo' ? lastOf(run.said, [PROMPT]) : undefined;
      const count = countOf(name, run.said);
      // its page lies in the run's own folder, whose record says which failed and why
      const isFailed = count !== undefined && 'failed' in count && count.failed > 0;
      const failures = file && isFailed ? failuresOf(dirname(file)) : [];
      say({
        run: {
          name,
          code: code ?? 1,
          ...(run.stopped && { stopped: true }),
          ...(file && { file }),
          ...(link && { link }),
          ...(prompt && { prompt }),
          ...(GATE.has(name) && { verdict: gateVerdict(run.said) }),
          ...(count && { count }),
          ...(failures.length > 0 && { failures }),
        },
      });
    });
    return undefined;
  }

  /**
   * A person's Stop: Ctrl-C, as at a terminal, and only then an end it cannot refuse. One signal: a second would reach
   * what puts the run's changes back, as it runs in the same group.
   */
  private ending(run: Run) {
    run.stopped = true;
    run.ending ??= endChild(run.child, {
      group: true,
      signals: ['SIGINT'],
      graceMs: HUB_STOP_MS,
    });
    return run.ending;
  }

  stop(name: string) {
    const run = this.runs.get(name);
    if (run) void this.ending(run);
  }

  async end() {
    await Promise.all([...this.runs.values()].map((run) => this.ending(run)));
  }
}
