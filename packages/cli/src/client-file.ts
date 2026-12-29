import {
  accessSync,
  constants,
  existsSync,
  lstatSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { writeWhole } from '@appdyno/core';
import { SERVER, type Client } from './clients.js';
import { jsonEdit } from './jsonc.js';
import { tomlEdit } from './toml.js';

export const EDIT = { json: jsonEdit(true), jsonc: jsonEdit(false), toml: tomlEdit };

/** A changed line is shown this far: a settings file on one line holds much else. */
const MAX_SHOWN = 200;

/** What a change to one file of a client is, before it is made. */
export type Outcome = {
  client: Client;
  file: string;
  did: 'added' | 'replaced' | 'removed' | 'right' | 'absent' | 'refused';
  before: string;
  after: string;
  /** This server's entry as it stands, whatever it holds, for putting back. */
  had?: unknown;
  why?: string;
};

/** Refuses a byte that is not UTF-8, which would come back changed in the file and in its backup, and keeps a BOM. */
const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** A client's file, or nothing where it has none yet. A link with nothing at its end is a person's: a file would replace it. */
export function textOf(file: string) {
  if (existsSync(file)) return UTF8.decode(readFileSync(file));
  if (lstatSync(file, { throwIfNoEntry: false }))
    throw new Error('it is a link that leads nowhere');
  return '';
}

/** Refuses a file closed to writing: a rename asks the folder alone, and would replace it all the same. */
export function writable(file: string) {
  if (existsSync(file)) accessSync(file, constants.W_OK);
}

export const changes = ({ did }: Outcome) =>
  did === 'added' || did === 'replaced' || did === 'removed';

/** Backed up first, then replaced whole: through a link to the real file, in its own mode. */
export function apply({ file, before, after }: Outcome) {
  if (!existsSync(file)) {
    writeWhole(file, after, { durable: true });
    return undefined;
  }
  const real = realpathSync(file);
  const { mode } = statSync(real);
  const name = `${real}.${SERVER}-backup-${new Date().toISOString().replace(/\W/g, '')}`;
  let backup = name;
  // never over an earlier one: that may be the only copy of the file as it was
  for (let n = 2; existsSync(backup); n++) backup = `${name}-${n}`;
  writeFileSync(backup, before, { flag: 'wx', mode: mode & 0o777 });
  writeWhole(real, after, { mode: mode & 0o777, durable: true });
  return backup;
}

/** The lines that differ: no two edits here touch far apart, so one run covers them. */
export function changedLines(before: string, after: string) {
  const a = before.split('\n');
  const b = after.split('\n');
  let head = 0;
  while (head < a.length && a[head] === b[head]) head++;
  let tail = 0;
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  )
    tail++;
  const shown = (sign: string, lines: string[]) =>
    lines.map((l) => `${sign} ${l.length > MAX_SHOWN ? `${l.slice(0, MAX_SHOWN)}...` : l}`);
  return [
    ...shown('-', a.slice(head, a.length - tail)),
    ...shown('+', b.slice(head, b.length - tail)),
  ];
}
