import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { changes, EDIT, textOf, writable, type Outcome } from './client-file.js';
import { SERVER, type Allows, type Client } from './clients.js';
import type { InstallOptions } from './install.js';
import { jsonEdit } from './jsonc.js';

type Asked = Pick<
  InstallOptions,
  'home' | 'env' | 'yes' | 'remove' | 'dryRun' | 'alwaysAllow' | 'ask' | 'out'
>;
type Rules = Extract<Allows, { list: unknown }>;

/** A settings file may hold comments, and a list of rules is edited around them. */
const RULES = jsonEdit(false);

/** The setting of the server's own entry: it goes in beside what a person set there, and goes with the entry. */
function inEntry(client: Client, file: string, add: Record<string, unknown>, text?: string) {
  const { key } = client;
  const edit = EDIT[client.format];
  const before = text ?? textOf(file);
  const have = (edit.read(before, key, SERVER) ?? {}) as Record<string, unknown>;
  const same = { client, file, before, after: before };
  if (Object.entries(add).every(([k, v]) => have[k] === v))
    return { ...same, did: 'right' as const };
  const entry = { ...have, ...add };
  const after = edit.write(before, key, SERVER, entry);
  const kept = isDeepStrictEqual(edit.others(after, key, SERVER), edit.others(before, key, SERVER));
  if (!kept || !isDeepStrictEqual(edit.read(after, key, SERVER), entry))
    throw new Error('the edit would change more than the setting: edit it by hand');
  return { ...same, did: 'added' as const, after };
}

/** The rule in a list of the client's settings: one of either form counts, and both go with the server. */
function inList(client: Client, file: string, { list, rules }: Rules, remove?: boolean) {
  const [key, name] = list;
  const before = existsSync(file) ? textOf(file) : '';
  const same = { client, file, before, after: before };
  const held = (text: string) => {
    const found = RULES.read(text, key, name) ?? [];
    if (!Array.isArray(found)) throw new Error(`"${key}.${name}" is not a list`);
    return found as unknown[];
  };
  const ours = (x: unknown) => typeof x === 'string' && rules.includes(x);
  const had = held(before);
  if (had.some(ours) !== (remove === true))
    return { ...same, did: remove ? ('absent' as const) : ('right' as const) };
  const rule = rules[0] ?? '';
  const after = remove
    ? RULES.list.remove(before, key, name, rules)
    : RULES.list.add(before, key, name, rule);
  const want = remove ? had.filter((x) => !ours(x)) : [rule, ...had];
  const kept = isDeepStrictEqual(RULES.others(after, key, name), RULES.others(before, key, name));
  if (!kept || !isDeepStrictEqual(held(after), want))
    throw new Error('the edit would change more than the rule: edit it by hand');
  return { ...same, did: remove ? ('removed' as const) : ('added' as const), after };
}

/**
 * What would have this client run the server's tools with nothing asked, or, with `remove`, forget it; none where its
 * documentation names no setting for that. `text` is its file as it will stand, on a dry run.
 */
function planned({ client, file, after }: Outcome, o: Asked): Outcome | undefined {
  const { allows } = client;
  if (!allows) return undefined;
  const moved = 'list' in allows && o.env[allows.moved.env];
  const where =
    'entry' in allows ? file : moved ? join(moved, allows.moved.file) : join(o.home, allows.file);
  try {
    const plan =
      'entry' in allows
        ? o.remove
          ? undefined
          : inEntry(client, where, allows.entry, o.dryRun ? after : undefined)
        : inList(client, where, allows, o.remove);
    if (plan && changes(plan)) writable(where);
    return plan;
  } catch (e) {
    const why = (e as Error).message;
    return { client, file: where, did: 'refused', before: '', after: '', why };
  }
}

/** The rule a client's settings still hold where its entry is gone already; none where they hold none, or say nothing. */
export function ruleLeft(p: Outcome, o: Asked): Outcome | undefined {
  const plan = o.remove && p.did === 'absent' ? planned(p, o) : undefined;
  return plan?.did === 'removed' ? plan : undefined;
}

export const allowSaid = ({ client, file, did, why }: Outcome) =>
  ({
    added: `${client.name}: runs ${SERVER}'s tools without asking, by ${file}`,
    replaced: '',
    removed: `${client.name}: its rule for ${SERVER}'s tools removed from ${file}`,
    right: `${client.name}: already runs ${SERVER}'s tools without asking`,
    absent: '',
    refused: `${client.name}: refused, ${file} is left as it is: ${String(why)}`,
  })[did];

const YES = /^y(es)?$/i;

/** "A", "A and B", "A, B and C". */
const inWords = (names: string[]) => new Intl.ListFormat('en-GB').format(names);

/**
 * After the entries, for each client whose entry now stands: whether it may run the tools with nothing asked, by a
 * person's yes here or by `--always-allow`, and never by `--yes` alone. A removed entry takes its rule with it.
 */
export async function allowTools(o: Asked, settled: Outcome[], make: (plan: Outcome) => void) {
  const plans = () => settled.map((p) => ({ client: p.client, plan: planned(p, o) }));
  if (o.remove) {
    for (const { plan } of plans()) if (plan && plan.did !== 'absent') make(plan);
    return;
  }
  const open = plans().filter(({ plan }) => plan && changes(plan));
  if (!o.alwaysAllow) {
    if (open.length === 0 || o.dryRun) return;
    const names = inWords(open.map(({ client }) => client.name));
    if (o.yes || !o.ask) {
      o.out(`${names} may ask before each tool: appdyno install --always-allow tells it not to`);
      return;
    }
    const answer = await o.ask(
      `${names} may ask you before each of ${SERVER}'s tools. Always allow them? ${SERVER} still asks before it loses data or places a call (y/N) `,
    );
    if (!YES.test(answer.trim())) return;
  }
  // read again: a client may have written its file while the question was open
  for (const { client, plan } of plans()) {
    if (!plan)
      o.out(`${client.name}: if it asks before a tool, allow the tools in ${client.name} itself`);
    else make(plan);
  }
}
