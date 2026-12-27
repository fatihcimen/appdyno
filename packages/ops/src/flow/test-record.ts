import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { arch, loadavg, release } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import {
  a11yOfRun,
  hostOs,
  installedApp,
  osName,
  writeWhole,
  type DeviceProvider,
  type SettingName,
} from '@appdyno/core';
import {
  junitXml,
  prBody,
  sarifOf,
  suitesOf,
  undecidedIn,
  verdictText,
  type Contents,
  type RunCase,
  type RunRecord,
} from '@appdyno/flows';
import { REMEASURE } from '@appdyno/perf';
import type { ServerContext } from '../context.js';
import type { Policy } from '../policy.js';
import type { Session } from '../session.js';
import { isPainted } from '../report-write.js';
import { asSet, readCondition } from '../conditions-change.js';
import { conditions } from '../conditions-kept.js';
import { JOURNEY_ITERATIONS } from './journey.js';
import { readFlow } from './shared.js';
import type { VideoMode } from './test-video.js';
import { testPage } from './test-page.js';

/** How long a question to git may take: a run does not wait on a repository that does not answer. */
const GIT_MS = 2_000;

/** The commit a run was of, from git in `cwd`; none outside a repository. Files git does not track change nothing. */
function repoOf(cwd: string, env: NodeJS.ProcessEnv): RunRecord['repo'] {
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd,
      timeout: GIT_MS,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  /** Its address, the user and token before the host left out: a CI checkout's holds them, and the record is sent. */
  const remote = () => {
    try {
      return git('remote', 'get-url', 'origin').replace(/^([a-z][\w+.-]*:\/\/)[^/@]*@/i, '$1');
    } catch {
      return undefined;
    }
  };
  try {
    const commit = git('rev-parse', 'HEAD');
    const named = git('rev-parse', '--abbrev-ref', 'HEAD');
    // a CI job checks a commit out with no branch, and says in its environment which it was
    const branch = named === 'HEAD' ? env.GITHUB_HEAD_REF || env.GITHUB_REF_NAME : named;
    const dirty = git('status', '--porcelain', '--untracked-files=no') !== '';
    const from = remote();
    return { commit, ...(branch && { branch }), dirty, ...(from && { remote: from }) };
  } catch {
    return undefined;
  }
}

/** The CI run this is part of, where its environment says so: nothing else is guessed. */
function ciOf(env: NodeJS.ProcessEnv): RunRecord['ci'] {
  if (env.GITHUB_ACTIONS !== 'true') return undefined;
  const pr = /^refs\/pull\/(\d+)\//.exec(env.GITHUB_REF ?? '')?.[1];
  const { GITHUB_SERVER_URL: server, GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: run } = env;
  return {
    provider: 'github',
    ...(server && repo && run && { runUrl: `${server}/${repo}/actions/runs/${run}` }),
    ...(pr && { pr }),
  };
}

/** What a run knows before its first device: this tool, this Mac, the commit and the CI run. */
export const runFacts = (ctx: ServerContext, cwd = process.cwd(), env = process.env) => {
  const repo = repoOf(cwd, env);
  const ci = ciOf(env);
  return {
    tool: { version: ctx.options.version ?? 'unknown' },
    host: { os: `${hostOs()} ${release()}`, arch: arch(), load1: loadavg()[0] ?? 0 },
    ...(repo && { repo }),
    ...(ci && { ci }),
  };
};

/**
 * The tools each driver of the run's devices works through on this machine, by name with their versions, asked once a
 * run: a driver that cannot say gives none.
 */
export function toolsOf(ctx: ServerContext) {
  const asked = new Map<DeviceProvider, Promise<Record<string, string>>>();
  return (serial: string) => {
    const provider = ctx.providers.findLast((p) => p.handles(serial));
    if (!provider?.tools) return Promise.resolve({});
    const tools = asked.get(provider) ?? provider.tools().catch(() => ({}));
    asked.set(provider, tools);
    return tools;
  };
}

/** The conditions a record says a device stood in: few, and read once a run. */
const READ: SettingName[] = ['locale', 'dark_mode', 'text_size', 'orientation', 'animations'];

/** A device as the record has it, its conditions read now: one a device cannot say is left out. */
export async function deviceFacts(s: Session): Promise<RunRecord['devices'][number]> {
  const { serial, platform: os, virtual, hello, cloud } = s.device;
  const read: Record<string, string> = {};
  for (const name of READ) {
    const value = await readCondition(s, name).catch(() => undefined);
    // the turn alone: what a phone keeps beside it says nothing of how its screen stood
    if (value !== undefined) read[name] = name === 'orientation' ? asSet(value) : value;
  }
  return {
    serial,
    name: hello?.model ?? serial,
    platform: os,
    os: hello ? osName(os, hello.osVersion) : os,
    ...(hello && { model: hello.model }),
    virtual,
    ...(cloud?.session && { session: { service: cloud.service, ...cloud.session } }),
    conditions: read,
  };
}

/** What this tool had changed on the device and not yet put back, each by what it was before: no device is asked. */
export const changedOn = (serial: string): Record<string, string> =>
  Object.fromEntries(
    Object.entries(conditions.read(serial) ?? {}).map(([name, c]) => [name, `was ${c.was}`]),
  );

/** A path by the folder the run was started in, as a person and a CI system find it; whole where it is outside. */
export const fromHere = (path: string) => {
  const near = relative(process.cwd(), path);
  return near.startsWith('..') ? resolve(path) : near;
};

/** A path with its links followed, as far as it is there: a file that is gone keeps its name under the folder that is. */
const real = (path: string): string => {
  try {
    return realpathSync(path);
  } catch {
    const up = dirname(path);
    return up === path ? path : join(real(up), basename(path));
  }
};

/**
 * How a report names a file where code is reviewed: by the root of the repository `cwd` is in, with `/` between its
 * parts, as GitHub places a result and an annotation; by `cwd` where git knows none; whole where the file is outside.
 */
export function repoPaths(cwd = process.cwd()) {
  let root = cwd;
  try {
    root = execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd,
      timeout: GIT_MS,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    // no repository: the folder the run was started in is what its files are named by
  }
  const base = real(root);
  // a report asks for a file many times, and each answer follows its links on the disk
  const named = new Map<string, string>();
  return (file: string) => {
    const known = named.get(file);
    if (known !== undefined) return known;
    const whole = real(resolve(cwd, file));
    const near = relative(base, whole);
    const name =
      near === '' || near.startsWith('..') || isAbsolute(near) ? whole : near.split(sep).join('/');
    named.set(file, name);
    return name;
  };
}

/** The files a file's setup is made of, in the order they run: none where it has none, or cannot be read where `policy` reads. */
export function setupOf(policy: Policy, file: string) {
  try {
    const files = [...new Set((readFlow(file, policy).setup ?? []).map((st) => st.file ?? file))];
    return files.length > 0 ? files.map(fromHere) : undefined;
  } catch {
    // a file that cannot be read fails as its own case
    return undefined;
  }
}

/** The app's version and build as the device has it installed, asked once per device and app. */
export function appFacts() {
  const known = new Map<string, Promise<RunCase['app']>>();
  return (s: Session): Promise<RunCase['app']> => {
    const id = s.appId;
    if (!id) return Promise.resolve(undefined);
    const key = `${s.device.serial} ${id}`;
    const asked =
      known.get(key) ??
      (async () => {
        const info = await installedApp(s.device.apps, id);
        return {
          id,
          ...(info?.version && { version: info.version }),
          ...(info && 'build' in info && info.build && { build: info.build }),
        };
      })();
    known.set(key, asked);
    return asked;
  };
}

const quoted = (word: string) =>
  /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replace(/'/g, `'\\''`)}'`;

/**
 * The line that runs one flow's file in CI, as a pipeline's job runs its flows: named by the root of the repository it is
 * in, as the job's checkout names it; by its own folder where git knows none.
 */
export const ciLineOf = (file: string) =>
  `npx -y appdyno test ${quoted(repoPaths(dirname(file))(file))} --artifacts report`;

/** A word `quoted` left as it was. */
const PLAIN = /[\w@%+=:,./-]+/y;
/** A quote inside a quoted word, as `quoted` wrote it. */
const INNER = `'\\''`;

/**
 * The words of a line `rerunOf` wrote, as its quoting gives them back: undefined for a line it could not have written,
 * as one edited by hand. No shell reads it. Each word is plain or in single quotes, with a space or the end after it.
 */
export function rerunWords(line: string): string[] | undefined {
  const words: string[] = [];
  for (let at = 0; at < line.length;) {
    let end: number;
    if (line.startsWith("'", at)) {
      // to the quote that closes it: a quote inside is written as INNER
      end = at + 1;
      while (end < line.length && (line[end] !== "'" || line.startsWith(INNER, end)))
        end += line[end] === "'" ? INNER.length : 1;
      if (end >= line.length) return undefined;
      words.push(line.slice(at + 1, end).replaceAll(INNER, `'`));
      end += 1;
    } else {
      PLAIN.lastIndex = at;
      if (!PLAIN.test(line)) return undefined;
      end = PLAIN.lastIndex;
      words.push(line.slice(at, end));
    }
    if (end < line.length && line[end] !== ' ') return undefined;
    at = end + 1;
  }
  return words;
}

/**
 * The command that runs one file alone on one device, as the run was asked: on video, measured, on its recording. A
 * param's value is never in it: its name is what `needs` holds. A recording run runs again with no recording, as Run
 * Again writes no file beside a flow.
 */
export const rerunOf = (
  file: string,
  serial: string | undefined,
  o: {
    install?: string[];
    envFile?: string;
    params?: Record<string, string>;
    noSetup?: boolean;
    /** The run had the saved passcode off: one file of it run again has it off too. */
    noPasscode?: boolean;
    video?: VideoMode;
    iterations?: number;
    remeasure?: number;
    /** The run replayed each file's recording: one file of it run again does too. */
    network?: 'record' | 'replay';
    /** The file of the scenario the file ran in. */
    scenario?: string;
  },
): Pick<RunCase, 'rerun' | 'needs'> => {
  const needs = Object.keys(o.params ?? {});
  const { iterations, remeasure = REMEASURE.times } = o;
  return {
    rerun: [
      'appdyno',
      'test',
      file,
      ...(serial ? ['--device', serial] : []),
      ...(o.install ?? []).flatMap((build) => ['--install', build]),
      ...(o.envFile ? ['--env-file', o.envFile] : []),
      ...(o.noSetup ? ['--no-setup'] : []),
      ...(o.noPasscode ? ['--no-passcode'] : []),
      ...(o.video && o.video !== 'off' ? ['--video', o.video] : []),
      ...(o.network === 'replay' ? ['--replay-network'] : []),
      ...(o.scenario ? ['--scenarios', o.scenario] : []),
      ...(iterations ? ['--measure'] : []),
      ...(iterations && iterations !== JOURNEY_ITERATIONS
        ? ['--iterations', String(iterations)]
        : []),
      ...(iterations && remeasure !== REMEASURE.times ? ['--remeasure', String(remeasure)] : []),
    ]
      .map(quoted)
      .join(' '),
    ...(needs.length > 0 && { needs }),
  };
};

/** Every file under a folder, which may not be there yet. */
export const filesUnder = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
        f.isDirectory() ? filesUnder(join(dir, f.name)) : f.isFile() ? [join(dir, f.name)] : [],
      )
    : [];

const KINDS: [keyof Contents, (file: string) => boolean][] = [
  ['shots', (f) => /^\.(jpe?g|png)$/.test(extname(f))],
  ['videos', (f) => /^\.(mp4|mov)$/.test(extname(f))],
  ['trees', (f) => basename(f) === 'tree.json'],
  ['logs', (f) => basename(f) === 'log.txt'],
  ['crashes', (f) => basename(f) === 'crash.txt'],
  ['hars', (f) => extname(f) === '.har'],
];

/** The kind of a file of a run's folder, as its contents count it. */
export const kindOf = (file: string) => KINDS.find(([, is]) => is(file))?.[0];

/** What the folder holds, counted from its files: whatever put a file there, it is said. */
export function contentsOf(dir: string, cases: RunCase[], secretsListed: number): Contents {
  const files = filesUnder(dir);
  const n = (kind: keyof Contents) => files.filter((f) => kindOf(f) === kind).length;
  return {
    shots: n('shots'),
    // a marked picture is painted as its plain one is
    painted: cases
      .flatMap((c) => c.attempts)
      .flatMap(({ evidence: e }) => (e.shot && isPainted(e.shot) ? [e.shot, e.shotMarked] : []))
      .filter(Boolean).length,
    videos: n('videos'),
    trees: n('trees'),
    logs: n('logs'),
    crashes: n('crashes'),
    hars: n('hars'),
    bytes: files.reduce((sum, f) => sum + statSync(f).size, 0),
    secretsListed,
  };
}

/** A file of a report: whole or not at all, and for anyone the folder is given to. */
export const put = (file: string, text: string) => {
  mkdirSync(dirname(file), { recursive: true });
  writeWhole(file, text, { mode: 0o644 });
};

export type RunFiles = {
  /** Where JUnit goes: `junit.xml` in the folder unless given. */
  junit?: string;
  /** Where a SARIF 2.1.0 log of the failed steps and the audits' findings goes: none is written unless given. */
  sarif?: string;
  /** Where the pull request's text goes: `pr.md` in the folder unless given. */
  prBody?: string;
  /** False: the record and JUnit alone, as a part of a run that another merges. */
  report?: boolean;
  /** How the verdict and JUnit name a file of the folder: by the working folder unless given. */
  named?: (under: string) => string;
};

/** The record alone, as a run keeps it after each case: a run that is killed leaves what it finished. What it wrote. */
export function saveRecord(dir: string, r: RunRecord) {
  const { undecided: _old, ...kept } = r;
  const undecided = undecidedIn(r.cases);
  const whole = { ...kept, ...(undecided.length > 0 && { undecided }) };
  const text = `${JSON.stringify(whole, null, 1)}\n`;
  put(join(dir, 'run.json'), text);
  return text;
}

/** What a run writes at its end alone, in its folder and where it was told to. */
const AT_ITS_END = ['verdict.txt', 'junit.xml', 'a11y.json', 'index.html', 'pr.md'];

/**
 * As a run begins, what an earlier one wrote at its end goes: a run stopped midway writes none of it, and the last one's
 * PASS would be read as its own. The record stays, as it is what a run of the failed files alone is made from.
 */
export function clearReports(dir: string, { junit, sarif, prBody }: RunFiles) {
  for (const f of [...AT_ITS_END.map((x) => join(dir, x)), junit, sarif, prBody])
    if (f) rmSync(f, { force: true });
}

/**
 * All a run leaves in its folder, from its record: the record, JUnit, the verdict, the page and the pull request's text;
 * and its SARIF log where one is asked for. The record's own `text` is given back.
 */
export function writeRun(dir: string, r: RunRecord, o: RunFiles = {}) {
  const text = saveRecord(dir, r);
  // by the working folder, where a CI system looks for a file a report names
  const named = o.named ?? ((under: string) => fromHere(join(dir, under)));
  const junit = o.junit ?? join(dir, 'junit.xml');
  put(junit, junitXml(suitesOf(r, named), r.shard && `shard ${r.shard.i}/${r.shard.n}`));
  // asked for by name, so written beside the record and JUnit of a run that leaves no report too
  if (o.sarif) put(o.sarif, `${JSON.stringify(sarifOf(r, repoPaths()), null, 1)}\n`);
  if (o.report === false) return { text, junit };
  put(join(dir, 'verdict.txt'), verdictText(r, named));
  // every file's audits in one, each finding once with the screens it was seen on: none where no file audited
  const audits = r.cases.flatMap((c) =>
    (c.a11y ?? []).map((a) => ({ ...a, file: a.file ?? c.file })),
  );
  if (audits.length) put(join(dir, 'a11y.json'), `${JSON.stringify(a11yOfRun(audits), null, 1)}\n`);
  const page = join(dir, 'index.html');
  put(page, testPage(r));
  put(o.prBody ?? join(dir, 'pr.md'), prBody(r));
  return { text, junit, page: resolve(page) };
}
