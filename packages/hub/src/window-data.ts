import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import {
  dataPath,
  run,
  safeName,
  type AppData,
  type DataEntry,
  type Device,
  type ViewerControl,
  type WindowControl,
} from '@appdyno/core';
import {
  checkApp,
  databasesOf,
  hiddenPref,
  prefWrite,
  prefWritten,
  queryOf,
  redactData,
  sizeText,
  tablesOf,
  treeOf,
  withCopy,
  type Policy,
} from '@appdyno/ops';
import { frontApp, stamp, type WindowSession } from './controls.js';

/** What the pane is told in a person's words, which the window has in its own language too. */
export const DATA_SAY = {
  none: 'Open an app of yours to see its data',
  reading: 'Reading the data of %@',
  copying: 'Copying %@',
  pulled: 'Copied to the Desktop',
  pushed: 'Put %@ in %@',
  binary: 'No text or picture to show: %@',
  unsupported: "This device opens no app's data",
};

/** What a preview shows of a text, its first bytes: past them the file itself is what to read. */
const PREVIEW_BYTES = 64 * 1024;
/** The entries the tree is told: past them it says how many more there are. */
const MOST_ENTRIES = 2_000;
const PICTURE = /\.(png|jpe?g|gif|heic|webp|tiff?|bmp)$/i;
const DATABASE = /\.(db|sqlite3?|store)$/i;

const said = (words: string, ...values: string[]) =>
  values.reduce((s, v) => s.replace('%@', v), words);

/** Each file and folder as the tree shows it, folders first, a folder with what its files come to, sizes as an agent reads them. */
function treeRows(entries: DataEntry[]) {
  const rows: Record<string, unknown>[] = [];
  const walk = (node: ReturnType<typeof treeOf>, at: string) => {
    for (const kid of [...node.kids.values()].sort(
      (a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name),
    )) {
      const path = at ? `${at}/${kid.name}` : kid.name;
      rows.push({
        path,
        size: sizeText(kid.size),
        ...(kid.folder && { folder: true, files: kid.files }),
      });
      if (kid.folder) walk(kid, path);
    }
  };
  walk(treeOf(entries, ''), '');
  return rows;
}

/**
 * A window's Data pane: the files, preferences and databases of the app it shows, the app in front where it is a
 * person's own, read as `transfer_files` reads them and hidden as an agent is given them until the person asks for
 * real values, which the window holds while the pane shows and never keeps. A person's edit is theirs: made here, past
 * the pane's own question for a removal, and never written down to be put back. What is opened, pulled or pushed goes
 * through a folder of this user's alone.
 */
export function windowData(
  device: Device,
  policy: Policy,
  session: () => Pick<WindowSession, 'tell'>,
) {
  /** The app the pane shows: chosen as it shows, and kept while that app stops for a write. */
  let app: string | undefined;
  let real = false;
  const folder = mkdtempSync(join(tmpdir(), `appdyno-data-${safeName(device.serial)}-`));
  const tell = (m: Record<string, unknown>) => {
    session().tell({ op: 'answer', name: 'data', ...m });
  };
  const shown = (key: string, value: string) =>
    real || !hiddenPref(policy, key, value) ? value : '•••';

  const data = (): AppData => {
    const own = device.apps.data;
    if (!own) throw new Error(DATA_SAY.unsupported);
    return own;
  };

  /** The app in front where it is a person's own, else the one shown before. */
  const choose = async () => {
    const front = await frontApp(device).catch(() => undefined);
    if (front?.mine && front.app) app = checkApp(policy, front.app);
    if (!app) throw new Error(DATA_SAY.none);
    return app;
  };

  const files = async (pkg: string) => {
    const rows = treeRows(await data().files(pkg, ''));
    tell({
      part: 'files',
      app: pkg,
      entries: rows.slice(0, MOST_ENTRIES),
      ...(rows.length > MOST_ENTRIES && { more: rows.length - MOST_ENTRIES }),
      reveal: device.virtual && data().local !== undefined,
    });
  };

  const prefs = async (pkg: string) => {
    const read = await data().prefs(pkg);
    let hidden = 0;
    const listed = read.files.map((f) => ({
      name: f.name,
      prefs: f.prefs.map((p) => {
        const value = shown(p.key, p.value);
        if (value !== p.value) hidden++;
        return { ...p, value };
      }),
    }));
    tell({ part: 'prefs', app: pkg, files: listed, unread: read.unread, hidden });
  };

  const sql = async (pkg: string) => {
    const own = data();
    const databases = [];
    for (const path of databasesOf(await own.files(pkg, ''))) {
      tell({ line: said(DATA_SAY.copying, basename(path)) });
      databases.push({ path, tables: await withCopy(own, pkg, path, (file) => tablesOf(file)) });
    }
    tell({ part: 'sql', app: pkg, databases });
  };

  const PARTS: Record<string, (pkg: string) => Promise<void>> = { files, prefs, sql };

  const read = async (part: string) => {
    const pkg = await choose();
    tell({ line: said(DATA_SAY.reading, pkg) });
    await (PARTS[part] ?? files)(pkg);
  };

  /** A file's preview: a picture by its path, a database by its tables, a plist as XML, text cut and hidden. */
  const open = async (path: string) => {
    const pkg = await choose();
    const at = mkdtempSync(join(folder, 'open-'));
    await data().copyOut(pkg, [dataPath(path)], at);
    const file = join(at, dataPath(path));
    const size = sizeText(statSync(file).size);
    if (PICTURE.test(path)) {
      tell({ opened: path, picture: file, size });
      return;
    }
    const tables = DATABASE.test(path) ? await tablesOf(file).catch(() => undefined) : undefined;
    if (tables) {
      tell({ opened: path, tables, size });
      return;
    }
    const bytes = path.endsWith('.plist')
      ? Buffer.from((await run('plutil', ['-convert', 'xml1', '-o', '-', file])).stdout)
      : readFileSync(file);
    const head = bytes.subarray(0, PREVIEW_BYTES);
    // a text has no zero byte
    if (head.includes(0)) {
      tell({ opened: path, none: said(DATA_SAY.binary, path), size });
      return;
    }
    const text = head.toString('utf8');
    const cut = bytes.length > PREVIEW_BYTES;
    tell({ opened: path, text: real ? text : redactData(policy, text), size, ...(cut && { cut }) });
  };

  /** A query's first rows, or a table's by one, each cell hidden by its column or its shape unless real values show. */
  const rows = async (path: string, query: string, table?: string) => {
    const pkg = await choose();
    const got = await withCopy(data(), pkg, dataPath(path), (file) => queryOf(file, query));
    const columns = Object.keys(got.rows[0] ?? {});
    const cells = got.rows.map((r) =>
      columns.map((c) => {
        const v = r[c];
        return shown(c, typeof v === 'string' ? v : JSON.stringify(v));
      }),
    );
    tell({ table: { path, ...(table && { name: table }) }, columns, rows: cells, more: got.more });
  };

  /** A person's edit, set here: what a removal asks of them they answered in the pane, and nothing is put back. */
  const set = async (m: ViewerControl<'dataSet'>) => {
    const pkg = await choose();
    const own = data();
    const value = m.value ?? null;
    const w = await prefWrite(own, { app: pkg, path: m.file, key: m.key, value });
    await own.setPref(pkg, w.name, m.key, w.typed);
    tell({ ok: true, text: await prefWritten(policy, own, pkg, w.name, m.key, w.typed) });
    await prefs(pkg);
  };

  /** What the pane chose, or the whole data where it chose none, into a new folder on the Desktop. */
  const pull = async (path: string | undefined) => {
    const pkg = await choose();
    const to = join(homedir(), 'Desktop', `${pkg} ${stamp()}`);
    mkdirSync(to, { recursive: true, mode: 0o700 });
    if (path) await data().copyOut(pkg, [dataPath(path)], to);
    else await device.apps.downloadData(pkg, to);
    tell({ ok: true, text: DATA_SAY.pulled, pulled: to });
  };

  const push = async (m: ViewerControl<'dataPush'>) => {
    const pkg = await choose();
    const to = dataPath(m.folder ? `${m.folder}/${basename(m.file)}` : basename(m.file));
    await data().copyIn(pkg, m.file, to);
    tell({ ok: true, text: said(DATA_SAY.pushed, basename(m.file), m.folder || pkg) });
    await files(pkg);
  };

  const reveal = async () => {
    const local = await data().local?.(await choose());
    if (local) tell({ reveal: local });
  };

  const controls: Record<string, (m: WindowControl) => Promise<void>> = {
    dataRead: (m) => read((m as ViewerControl<'dataRead'>).part),
    dataOpen: (m) => open((m as ViewerControl<'dataOpen'>).path),
    dataTable: (m) => {
      const { path, table } = m as ViewerControl<'dataTable'>;
      return rows(path, `SELECT * FROM "${table.replaceAll('"', '""')}"`, table);
    },
    dataQuery: (m) => {
      const { path, query } = m as ViewerControl<'dataQuery'>;
      return rows(path, query);
    },
    dataReal: (m) => {
      real = (m as ViewerControl<'dataReal'>).on;
      return Promise.resolve();
    },
    dataSet: (m) => set(m as ViewerControl<'dataSet'>),
    dataPull: (m) => pull((m as ViewerControl<'dataPull'>).path),
    dataPush: (m) => push(m as ViewerControl<'dataPush'>),
    dataReveal: reveal,
  };

  return {
    /** The pane shows, or a control of it; false: the message is another's. */
    onWindow(m: WindowControl): boolean {
      const watched = m.op === 'paneWatch' && m.pane === 'data';
      const act = m.op === 'control' ? controls[m.name] : undefined;
      if (!watched && !act) return false;
      // real values are held while the pane shows, and go as it hides
      if (watched && !m.on) real = false;
      const done = watched ? (m.on ? read('files') : Promise.resolve()) : act?.(m);
      void done?.catch((e: unknown) => {
        tell({ ok: false, text: e instanceof Error ? e.message : String(e) });
      });
      return true;
    },

    /** The window closed: what it copied here goes with it. */
    end() {
      rmSync(folder, { recursive: true, force: true });
    },
  };
}
