import { spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { endChild, must } from '@appdyno/core';
import { gateVerdict } from '@appdyno/perf';
import { HELD_BY_HUB, HUB_STOP_MS } from './lifetime.js';
import type { COMMANDS } from './usage.js';

/** What a person chose in the window, for a command to take. */
type Asked = {
  app?: string;
  device?: string;
  folder?: string;
  seconds?: string;
  address?: string;
  code?: string;
};

/** A command of the table by its name, which cannot be renamed under this. */
const RUNNER = 'ios build' satisfies keyof typeof COMMANDS;

/** A word that would read as a flag is no app, device or folder: what comes from a window is checked at the door. */
const plain = (v: unknown): v is string => typeof v === 'string' && v !== '' && !v.startsWith('-');

const app = (a: Asked) => (plain(a.app) ? ['--app', a.app] : []);
const device = (a: Asked) => (plain(a.device) ? ['--device', a.device] : []);
const seconds = (a: Asked) =>
  a.seconds !== undefined && /^\d+$/.test(a.seconds) ? ['--seconds', a.seconds] : [];
/** What a command cannot run without: nothing, where one is missing. */
const needs = (ok: boolean, words: string[]) => (ok ? words : undefined);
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
  timeline: (a) =>
    needs(plain(a.app) && plain(a.device), ['timeline', ...app(a), ...device(a), ...seconds(a)]),
  flight: (a) => needs(plain(a.app) && plain(a.device), ['flight', ...app(a), ...device(a)]),
  dashboard: (a) => ['perf', 'dashboard', ...app(a)],
  tools: () => ['tools', 'install'],
  adb: () => ['tools', 'install', 'adb', '--accept-license'],
  runner: () => RUNNER.split(' '),
  pair: (a) =>
    shown(a) ? ['pair', a.address, a.code] : needs(plain(a.device), ['pair', ...device(a)]),
  forget: (a) => needs(plain(a.device), ['pair', '--forget', ...device(a)]),
  'path-on': () => ['path'],
  'path-off': () => ['path', '--remove'],
  'clients-preview': () => ['install', '--dry-run'],
  clients: () => ['install', '--yes'],
  'update-check': () => ['update', '--check'],
  update: () => ['update'],
};

/**
 * A page, or report, a command wrote and named: from a word's start to `.html` at the end of its line or before its size
 * in brackets. A folder's name may hold a space.
 */
const MADE = /(?:^|\s)(\/[^\n]*?\.html)(?=$| \()/gm;

/** What the gate says by its words, as its exit code cannot. */
const GATE = new Set(['compare', 'why']);

/** A runner's progress comes as JSON for a machine, with a line in it for a person: only that line is shown. */
const forPerson = (text: string) => text.replace(/^\{"runner":.*"line":"([^"]*)"\}$/gm, '$1');

/** What a sentence needs of what a command printed, so that no one has to read it. */
function countOf(name: string, said: string) {
  const tally =
    name === 'flows'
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

  start(name: string, asked: Asked, say: Say) {
    const words = Object.hasOwn(HUB_RUNS, name) ? HUB_RUNS[name]?.(asked) : undefined;
    if (!words) {
      say({ run: { name, code: 2, line: `${name}: something it needs is missing` } });
      return undefined;
    }
    if (this.runs.has(name)) return undefined;
    const child = spawn(must(this.self[0], 'the command'), [...this.self.slice(1), ...words], {
      env: { ...this.env, [HELD_BY_HUB]: '1' },
      cwd: this.home,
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
      say({ run: { name, text: forPerson(text) } });
    };
    child.stdout.on('data', heard);
    child.stderr.on('data', heard);
    child.on('error', (e) => say({ run: { name, text: `${e.message}\n` } }));
    child.on('close', (code) => {
      this.runs.delete(name);
      // read whole, as a line may come in two pieces
      const file = [...run.said.matchAll(MADE)].at(-1)?.[1];
      say({
        run: {
          name,
          code: code ?? 1,
          ...(run.stopped && { stopped: true }),
          ...(file && { file }),
          ...(GATE.has(name) && { verdict: gateVerdict(run.said) }),
          ...(countOf(name, run.said) && { count: countOf(name, run.said) }),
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
