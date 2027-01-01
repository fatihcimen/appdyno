import { existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { must } from '@appdyno/core';
import { apply, changes, EDIT, linesOf, textOf, type Outcome } from './client-file.js';
import { CLIENTS, SERVER, STDIO, type Client, type Stdio } from './clients.js';
import { choose } from './install-ask.js';
import { listed } from './install-end.js';
import { fileOf, outcomeFor, said, type InstallOptions } from './install.js';

export type ProjectOptions = Pick<
  InstallOptions,
  'home' | 'env' | 'yes' | 'remove' | 'dryRun' | 'ask' | 'out' | 'err'
> & {
  cwd: string;
  /** What everyone who works in the project gets: the release that is run to write it. */
  version: string;
};

/** The file most clients read, offered whatever is on this Mac: it is for the others who work there. */
const FOR_ALL = '.mcp.json';

/** The npm package, whatever this copy is: nobody else has this Mac's app where it stands. */
const pinned = (version: string): Stdio => ({
  ...STDIO,
  args: STDIO.args.map((a) => (a === SERVER ? `${SERVER}@${version}` : a)),
});

/** The root of the repository, or this folder where there is none: a home folder kept in git is no project of it. */
function projectRoot(cwd: string, home: string) {
  for (let d = cwd; d !== home && d !== dirname(d); d = dirname(d))
    if (existsSync(join(d, '.git'))) return { root: d, git: true };
  return { root: cwd, git: false };
}

/**
 * An entry with its version moved on, and all a team set in it kept: its flags are what holds an agent back for all of
 * them. One that runs the command itself runs the package in its place. None where it runs something else, as a copy
 * in the repository or a server elsewhere.
 */
function moved(have: unknown, server: Stdio) {
  const entry = (have ?? {}) as Record<string, unknown>;
  const [first, ...rest] = [entry.command, entry.args ?? []].flat();
  const ours = (x: unknown) => typeof x === 'string' && /^appdyno(@.+)?$/.test(x);
  const npm = server.args.slice(0, server.args.findIndex(ours) + 1);
  const words = ours(first)
    ? [server.command, ...npm, ...rest]
    : rest.some(ours) && [first, ...rest.map((w) => (ours(w) ? npm.at(-1) : w))];
  if (!words) return undefined;
  return Array.isArray(entry.command)
    ? { ...entry, command: words }
    : { ...entry, command: words[0], args: words.slice(1) };
}

/** Each file, as one client whose entry holds what all that read it need. */
function sharedFiles(root: string, o: ProjectOptions) {
  const byFile = new Map<string, Client[]>();
  for (const client of CLIENTS) {
    const files = client.project ?? [];
    const first = files.find((f) => existsSync(join(root, f))) ?? files[0];
    if (first !== undefined) byFile.set(first, [...(byFile.get(first) ?? []), client]);
  }
  const wanted = (file: string, clients: Client[]) =>
    file === FOR_ALL ||
    existsSync(join(root, file)) ||
    (file.includes('/') && existsSync(join(root, dirname(file)))) ||
    clients.some((c) => fileOf(c, o) !== undefined);
  return [...byFile].flatMap(([file, clients]) => {
    if (!wanted(file, clients)) return [];
    const name = listed(clients.map((c) => c.name));
    const entry = (server: Stdio) =>
      Object.assign({}, ...clients.toReversed().map((c) => c.entry(server))) as object;
    return [{ ...must(clients[0], 'who reads it'), name, entry, file: join(root, file) } as Shared];
  });
}

type Shared = Client & { file: string };

/** What this would do to one file, with nothing done. */
function planOf(client: Shared, o: ProjectOptions): Outcome {
  const { file, key, format } = client;
  const server = pinned(o.version);
  if (o.remove) return outcomeFor(client, file, { remove: true });
  const plan = outcomeFor(client, file, { server });
  if (plan.did !== 'replaced') return plan;
  const back = moved(EDIT[format].read(textOf(file), key, SERVER), server);
  const line = [server.command, ...server.args].join(' ');
  const why = `its ${SERVER} entry is your own, and runs something else. To move it to this version by hand, have it run ${line}, with the flags it has now`;
  if (!back) return { ...plan, did: 'refused', after: plan.before, why };
  if (isDeepStrictEqual(back, plan.had)) return { ...plan, did: 'right', after: plan.before };
  return outcomeFor(client, file, { back });
}

/**
 * Adds this server to a repository's own files, at the version that is run, for everyone who works there; with `remove`
 * takes it out. Nothing that ends a client's questions goes in: that is each person's to say. Exit code 0, 1 or 2.
 */
export async function installInProject(o: ProjectOptions): Promise<number> {
  const { root, git } = projectRoot(o.cwd, o.home);
  if (root === o.home || root === dirname(root)) {
    o.err('run this inside your project: a file here would be for every project on this Mac');
    return 2;
  }
  const here = (file: string) => relative(root, file);
  const words = (p: Outcome) => said({ ...p, file: here(p.file) });
  const plans = sharedFiles(root, o).map((client) => ({ client, plan: planOf(client, o) }));
  const open = plans.filter(({ plan }) => changes(plan));
  let refused = false as boolean;
  const refuse = (p: Outcome) => {
    refused = true;
    o.err(words(p));
  };
  for (const { plan } of plans) {
    if (plan.did === 'refused') refuse(plan);
    else if (plan.did === 'right') o.out(words(plan));
  }
  if (o.remove && open.length === 0 && !refused) o.out(`no file of this project has ${SERVER}`);
  if (o.dryRun) {
    for (const { plan } of open)
      [`would be ${words(plan)}`, ...linesOf(plan)].forEach((l) => o.out(l));
    return refused ? 1 : 0;
  }
  const chosen = await choose(open, ({ plan }) => `${plan.client.name}: ${here(plan.file)}`, o);
  if (typeof chosen === 'number') return chosen;
  const written = chosen.flatMap(({ client }) => {
    // it may have been written while the question was open
    const now = planOf(client, o);
    try {
      // a copy beside a file of a repository would only be committed by mistake, and the edit is proven to be the entry alone
      const backup = changes(now) ? apply(now, { mode: 0o644, backup: !git }) : undefined;
      o.out(`${words(now)}${backup ? ` (backup: ${here(backup)})` : ''}`);
      return [here(now.file)];
    } catch (e) {
      refuse({ ...now, did: 'refused', why: (e as Error).message });
      return [];
    }
  });
  if (written.length > 0) lastLines(written, { ...o, git }).forEach((l) => o.out(l));
  return refused ? 1 : 0;
}

/** What is left to a person: to share the files, and what each who works there is asked once. */
function lastLines(files: string[], o: ProjectOptions & { git: boolean }) {
  const add = o.git ? [`   git add ${files.join(' ')}`] : [];
  if (o.remove) return ['', 'Commit that, and it is gone for everyone who works here.', ...add];
  return [
    '',
    `1. Commit that, and everyone who works here gets ${SERVER} ${o.version}:`,
    ...(o.git ? add : files.map((f) => `   ${f}`)),
    '2. Each teammate is asked once, by their own client, whether to trust a server this project brings.',
    `To move everyone on, run this again with a newer ${SERVER}.`,
  ];
}
