import { lstatSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run, type AppData, type DataEntry } from '@appdyno/core';
import { ToolError } from './tool.js';

/** A database by its name, as apps and their libraries name them; a file of another kind is refused by `sqlite3`. */
const DATABASE = /\.(?:db|sqlite3?|store)$/i;
/** The rows a query gives: past them it says there are more. */
export const MOST_ROWS = 50;
/** A copy taken again while the app wrote during it, before what was copied is read as it came. */
const COPIES = 3;
const QUERY_MS = 30_000;

/** A database the system keeps in the app's folder for it, no store of the app's: the URL cache, cookies, TipKit, a web view's. */
const SYSTEM_STORE =
  /^Library\/Caches\/[^/]+\/Cache\.db$|^Library\/(HTTPStorages|WebKit)\/|(^|\/)\.tipkit\/|^app_webview\//;
export const systemStore = (path: string) => SYSTEM_STORE.test(path);

/** The app's databases, among its files: its own first, then the ones the system keeps for it. */
export const databasesOf = (entries: DataEntry[]) => {
  const all = entries.filter((e) => !e.folder && DATABASE.test(e.path)).map((e) => e.path);
  return [...all.filter((p) => !systemStore(p)), ...all.filter(systemStore)];
};

/** The database with its write-ahead log and the log's index, where the app has them. */
const withLog = (db: string, entries: DataEntry[]) =>
  [db, `${db}-wal`, `${db}-shm`].filter((p) => p === db || entries.some((e) => e.path === p));

/** What was copied, by itself: a link is not followed to what it names. */
const onDisk = (file: string) => lstatSync(file, { throwIfNoEntry: false });
const sizeOn = (file: string) => onDisk(file)?.size ?? -1;

/**
 * A copy of a database on this Mac with its log, in a folder of this user's alone, gone after `use`: copied again where
 * the device's files changed size while it was copied, as the app wrote then. `moving`: it kept changing.
 */
export async function withCopy<T>(
  data: AppData,
  app: string,
  db: string,
  use: (file: string, moving: boolean) => Promise<T>,
) {
  const dir = db.includes('/') ? db.slice(0, db.lastIndexOf('/')) : '';
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-sql-')));
  try {
    let moving = true;
    for (let i = 0; i < COPIES && moving; i++) {
      const before = await data.files(app, dir);
      const paths = withLog(db, before);
      // a log the app folded in and removed while it was copied: taken again, but the last time
      const copied = await data.copyOut(app, paths, folder).then(
        () => true,
        (e: unknown) => {
          if (i === COPIES - 1) throw e;
          return false;
        },
      );
      if (!copied) continue;
      // the app wrote what was copied: a link among it, or in the path to it, would have `sqlite3` read a file of this Mac
      for (const p of paths) {
        const file = join(folder, p);
        if (onDisk(file) && (!onDisk(file)?.isFile() || realpathSync(file) !== file))
          throw new ToolError(
            `${p} is no file of the app's data but a link or a folder: only a file is read`,
            'INVALID_ARGUMENT',
          );
      }
      const after = await data.files(app, dir);
      moving = paths.some((p) => sizeOn(join(folder, p)) !== after.find((e) => e.path === p)?.size);
    }
    if (sizeOn(join(folder, db)) < 0) throw new ToolError(`no database ${db}`, 'NOT_FOUND');
    return await use(join(folder, db), moving);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

type Row = Record<string, unknown>;

/** The Mac's `sqlite3` on a copy, read-only and in its safe mode: no other file is opened, written or attached. */
async function sqlite(file: string, sql: string): Promise<Row[]> {
  try {
    const { stdout } = await run('sqlite3', ['-readonly', '-safe', '-json', '-bail', file, sql], {
      timeout: QUERY_MS,
      maxBuffer: 16 * 1024 * 1024,
    });
    return stdout.trim() ? (JSON.parse(stdout) as Row[]) : [];
  } catch (e) {
    const err = e as NodeJS.ErrnoException & { stderr?: string; killed?: boolean };
    if (err.code === 'ENOENT')
      throw new ToolError('sqlite3 is not on this host: it reads the copy', 'UNSUPPORTED');
    if (err.killed) throw new ToolError(`the query took over ${QUERY_MS} ms`, 'TIMEOUT');
    throw new ToolError(
      (err.stderr ?? err.message)
        .trim()
        .replace(/^Error: /, '')
        .slice(0, 300),
      'INVALID_ARGUMENT',
    );
  }
}

const ident = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** Each table of a database with its rows counted. */
export async function tablesOf(file: string) {
  const names = await sqlite(
    file,
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  );
  if (names.length === 0) return [];
  const counts = await sqlite(
    file,
    names
      .map(
        ({ name }) =>
          `SELECT ${ident(String(name))} AS name, count(*) AS rows FROM ${ident(String(name))}`,
      )
      .join(' UNION ALL '),
  );
  return counts.map((c) => ({ name: String(c.name), rows: Number(c.rows) }));
}

/**
 * One query, which must be one statement that reads: it is run inside another that takes its first rows, so a second
 * statement, a write or a command of the shell's is refused by `sqlite3` before anything runs.
 */
export async function queryOf(file: string, query: string, most = MOST_ROWS) {
  const one = query.trim().replace(/;\s*$/, '');
  const rows = await sqlite(file, `SELECT * FROM (\n${one}\n) LIMIT ${String(most + 1)}`);
  return { rows: rows.slice(0, most), more: rows.length > most };
}
