import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { TOOLSETS } from '@appdyno/ops';
import { changes, EDIT, textOf, writable, type Outcome } from './client-file.js';
import { SERVER, type Allows, type Client, type Translated } from './clients.js';
import type { InstallOptions } from './install.js';
import { jsonEdit } from './jsonc.js';

/** `off` takes the setting back; `text` is the client's own file as it will stand, where that is not written yet. */
type Asked = Pick<InstallOptions, 'home' | 'env'> & { off?: boolean; text?: string };
type Kind<K extends string> = Extract<Allows, Record<K, unknown>>;
type Held = Record<string, unknown>;

/** A settings file may hold comments, and its rules are edited around them. */
const RULES = jsonEdit(false);

const TOOLS: readonly string[] = Object.values(TOOLSETS).flat();

/** Where the file has it: the keys that lead to it, and its own. */
const placeOf = (keys: string[]) => [keys.slice(0, -1), keys.at(-1) ?? ''] as const;

/** An edit works on text: what it made is read back, and is what was asked and nothing else, or is not written. */
function proved(good: boolean) {
  if (!good) throw new Error('the edit would change more than the setting: edit it by hand');
}

/** The setting of the server's own entry: it goes in beside what a person set there, and goes with the entry. */
function inEntry(client: Client, file: string, { entry }: Kind<'entry'>, o: Asked): Outcome {
  const { key } = client;
  const edit = EDIT[client.format];
  const before = o.text ?? textOf(file);
  const same = { client, file, before, after: before };
  const have = edit.read(before, key, SERVER) as Held | undefined;
  if (!have) return { ...same, did: 'absent' };
  const own = Object.keys(entry).filter((k) => have[k] !== undefined && have[k] !== entry[k]);
  if (own.length > 0) return { ...same, did: 'absent', kept: own };
  const open = Object.keys(entry).filter((k) => (have[k] === undefined) !== (o.off === true));
  if (open.length === 0) return { ...same, did: o.off ? 'absent' : 'right' };
  const put = (text: string, k: string) =>
    edit.set(text, key, SERVER, k, o.off ? undefined : entry[k]);
  const after = open.reduce(put, before);
  const others = Object.entries(have).filter(([k]) => !(k in entry));
  const want = { ...Object.fromEntries(others), ...(!o.off && entry) };
  proved(
    isDeepStrictEqual({ ...(edit.read(after, key, SERVER) as Held) }, want) &&
      isDeepStrictEqual(edit.others(after, key, SERVER), edit.others(before, key, SERVER)),
  );
  return { ...same, did: o.off ? 'removed' : 'added', after };
}

/** The rule in a list of the client's settings: one of either form counts, and both go with the server. */
function inList(
  client: Client,
  file: string,
  { list, rules, only }: Kind<'list'>,
  { off }: Asked,
): Outcome | undefined {
  const [keys, name] = placeOf(list);
  const before = textOf(file);
  const same = { client, file, before, after: before };
  const read = (text: string) => {
    const found = RULES.read(text, keys, name);
    if (found !== undefined && !Array.isArray(found))
      throw new Error(`"${list.join('.')}" is not a list`);
    return found as unknown[] | undefined;
  };
  const stands = only === 'file' ? existsSync(file) : read(before) !== undefined;
  if (only && !off && !stands) return undefined;
  const ours = (x: unknown) => typeof x === 'string' && rules.includes(x);
  const had = read(before) ?? [];
  if (had.some(ours) !== (off === true)) return { ...same, did: off ? 'absent' : 'right' };
  const rule = rules[0] ?? '';
  const after = off
    ? RULES.list.remove(before, keys, name, rules)
    : RULES.list.add(before, keys, name, rule);
  proved(
    isDeepStrictEqual(read(after), off ? had.filter((x) => !ours(x)) : [rule, ...had]) &&
      isDeepStrictEqual(RULES.others(after, keys, name), RULES.others(before, keys, name)),
  );
  return { ...same, did: off ? 'removed' : 'added', after };
}

/**
 * A key for each tool, beside a person's own. One that says something else is an answer of theirs and stays; one of a
 * tool that is no more here goes with the others.
 */
function inTools(
  client: Client,
  file: string,
  { tools, each, key, value }: Kind<'tools'>,
  o: Asked,
): Outcome {
  const [keys, name] = placeOf(tools);
  const before = o.text ?? textOf(file);
  const read = (text: string) => (RULES.read(text, keys, name) ?? {}) as Record<string, Held>;
  const had = read(before);
  const named = Object.keys(had).filter((k) => k.startsWith(each));
  const kept = named.filter((k) => had[k]?.[key] !== undefined && had[k][key] !== value);
  const open = o.off
    ? named.filter((k) => had[k]?.[key] === value)
    : TOOLS.map((tool) => each + tool).filter((k) => had[k]?.[key] === undefined);
  const want = new Map(Object.entries(had));
  let after = before;
  // the last first, as each goes in at the front: they stand in the catalog's order
  for (const k of open.toReversed()) {
    const { [key]: _, ...rest } = had[k] ?? {};
    const alone = Object.keys(rest).length === 0;
    if (!o.off) {
      want.set(k, { ...rest, [key]: value });
      after = had[k]
        ? RULES.set(after, tools, k, key, value)
        : RULES.write(after, tools, k, { [key]: value });
    } else {
      if (alone) want.delete(k);
      else want.set(k, rest);
      after = alone ? RULES.remove(after, tools, k) : RULES.set(after, tools, k, key, undefined);
    }
  }
  proved(
    isDeepStrictEqual(read(after), Object.fromEntries(want)) &&
      isDeepStrictEqual(RULES.others(after, keys, name), RULES.others(before, keys, name)),
  );
  const did = o.off ? 'removed' : 'added';
  return {
    ...{ client, file, before, after, did: open.length > 0 ? did : o.off ? 'absent' : 'right' },
    ...(kept.length > 0 && { kept }),
  };
}

/**
 * What would have this client run the server's tools with nothing asked, or with `off` ask by its own settings again;
 * none where its documentation names no setting for that, or what has to stand first does not. Asked of a client that
 * has the entry.
 */
export function settingFor(
  { client, file }: Pick<Outcome, 'client' | 'file'>,
  { text, ...o }: Asked,
): Outcome | undefined {
  const { allows } = client;
  if (!allows) return undefined;
  const moved = 'list' in allows && allows.moved && o.env[allows.moved.env];
  const where = !('list' in allows)
    ? file
    : moved
      ? join(moved, allows.moved?.file ?? '')
      : join(o.home, allows.file);
  const asked = { ...o, ...(text !== undefined && { text }) };
  try {
    const plan =
      'entry' in allows
        ? inEntry(client, where, allows, asked)
        : 'list' in allows
          ? inList(client, where, allows, asked)
          : inTools(client, where, allows, asked);
    if (plan && changes(plan)) writable(where);
    return plan;
  } catch (e) {
    const why = (e as Error).message;
    return { client, file: where, did: 'refused', before: '', after: '', why };
  }
}

/** The entry's change with the setting's in it, where one file holds both: it is written once, with one backup. */
export const folded = (p: Outcome, setting: Outcome | undefined): Outcome =>
  setting && changes(p) && changes(setting) && setting.file === p.file
    ? {
        ...p,
        after: setting.after,
        // within the entry it is on the entry's own lines
        ...(!('entry' in (p.client.allows ?? {})) && { between: p.after }),
      }
    : p;

/** The rule a client's settings still hold where its entry is gone already; none where they hold none, or say nothing. */
export function ruleLeft(p: Outcome, o: Pick<InstallOptions, 'home' | 'env' | 'remove'>) {
  const plan = o.remove && p.did === 'absent' ? settingFor(p, { ...o, off: true }) : undefined;
  return plan?.did === 'removed' ? plan : undefined;
}

const nameOf = ({ client }: Outcome) => client.allows?.part ?? client.name;

/** What a person is told of the setting; `again` where the client stays, and asks. */
const said = (p: Outcome, again?: boolean) =>
  ({
    added: `${nameOf(p)}: runs ${SERVER}'s tools without asking you, by ${p.file}. appdyno install --ask-each-tool has it ask again`,
    replaced: '',
    removed: `${nameOf(p)}: its rule for ${SERVER}'s tools removed from ${p.file}${again ? ': it asks by its own settings again' : ''}`,
    right: `${nameOf(p)}: runs ${SERVER}'s tools without asking you. appdyno install --ask-each-tool has it ask again`,
    absent: '',
    refused: `${nameOf(p)}: refused, ${p.file} is left as it is: ${String(p.why)}`,
  })[p.did];

/**
 * After the entries, for each client whose entry now stands: it runs the tools with nothing asked, by its own setting,
 * or with `askEachTool` asks again. A removed entry takes its setting with it, and one that only moved changes none.
 */
export function allowTools(
  o: Pick<InstallOptions, 'home' | 'env' | 'remove' | 'dryRun' | 'askEachTool' | 'out'>,
  settled: Outcome[],
  make: (plan: Outcome, words: (p: Outcome) => string) => void,
) {
  const again = o.askEachTool === true && !o.remove;
  const off = again || o.remove === true;
  const words = (p: Outcome) => said(p, again);
  for (const p of settled) {
    const plan = settingFor(p, { ...o, off, ...(o.dryRun && { text: p.after }) });
    // on a dry run it is in the entry's own lines, as one write has both
    if (o.dryRun && changes(p) && plan?.did === 'right') o.out(`would be ${words(plan)}`);
    else if (plan && plan.did !== 'absent') make(plan, words);
    if (o.remove) continue;
    if (plan?.kept)
      o.out(
        `${nameOf(plan)}: may still ask, as it goes by your own ${plan.kept.join(', ')} in ${plan.file}, which stays`,
      );
    else if (again && plan?.did === 'absent')
      o.out(
        `${nameOf(plan)}: asks by its own settings: no rule for ${SERVER}'s tools in ${plan.file}`,
      );
    const { byHand, allows } = p.client;
    if (!off && byHand && (!plan || allows?.part))
      o.out(`${p.client.name}: may ask before each tool. To end that, ${byHand.en}`);
  }
}

/** The same for a window, in both its languages: what a client just added does with the tools; none that asks for none. */
export function settingWords({ client }: Outcome, plan: Outcome | undefined) {
  const { byHand, allows } = client;
  const lines: Translated[] = [];
  const part = allows?.part;
  if (plan?.did === 'refused')
    lines.push({
      en: `It may ask before each tool: ${plan.file} cannot be changed.`,
      tr: `Her araçtan önce sorabilir: ${plan.file} değiştirilemiyor.`,
    });
  else if (plan?.kept)
    lines.push({
      en: `It may still ask, as it goes by your own ${plan.kept.join(', ')} in ${plan.file}, which stays.`,
      tr: `Yine de sorabilir: ${plan.file} dosyasında kendi yazdığınız ${plan.kept.join(', ')} ayarına uyar, o da kalır.`,
    });
  else if (plan)
    lines.push({
      en: `${part ?? 'It'} runs Appdyno's tools without asking you.`,
      tr: `${part ? `${part}, ` : ''}Appdyno'nun araçlarını size sormadan çalıştırır.`,
    });
  if (byHand && (!plan || part))
    lines.push({
      en: `It may ask before each tool. To end that, ${byHand.en}`,
      tr: `Her araçtan önce sorabilir. Bunu kapatmak için ${byHand.tr}`,
    });
  const joined = (l: keyof Translated) => lines.map((w) => w[l]).join(' ');
  return lines.length > 0 ? { en: joined('en'), tr: joined('tr') } : undefined;
}
