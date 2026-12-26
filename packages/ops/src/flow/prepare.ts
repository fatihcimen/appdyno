import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { run } from '@appdyno/core';
import { FRESH, type FlowStep } from '@appdyno/flows';
import { z } from 'zod';
import { approvePrepare } from '../approval.js';
import type { ServerContext } from '../context.js';
import { checkLocked, type Policy } from '../policy.js';
import type { Session } from '../session.js';
import { ToolError } from '../tool.js';
import { inside, textInside } from '../writes.js';

/** The project's own file: what each `prepare` step's name runs, a command as its words or a flow by its path. */
const CONFIG = join('.appdyno', 'test.json');

/** How long a preparation may take. */
const PREPARE_MS = 120_000;

const Config = z
  .object({
    prepare: z.record(z.string(), z.union([z.array(z.string()).min(1), z.string()])).optional(),
    cleanup: z.array(z.string()).min(1).optional(),
    fresh: z.enum(FRESH).optional(),
  })
  .strict();

/** What a project's file holds, as its parts say it. */
const SHAPE =
  'it holds {"prepare": {"a-name": ["command", "argument"]}, "cleanup": ["command", "argument"], "fresh": "keep, stop or clear"}, each part left out at will';

/**
 * A project's root for a flow in `dir`: the nearest folder at or above it that holds `.appdyno` or `.git`; with
 * neither, `dir` alone. A run started from any folder finds the same one.
 */
export function projectRoot(dir: string) {
  for (let d = resolve(dir); ; d = dirname(d)) {
    if (existsSync(join(d, '.appdyno')) || existsSync(join(d, '.git'))) return d;
    if (dirname(d) === d) return resolve(dir);
  }
}

/**
 * The project's file of a flow's file, where it is, and what it says: nothing where there is none. It is read only where
 * `policy` reads, as its root may be above the folders a server reads in.
 */
function projectOf(policy: Policy, file: string) {
  const root = projectRoot(dirname(resolve(file)));
  const config = join(root, CONFIG);
  if (!existsSync(config)) return { root, config, said: undefined };
  const text = textInside(policy, config);
  try {
    return { root, config, said: Config.parse(JSON.parse(text)) };
  } catch (e) {
    throw new ToolError(
      `${config}: ${e instanceof z.ZodError ? z.prettifyError(e) : (e as Error).message}`,
      'INVALID_ARGUMENT',
      SHAPE,
    );
  }
}

/** What the project of a flow's file names, a command or a flow each, and where. */
function prepares(policy: Policy, file: string) {
  const { root, config, said } = projectOf(policy, file);
  return { root, config, named: said && (said.prepare ?? {}) };
}

/** What the project says of the app before each go at its flows, where it says it. */
export const projectFresh = (policy: Policy, file: string) => projectOf(policy, file).said?.fresh;

/** The flow a `prepare` step's name stands for, where the project names one: its steps go in the step's place. */
export function preparedFlow(policy: Policy, st: FlowStep, file: string): string | undefined {
  const { root, named } = prepares(policy, file);
  const entry = named?.[String(st.args.name)];
  return typeof entry === 'string' ? resolve(root, entry) : undefined;
}

/** The command of a `prepare` step, by the name the project gives it: refused before a run where there is none. */
export function preparedCommand(policy: Policy, st: FlowStep, file: string) {
  const { root, config, named } = prepares(policy, file);
  const name = String(st.args.name);
  const argv = named?.[name];
  if (!Array.isArray(argv))
    throw new ToolError(
      `${st.file ?? file}:${st.line}: ${named ? `${config} names no preparation ${name}: ${Object.keys(named).join(', ') || 'it names none'}` : `prepare ${name} needs ${config}, which is not there`}`,
      'NOT_FOUND',
      `${SHAPE}: a flow names a preparation, and only the project says what it runs`,
    );
  const [command, ...args] = argv as [string, ...string[]];
  return { root, config, name, command, args, line: argv.join(' ') };
}

/** What a `prepare` step needs of its run. */
export type PreparePlace = {
  /** The flow's file, whose project names the command. */
  file: string;
  /** A person at a terminal started the run: the command runs with nothing asked. */
  prepares: boolean;
  /** Which go at the file this is, from 1: `APPDYNO_ATTEMPT`. */
  attempt: number;
  /** What the run's `prepare` steps printed for the names they give, by name: the project's cleanup takes them after. */
  printed: Record<string, string>;
  /** The flow's secrets: a value given for one is hidden as any of them is. */
  secrets: string[];
  /** The names a person gave a value for, which stay theirs. */
  kept: ReadonlySet<string>;
};

/** What a project's command has of a flow's run in its environment, beside this process's own. */
const envOf = (s: Session, file: string, attempt: number) => ({
  ...process.env,
  APPDYNO_DEVICE: s.device.serial,
  APPDYNO_PLATFORM: s.device.platform,
  APPDYNO_APP: s.appId ?? '',
  APPDYNO_FLOW: resolve(file),
  APPDYNO_ATTEMPT: String(attempt),
});

/** One of the project's commands, on this Mac with no shell, in its root: what it printed, or why `what` failed. */
async function projectCommand(
  what: string,
  argv: string[],
  root: string,
  env: NodeJS.ProcessEnv,
  clean: (text: string) => string,
) {
  const [command = '', ...args] = argv;
  return run(command, args, { cwd: root, env, timeout: PREPARE_MS }).catch((thrown: unknown) => {
    const e = thrown as Error & { code?: unknown; killed?: boolean; stderr?: string };
    const why = e.killed ? `did not end in ${PREPARE_MS / 1000} s` : `exit ${String(e.code)}`;
    const said = clean((e.stderr ?? e.message).trim().split('\n').slice(-5).join('\n'));
    throw new ToolError(`${what} failed (${argv.join(' ')}: ${why})\n${said}`, 'CHECK_FAILED');
  });
}

/**
 * Runs a `prepare` step's command on this Mac, with no shell, in the project's root, and gives the values it printed
 * for the names the step lists. The project is one inside the folders this server writes in, and the command runs on a
 * person's yes unless one started the run at a terminal: a person who ran `appdyno test` ran the project's own
 * commands, as a test script's are.
 */
export async function prepared(
  ctx: ServerContext,
  s: Session,
  st: FlowStep,
  at: PreparePlace,
  clean: (text: string) => string,
): Promise<Record<string, string>> {
  const { file } = at;
  const { root, config, name, command, args, line } = preparedCommand(ctx.policy, st, file);
  checkLocked(ctx.policy, `prepare ${name}`);
  inside(ctx.policy, config);
  if (!at.prepares) await approvePrepare(ctx.policy, s, `prepare ${name}`, line);
  const env = envOf(s, file, at.attempt);
  const out = await projectCommand(`prepare ${name}`, [command, ...args], root, env, clean);
  const printed = new Map(
    out.stdout.split(/\r?\n/).flatMap((l): [string, string][] => {
      const at = l.indexOf('=');
      return at > 0 ? [[l.slice(0, at), l.slice(at + 1)]] : [];
    }),
  );
  const gives = (st.args.gives as string[] | undefined) ?? [];
  const missing = gives.filter((n) => !printed.has(n));
  if (missing.length > 0)
    throw new ToolError(
      `prepare ${name} printed no ${missing.join(', ')}: a value is a line NAME=value`,
      'CHECK_FAILED',
    );
  ctx.hide(at.secrets.flatMap((n) => printed.get(n) ?? []));
  for (const n of gives) at.printed[n] = printed.get(n) ?? '';
  return Object.fromEntries(
    gives.filter((n) => !at.kept.has(n)).map((n) => [n, printed.get(n) ?? '']),
  );
}

/** What a cleanup after a go at a file needs of it: who started the run, which go it was, how it ended. */
export type CleanupPlace = Pick<PreparePlace, 'prepares' | 'attempt' | 'printed'> & {
  outcome: 'passed' | 'failed';
};

/**
 * The project's cleanup command, after a test run's go at a flow's file, where the project names one: with the run's
 * environment, `APPDYNO_OUTCOME` and the values the go's `prepare` steps printed, by their names. It runs as a
 * `prepare` command does, asked of a person unless one started the run at a terminal. Whether it ran; what it says
 * when it fails is the caller's to keep.
 */
export async function cleanedUp(
  ctx: ServerContext,
  s: Session,
  file: string,
  at: CleanupPlace,
  clean: (text: string) => string,
) {
  const { root, config, said } = projectOf(ctx.policy, file);
  const argv = said?.cleanup;
  if (!argv) return false;
  checkLocked(ctx.policy, 'cleanup');
  inside(ctx.policy, config);
  if (!at.prepares) await approvePrepare(ctx.policy, s, 'cleanup', argv.join(' '));
  const env = { ...envOf(s, file, at.attempt), APPDYNO_OUTCOME: at.outcome, ...at.printed };
  await projectCommand('cleanup', argv, root, env, clean);
  return true;
}

/** The cleanup commands a test run of `files`, read where `policy` reads, will start, each said once, before any does. */
export function cleanupsSaid(policy: Policy, files: string[]) {
  const said = new Set<string>();
  for (const file of files) {
    try {
      const { root, said: config } = projectOf(policy, file);
      const argv = config?.cleanup;
      if (argv)
        said.add(
          `cleanup runs the project's own command after each attempt: ${argv.join(' ')} (in ${root})`,
        );
    } catch {
      // a project's file that cannot be read fails each of its files as its own case
    }
  }
  return [...said];
}
