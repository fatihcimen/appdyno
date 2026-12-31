import { dataPath, onLine, reportProgress, type AppData } from '@appdyno/core';
import { z } from 'zod';
import { approve } from './approval.js';
import type { ServerContext } from './context.js';
import { databasesOf, MOST_ROWS, queryOf, systemStore, tablesOf, withCopy } from './data-sqlite.js';
import {
  hiddenPref,
  prefsText,
  prefWrite,
  prefWritten,
  settable,
  writeDownPref,
  type Given,
} from './data-prefs.js';
import { sizeText, treeLines, treeOf } from './data-tree.js';
import { appFor } from './app-meant.js';
import type { Policy } from './policy.js';
import { AppOut } from './schemas.js';
import type { Session } from './session.js';
import { whenBack } from './conditions-change.js';
import { definePart, DESTRUCTIVE, reply, ToolError } from './tool.js';

/** How deep a list goes where it is not told. */
const DEPTH = 2;
const DEEPEST = 10;
/** A cell of a row as an answer gives it: past this it is cut. */
const CELL_CHARS = 200;
/** A value or a query, in characters. */
const LONGEST = 10_000;

/** What reads an app's data on this device, or why there is none. */
export function dataOf(s: Session): AppData {
  const data = s.device.apps.data;
  if (!data)
    throw new ToolError(
      "this device opens no app's data to appdyno: a simulator, an emulator, a debuggable Android app or an iPhone app signed for development does",
      'UNSUPPORTED',
    );
  return data;
}

/** The App Groups the app is in, as an answer's last line, so a read of their data knows the ids to name. */
async function groupsLine(data: AppData, app: string) {
  const groups = (await data.groups?.(app)) ?? [];
  return groups.length > 0
    ? [`App Groups: ${groups.map(onLine).join(', ')}; app with one reads its data`]
    : [];
}

/** The app's files under `path` as a tree, `depth` levels deep, each folder with what its files come to. */
async function listOf(data: AppData, app: string, path: string | undefined, depth: Given | null) {
  // a command line's flag comes as text
  const levels = depth === null ? DEPTH : typeof depth === 'boolean' ? NaN : Number(depth);
  if (!Number.isInteger(levels) || levels < 1 || levels > DEEPEST)
    throw new ToolError(
      `list takes value: a depth from 1 to ${String(DEEPEST)}`,
      'INVALID_ARGUMENT',
    );
  const from = dataPath(path);
  const top = treeOf(await data.files(app, from), from);
  if (top.kids.size === 0) return `${app}${from ? ` ${from}` : ''}: nothing there`;
  const head = `${app}${from ? ` ${from}/` : ''}: ${sizeText(top.size)} in ${String(top.files)} file${top.files === 1 ? '' : 's'}`;
  return [head, ...treeLines(top, levels), ...(from ? [] : await groupsLine(data, app))].join('\n');
}

/** A cell of a row, hidden where its column or its shape is a secret's. */
const cell = (policy: Policy, column: string, value: unknown) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (hiddenPref(policy, column, text)) return '•••';
  return onLine(text.length > CELL_CHARS ? `${text.slice(0, CELL_CHARS)}…` : text);
};

/** The app's databases and their tables with their rows, or one query's first rows, each read from a copy here. */
async function sqlOf(
  policy: Policy,
  data: AppData,
  app: string,
  path: string,
  query: Given | null,
) {
  if (query !== null && typeof query !== 'string')
    throw new ToolError('sql takes value: one SELECT', 'INVALID_ARGUMENT');
  const files = await data.files(app, '');
  const all = databasesOf(files);
  const named = dataPath(path);
  // looked for ahead of the copy, which fails three times over for a file that is not there
  if (named && !files.some((f) => f.path === named && !f.folder))
    throw new ToolError(
      `${app} has no database ${named}`,
      'NOT_FOUND',
      all.length > 0 ? `there are: ${all.map(onLine).join(', ')}` : 'the app has none',
    );
  const dbs = named ? [named] : all;
  if (dbs.length === 0) return `${app} has no SQLite database`;
  if (query !== null) {
    if (dbs.length > 1)
      throw new ToolError(
        `path names the database: one of ${all.map(onLine).join(', ')}`,
        'INVALID_ARGUMENT',
      );
    const db = dbs[0] ?? '';
    reportProgress(`copying ${db}`);
    return withCopy(data, app, db, async (file, moving) => {
      const { rows, more } = await queryOf(file, query);
      const columns = Object.keys(rows[0] ?? {});
      const lines = rows.map((r) => columns.map((c) => cell(policy, c, r[c])).join(' | '));
      return [
        `${onLine(db)}: ${rows.length === 0 ? 'no rows' : `${String(rows.length)} row${rows.length === 1 ? '' : 's'}${more ? `, the first ${String(MOST_ROWS)} of more` : ''}`}`,
        ...(rows.length > 0 ? [columns.map(onLine).join(' | '), ...lines] : []),
        ...(moving ? ['the app wrote while it was copied: its last write may be missing'] : []),
      ].join('\n');
    });
  }
  const lines: string[] = [];
  for (const db of dbs) {
    reportProgress(`copying ${db}`);
    const tables = await withCopy(data, app, db, (file) => tablesOf(file));
    lines.push(
      // the note after the tables: a path read up to its colon stays the file's own
      `${onLine(db)}: ${tables.map((t) => `${onLine(t.name)} ${String(t.rows)} row${t.rows === 1 ? '' : 's'}`).join(', ') || 'no tables'}${systemStore(db) ? '; kept by the system' : ''}`,
    );
  }
  return lines.join('\n');
}

/**
 * An agent's write of one preference: the key's value written down first, put back at the session's end or by
 * `restore`; a removal asks the person first, and one of a value no write could put back is refused.
 */
async function writePref(
  ctx: ServerContext,
  s: Session,
  data: AppData,
  a: { app: string; path: string; key: string; value: Given | null },
) {
  const { name, had, typed } = await prefWrite(data, a);
  if (a.value === null && !had)
    return `${onLine(a.key)} is not in ${onLine(name)}: nothing to remove`;
  if (a.value === null && had && !settable(had.type))
    throw new ToolError(
      `${a.key} is a ${had.type}, which appdyno could not put back: the app removes it itself`,
      'INVALID_ARGUMENT',
    );
  if (a.value === null) await approve(ctx.policy, s, 'transfer_files prefs', a.app, a.key);
  const forget = writeDownPref(s, {
    app: a.app,
    name,
    key: a.key,
    ...(had && { was: { type: had.type, value: had.value } }),
  });
  await data.setPref(a.app, name, a.key, typed).catch((e: unknown) => {
    forget();
    throw e;
  });
  s.acted();
  s.forgetProcess();
  return `${await prefWritten(ctx.policy, data, a.app, name, a.key, typed)}; ${whenBack(s)}`;
}

export const dataOps = (ctx: ServerContext) => [
  definePart({
    name: 'app_data',
    input: z
      .object({
        action: z.enum(['list', 'prefs', 'sql']),
        app: z.string().max(200).optional(),
        path: z.string().max(1_000).optional(),
        key: z.string().max(500).optional(),
        // no length in the schema, where it would split the union: a long value is refused below
        value: z.union([z.string(), z.number(), z.boolean()]).nullable().optional(),
      })
      .strict(),
    // the app part's answer, of which this gives `done` alone: a program reads the tool's answer as before
    output: AppOut,
    annotations: DESTRUCTIVE,
    readsOnly: ({ action, key, value }) =>
      action !== 'prefs' || key === undefined || value === undefined,
    run: async ({ action, app, path = '', key, value }) => {
      if (typeof value === 'string' && value.length > LONGEST)
        throw new ToolError(`value is ${String(LONGEST)} characters at most`, 'INVALID_ARGUMENT');
      const s = await ctx.session();
      const data = dataOf(s);
      const pkg = await appFor(ctx.policy, s, app);
      const done = (t: string) => reply(t, { done: t });
      if (action === 'list') return done(await listOf(data, pkg, path, value ?? null));
      if (action === 'sql') return done(await sqlOf(ctx.policy, data, pkg, path, value ?? null));
      if (key !== undefined && value !== undefined)
        return done(await writePref(ctx, s, data, { app: pkg, path, key, value }));
      if (value !== undefined)
        throw new ToolError('prefs sets a value by its key: give key', 'INVALID_ARGUMENT');
      const { files, unread } = await data.prefs(pkg, path || undefined);
      // one key: the files that hold it, and that key alone in each
      const shown = key
        ? files
            .map((f) => ({ ...f, prefs: f.prefs.filter((p) => p.key === key) }))
            .filter((f) => f.prefs.length > 0)
        : files;
      if (key && shown.length === 0) return done(`${key} is in no preferences file of ${pkg}`);
      const lines = prefsText(ctx.policy, shown, key ? [] : unread);
      const groups = key || path ? [] : await groupsLine(data, pkg);
      return done([lines.join('\n') || `${pkg} has no preferences file`, ...groups].join('\n'));
    },
  }),
];
