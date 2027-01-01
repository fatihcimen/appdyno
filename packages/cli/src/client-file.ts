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
/** And this many of a run of them: a client with a key for each tool gets a line a tool. */
const MAX_LINES = 12;

/** What a change to one file of a client is, before it is made. */
export type Outcome = {
  client: Client;
  file: string;
  did: 'added' | 'replaced' | 'removed' | 'right' | 'absent' | 'refused';
  before: string;
  after: string;
  /** Between two edits of one file, which can stand far apart in it: each is shown by itself. */
  between?: string;
  /** This server's entry as it stands, whatever it holds, for putting back. */
  had?: unknown;
  /** What a person set to the contrary, by its keys: it stays. */
  kept?: string[];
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

/**
 * Backed up first, then replaced whole: through a link to the real file, in its own mode. A new one is its owner's alone,
 * as these hold tokens, or has the mode that is given.
 */
export function apply(
  { file, before, after }: Outcome,
  { mode: fresh = 0o600, backup: copied = true } = {},
) {
  if (!existsSync(file)) {
    writeWhole(file, after, { durable: true, mode: fresh });
    return undefined;
  }
  const real = realpathSync(file);
  const { mode } = statSync(real);
  const write = () => writeWhole(real, after, { mode: mode & 0o777, durable: true });
  if (!copied) {
    write();
    return undefined;
  }
  const name = `${real}.${SERVER}-backup-${new Date().toISOString().replace(/\W/g, '')}`;
  let backup = name;
  // never over an earlier one: that may be the only copy of the file as it was
  for (let n = 2; existsSync(backup); n++) backup = `${name}-${n}`;
  writeFileSync(backup, before, { flag: 'wx', mode: mode & 0o777 });
  write();
  return backup;
}

/** The lines a change differs by, those of each edit in one run. */
export const linesOf = ({ before, between = before, after }: Outcome) => [
  ...changedLines(before, between),
  ...changedLines(between, after),
];

function changedLines(before: string, after: string) {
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
  const shown = (sign: string, lines: string[]) => {
    const more = lines.length > MAX_LINES + 1 ? lines.length - MAX_LINES : 0;
    return [
      ...lines
        .slice(0, more ? MAX_LINES : undefined)
        .map((l) => `${sign} ${l.length > MAX_SHOWN ? `${l.slice(0, MAX_SHOWN)}...` : l}`),
      ...(more ? [`${sign} ... and ${more} more lines`] : []),
    ];
  };
  return [
    ...shown('-', a.slice(head, a.length - tail)),
    ...shown('+', b.slice(head, b.length - tail)),
  ];
}
