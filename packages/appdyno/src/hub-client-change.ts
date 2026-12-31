import { existsSync } from 'node:fs';
import {
  apply,
  changes,
  CLIENTS,
  fileOf,
  folded,
  linesOf,
  outcomeFor,
  settingFor,
  settingWords,
  type Outcome,
  type Stdio,
} from '@appdyno/cli';

/** Where the clients' files are, and what a client runs. */
export type Where = {
  home: string;
  env: Record<string, string | undefined>;
  server?: Stdio;
};

/**
 * How a change is taken back: only the one entry, and the setting beside it where the change wrote that or took it out,
 * by the same edits, as a client may have written its files since.
 */
export type Undo = { back?: Record<string, unknown>; setting?: 'on' | 'off' };

type Asked = Parameters<typeof outcomeFor>[2];
/** A client's entry, what has it run the tools with nothing asked, and the files that both make, each written once. */
type Plans = { entry: Outcome; setting?: Outcome | undefined; files: Outcome[] };

export const clientNamed = (name: unknown) => CLIENTS.find((c) => c.name === name);

/** A person's word on a client, read fresh: a client may have written its file since the preview. */
export function planned(where: Where, name: unknown, asked: Asked) {
  const client = clientNamed(name);
  const file = client && fileOf(client, where);
  return client && file ? outcomeFor(client, file, { ...where, ...asked }) : undefined;
}

function plansFor(
  where: Where,
  name: unknown,
  asked: Asked,
  way: Undo['setting'],
): Plans | undefined {
  const entry = planned(where, name, asked);
  if (!entry) return undefined;
  const setting =
    way && entry.did !== 'refused'
      ? settingFor(entry, { ...where, off: way === 'off', text: entry.after })
      : undefined;
  if (!setting || !changes(setting)) return { entry, setting, files: [entry].filter(changes) };
  const one = folded(entry, setting);
  const files = one === entry ? [entry, setting].filter(changes) : [one];
  return { entry, setting, files };
}

const ways = (remove: boolean): Undo['setting'] => (remove ? 'off' : 'on');

/** The exact lines a click would change, those of a second file under its name. */
export function previewOf(where: Where, name: unknown, remove: boolean) {
  const plans = plansFor(where, name, { remove }, ways(remove));
  if (!plans) return undefined;
  const { entry, files } = plans;
  const [first = entry, ...rest] = files;
  return {
    client: entry.client.name,
    remove,
    file: first.file,
    did: entry.did,
    backup: existsSync(first.file),
    lines: [...linesOf(first), ...rest.flatMap((p) => ['', `${p.file}:`, ...linesOf(p)])],
    ...(entry.why && { why: entry.why }),
  };
}

/** Makes the change, with what came of it and what takes it back; nothing where there is nothing to change. */
export function changeOf(where: Where, name: unknown, remove: boolean) {
  const plans = plansFor(where, name, { remove }, ways(remove));
  if (!plans || plans.files.length === 0) return undefined;
  const { entry, setting, files } = plans;
  // a setting that stood before was not this change's to take back
  const stood =
    !remove && settingFor(entry, { ...where, off: true, text: entry.before })?.did === 'removed';
  const [backup] = files.map(apply);
  const allows = remove ? undefined : settingWords(entry, setting);
  const undo: Undo = {
    ...(entry.had !== undefined && { back: entry.had as Record<string, unknown> }),
    ...(setting && changes(setting) && !stood && { setting: remove ? 'on' : 'off' }),
  };
  return {
    client: entry.client,
    undo,
    done: {
      client: entry.client.name,
      did: changes(entry) ? entry.did : 'replaced',
      file: entry.file,
      backup: backup ?? null,
      ...(allows && { allows }),
    },
  };
}

/** Takes a change back, or says why it cannot be: with either file closed or broken, neither is touched. */
export function undoOf(where: Where, name: unknown, { back, setting }: Undo) {
  const plans = plansFor(where, name, back ? { back } : { remove: true }, setting);
  const refused = [plans?.entry, plans?.setting].find((p) => p?.did === 'refused');
  if (!plans || refused) return { ok: false, why: refused?.why ?? '' };
  plans.files.forEach(apply);
  return { ok: true, why: '' };
}
