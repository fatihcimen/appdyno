import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { allowTools, folded, ruleLeft, settingFor } from './always-allow.js';
import { apply, changes, EDIT, linesOf, textOf, writable, type Outcome } from './client-file.js';
import { CLIENTS, SERVER, STDIO, type Client, type Stdio } from './clients.js';
import { lastLines, type Found, type Wrote } from './install-end.js';
import { forTheDock } from './person-path.js';

export type InstallOptions = {
  /** Given, never looked up here, so that nothing but the caller can point this at a real home. */
  home: string;
  env: Record<string, string | undefined>;
  yes?: boolean | undefined;
  remove?: boolean | undefined;
  dryRun?: boolean | undefined;
  /** What a client runs, where it is not the npm package. */
  server?: Stdio | undefined;
  /** Only repoints the entries of an app that has moved: nothing is added, and nothing else in them changes. */
  moved?: boolean | undefined;
  /** Leaves out the setting that has a client run this server's tools with nothing asked, and takes it back. */
  askEachTool?: boolean | undefined;
  /** Asks the person at the terminal; none when there is none. */
  ask?: ((question: string) => Promise<string>) | undefined;
  /** The devices here now, read once an entry was added: the first prompt is for one of them. */
  devices?: (() => Promise<Found[]>) | undefined;
  out: (line: string) => void;
  err: (line: string) => void;
};

/** Where this client keeps its servers on this Mac, or nothing when it is not here. */
export function fileOf(client: Client, { home, env }: Pick<InstallOptions, 'home' | 'env'>) {
  const moved = client.moved && env[client.moved.env];
  const files =
    client.moved && moved
      ? [join(moved, client.moved.file)]
      : client.files.map((f) => join(home, f));
  return (
    files.find((f) => existsSync(f)) ??
    (client.ownFile ? undefined : files.find((f) => existsSync(dirname(f))))
  );
}

/** `want` is met when `have` holds all of it: flags, variables and times set by hand stay. */
const fits = (have: unknown, want: unknown): boolean => {
  if (typeof want === 'number') return typeof have === 'number';
  if (Array.isArray(want)) return Array.isArray(have) && want.every((x, i) => fits(have[i], x));
  if (typeof want !== 'object' || want === null) return have === want;
  if (typeof have !== 'object' || have === null) return false;
  return Object.entries(want).every(([k, v]) => fits((have as Record<string, unknown>)[k], v));
};

const IN_AN_APP = '.app/Contents/Resources/bin/appdyno';

/** An entry that runs the app from where it was, pointed at where it is. */
function repointed(have: unknown, command: string) {
  const entry = (have ?? {}) as Record<string, unknown>;
  const now = entry.command;
  const words: unknown[] | undefined = Array.isArray(now) ? now : undefined;
  const first: unknown = words ? words[0] : now;
  if (typeof first !== 'string' || !first.endsWith(IN_AN_APP) || first === command)
    return undefined;
  return { ...entry, command: words ? [command, ...words.slice(1)] : command };
}

/** How an entry has the client ask before a tool, whoever set it: an entry replaced by another keeps that. */
function askedBy({ allows }: Client, have: unknown) {
  const keys = allows && 'entry' in allows ? Object.keys(allows.entry) : [];
  return Object.fromEntries(
    Object.entries((have ?? {}) as Record<string, unknown>).filter(([k]) => keys.includes(k)),
  );
}

type Asked = Pick<InstallOptions, 'remove' | 'server' | 'moved'> & {
  /** Its PATH, for a client opened from the Dock, which is given each command whole. */
  env?: InstallOptions['env'];
  /** Puts back an entry as it was, flags and all: what an undo has, and an edit by hand may hold more than `entry` makes. */
  back?: Record<string, unknown>;
};

/** What this would do to a client's file, with nothing done: the same answer a change works from. */
export function outcomeFor(client: Client, file: string, o: Asked): Outcome {
  const { key } = client;
  const base = { client, file, before: '', after: '' };
  try {
    const before = textOf(file);
    const edit = EDIT[client.format];
    const have = edit.read(before, key, SERVER);
    const same = { ...base, before, after: before, ...(have !== undefined && { had: have }) };
    const others = (text: string) => edit.others(text, key, SERVER);
    /** An edit works on text: what it made is read back, and is the entry asked for and nothing else, or is not written. */
    const proved = (after: string, entry: unknown) => {
      writable(file);
      if (
        !isDeepStrictEqual(edit.read(after, key, SERVER), entry) ||
        !isDeepStrictEqual(others(after), others(before))
      )
        throw new Error('the edit would change more than the entry: edit it by hand');
      return after;
    };
    const writing = (entry: Record<string, unknown>) =>
      proved(edit.write(before, key, SERVER, entry), entry);
    if (o.back) return { ...same, did: 'replaced', after: writing(o.back) };
    if (o.remove) {
      if (have === undefined) return { ...same, did: 'absent' };
      return {
        ...same,
        did: 'removed',
        after: proved(edit.remove(before, key, SERVER), undefined),
      };
    }
    const server = o.server ?? STDIO;
    if (o.moved) {
      const entry = repointed(have, server.command);
      if (!entry) return { ...same, did: 'right' };
      return { ...same, did: 'replaced', after: writing(entry) };
    }
    const entry = {
      ...client.entry(client.dock ? forTheDock(server, o.env?.PATH) : server),
      ...askedBy(client, have),
    };
    if (fits(have, entry)) return { ...same, did: 'right' };
    return { ...same, did: have === undefined ? 'added' : 'replaced', after: writing(entry) };
  } catch (e) {
    return { ...base, did: 'refused', why: (e as Error).message };
  }
}

const said = ({ client, file, did, why }: Outcome) =>
  ({
    added: `${client.name}: added to ${file}`,
    replaced: `${client.name}: its entry replaced in ${file}`,
    removed: `${client.name}: removed from ${file}`,
    right: `${client.name}: already right in ${file}`,
    absent: `${client.name}: not in ${file}`,
    refused: `${client.name}: refused, ${file} is left as it is: ${String(why)}`,
  })[did];

/** The ones asked for: all on Return, as offered, and none on `n`; undefined when the answer names none of them. */
function picked(answer: string, outcomes: Outcome[]) {
  const words = answer
    .trim()
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean);
  const [only = 'y'] = words;
  if (words.length < 2 && ['y', 'yes', 'all'].includes(only)) return outcomes;
  if (words.length === 1 && ['n', 'no'].includes(only)) return [];
  const chosen = words.map((w) => outcomes[Number(w) - 1]);
  return chosen.every(Boolean) ? (chosen as Outcome[]) : undefined;
}

/** Adds this server to the MCP clients on this Mac, or with `remove` takes it out. Exit code 0, 1 or 2. */
export async function install(o: InstallOptions): Promise<number> {
  const writes = !o.remove && !o.moved && !o.askEachTool;
  /** The entry, and with it the setting that stands in the same file. */
  const planOf = (client: Client, file: string) => {
    const p = outcomeFor(client, file, o);
    return writes && changes(p) ? folded(p, settingFor(p, { ...o, text: p.after })) : p;
  };
  const found = CLIENTS.flatMap((client) => {
    const file = fileOf(client, o);
    return file ? [planOf(client, file)] : [];
  });
  if (found.length === 0) {
    const entry = { mcpServers: { [SERVER]: o.server ?? STDIO } };
    o.out(
      `no MCP client found here: a client is found once it has made its folder, so open yours once and run this again, or add this to its server list:\n${JSON.stringify(entry, null, 2)}`,
    );
    return 1;
  }
  // set inside `tell` and `make`, where the compiler does not follow them
  let refused = false as boolean;
  const wrote: Wrote = { entries: new Set(), settings: new Set() };
  const tell = (p: Outcome, words = said) => {
    refused ||= p.did === 'refused';
    (p.did === 'refused' ? o.err : o.out)(words(p));
  };
  /** Makes the change, or on a dry run shows it; true where the file is, or would be, as asked. */
  const make = (p: Outcome, words = said) => {
    if (!changes(p)) {
      tell(p, words);
      return p.did === 'right';
    }
    if (o.dryRun) {
      o.out(`would be ${words(p)}`);
      for (const l of linesOf(p)) o.out(l);
      return true;
    }
    try {
      const backup = apply(p);
      (words === said ? wrote.entries : wrote.settings).add(p.client.name);
      o.out(`${words(p)}${backup ? ` (backup: ${backup})` : ''}`);
      return true;
    } catch (e) {
      tell({ ...p, did: 'refused', why: (e as Error).message }, words);
      return false;
    }
  };
  const allow = (settled: Outcome[]) => {
    if (!o.moved) allowTools(o, settled, make);
  };
  // a client whose entry is gone and whose rule is not is asked about too, by the file that has the rule
  const rules = new Map(found.map((p) => [p.client, ruleLeft(p, o)]));
  const right = found.filter((p) => p.did === 'right');
  const open = found.filter((p) => changes(p) || rules.get(p.client));
  found.filter((p) => !open.includes(p)).forEach((p) => tell(p));
  if (o.dryRun) {
    open.filter(changes).forEach((p) => make(p));
    allow([...right, ...open]);
    return refused ? 1 : 0;
  }
  const asked = (p: Outcome) => `${p.client.name}: ${(rules.get(p.client) ?? p).file}`;
  let chosen = open;
  if (!o.yes && open.length > 0) {
    if (!o.ask) {
      for (const p of open) o.err(asked(p));
      o.err('this is no terminal to ask at: --yes takes all of these');
      return 2;
    }
    open.forEach((p, i) => o.out(`${i + 1}. ${asked(p)}`));
    const verb = o.remove ? 'Remove from' : 'Add to';
    const answer = await o.ask(
      open.length === 1 ? `${verb} it? [Y/n] ` : `${verb} all of these? [Y/n, or numbers] `,
    );
    const those = picked(answer, open);
    if (!those) {
      o.err(`no such choice: ${answer}`);
      return 2;
    }
    if (those.length === 0) {
      o.out('Nothing was changed.');
      return 0;
    }
    chosen = those;
  }
  const settled = chosen.flatMap(({ client, file }) => {
    // a client may have written its file while the question was open
    const now = planOf(client, file);
    return (now.did === 'absent' && rules.get(client)) || make(now) ? [now] : [];
  });
  allow([...right, ...settled]);
  if (wrote.entries.size + wrote.settings.size > 0) {
    const did = o.remove ? 'removed' : !o.moved && wrote.entries.size > 0 ? 'added' : 'changed';
    const last = await lastLines(wrote, { did, app: !!o.server, devices: o.devices });
    ['', ...last].forEach((l) => o.out(l));
  }
  return refused ? 1 : 0;
}
