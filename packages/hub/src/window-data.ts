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
  type PrefsFile,
  type Screen,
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
  systemStore,
  tablesOf,
  treeOf,
  withCopy,
  type Policy,
} from '@appdyno/ops';
import { DeviceError } from '@appdyno/protocol';
import { frontApp, stamp, type WindowSession } from './controls.js';
import { appGroups, pullTo, SYSTEM_ENTRY } from './window-data-groups.js';
import { openedIn } from './window-data-open.js';
import { settledScreens } from './screen-settled.js';

/** What the pane is told in a person's words, which the window has in its own language too. */
export const DATA_SAY = {
  none: 'Open an app of yours to see its data',
  reading: 'Reading the data of %@',
  copying: 'Copying %@',
  pulled: 'Copied to the Desktop',
  pushed: 'Put %@ in %@',
  binary: 'No text or picture to show: %@',
  big: '%@ is too big to show here: Save copies it to the Desktop',
  unsupported: "This device opens no app's data",
  moved: "Another app's data is shown now: read it again before a change",
  recording: 'A change stops the app: stop the recording first',
  measuring: 'Not changed while a measure runs',
};

/** What a preview shows of a text, its first bytes: past them the file itself is what to read. */
const PREVIEW_BYTES = 64 * 1024;
/** A file past this is not copied here to be shown. */
const PREVIEW_MOST = 32 * 1024 * 1024;
/** A value as the pane lists it: past this it is cut, as an agent's read cuts it. */
const VALUE_CHARS = 200;
const cut = (v: string) => (v.length > VALUE_CHARS ? `${v.slice(0, VALUE_CHARS)}…` : v);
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

/** The Data pane's read of a part, of the app's own container or of one of its App Groups. */
type Read = ViewerControl<'dataRead'>;

/** The name of the app in front, as the device gives it. */
const nameOf = (front: { app?: string; apps: { id: string; name?: string }[] }) =>
  front.apps.find((a) => a.id === front.app)?.name;

/** Each database of the app with its tables, each copied here to be read; `copying` is told which, as it goes. */
async function databasesRead(own: AppData, pkg: string, copying?: (name: string) => void) {
  const databases = [];
  for (const path of databasesOf(await own.files(pkg, ''))) {
    copying?.(basename(path));
    const tables = await withCopy(own, pkg, path, (file) => tablesOf(file));
    databases.push({ path, ...(systemStore(path) && { system: true }), tables });
  }
  return databases;
}

/**
 * Each file's preferences as the pane lists them, each value as `shown` gives it, `partial` where that is not the app's
 * own whole, which no edit may start from; and how many it hid.
 */
function shownPrefs(files: PrefsFile[], shown: (key: string, value: string) => string) {
  let hidden = 0;
  const listed = files.map((f) => ({
    name: f.name,
    prefs: f.prefs.map((p) => {
      const value = shown(p.key, p.value);
      if (value === '•••') hidden++;
      return { ...p, value, ...(value !== p.value && { partial: true }) };
    }),
  }));
  return { files: listed, hidden };
}

/** What a copied file shows as: a picture by its path, a database by its tables, a plist as XML, text cut and hidden. */
async function previewOf(file: string, path: string, hide: (text: string) => string) {
  if (PICTURE.test(path)) return { picture: file };
  const tables = DATABASE.test(path) ? await tablesOf(file).catch(() => undefined) : undefined;
  if (tables) return { tables };
  const bytes = path.endsWith('.plist')
    ? Buffer.from((await run('plutil', ['-convert', 'xml1', '-o', '-', file])).stdout)
    : readFileSync(file);
  const head = bytes.subarray(0, PREVIEW_BYTES);
  // a text has no zero byte
  if (head.includes(0)) return { none: said(DATA_SAY.binary, path) };
  return { text: hide(head.toString('utf8')), ...(bytes.length > PREVIEW_BYTES && { cut: true }) };
}

/** A file's preview, copied into `at`, a folder of its own: none of a file too big to show. */
async function previewFile(
  own: AppData,
  pkg: string,
  path: string,
  at: string,
  hide: (text: string) => string,
) {
  // read from its folder, as a device lists a folder's files; a size it cannot read holds nothing back
  const folderOf = dataPath(path).split('/').slice(0, -1).join('/');
  const listed = (await own.files(pkg, folderOf).catch(() => [])).find(
    (e) => e.path === dataPath(path),
  );
  if (listed && listed.size > PREVIEW_MOST)
    return { opened: path, none: said(DATA_SAY.big, path), size: sizeText(listed.size) };
  mkdirSync(at, { mode: 0o700 });
  await own.copyOut(pkg, [dataPath(path)], at);
  const file = join(at, dataPath(path));
  return {
    opened: path,
    size: sizeText(statSync(file).size),
    ...(await previewOf(file, path, hide)),
  };
}

/** A query's rows as the pane lists them, each cell as `shown` gives it by its column. */
function cellsOf(rows: Record<string, unknown>[], shown: (key: string, value: string) => string) {
  const columns = Object.keys(rows[0] ?? {});
  const cells = rows.map((r) =>
    columns.map((c) => {
      const v = r[c];
      return shown(c, typeof v === 'string' ? v : JSON.stringify(v));
    }),
  );
  return { columns, rows: cells };
}

/**
 * Each part's teller, which tells a quiet read nothing where it found what that part last told; `forget`: the window was
 * told something else since, which each part's next read draws over.
 */
function partTeller(tell: (m: Record<string, unknown>) => void, quiet: () => boolean) {
  const told = new Map<unknown, string>();
  const teller = (m: Record<string, unknown>) => {
    const said = JSON.stringify(m);
    const same = told.get(m.part) === said;
    told.set(m.part, said);
    if (!(quiet() && same)) tell(m);
  };
  return Object.assign(teller, { forget: () => told.clear() });
}

/** Tells what the pane last asked to see, or why not: what it asked before, come later, would stand in its place. */
function lastAsked(tell: (m: Record<string, unknown>) => void, refused: (e: unknown) => void) {
  let asked = 0;
  return async (work: Promise<Record<string, unknown>>) => {
    const mine = ++asked;
    try {
      const m = await work;
      if (mine === asked) tell(m);
    } catch (e) {
      if (mine === asked) refused(e);
    }
  };
}

/**
 * A part read, or, where Android lets no shell into the app's data (a build not debuggable), the pane told it is shut:
 * the window says so in a person's words and shows nothing it could not use. The tool's own answer says it as it was.
 */
async function readOrShut(
  read: Promise<void>,
  tellPart: ReturnType<typeof partTeller>,
  owner: Record<string, unknown>,
) {
  try {
    await read;
  } catch (e) {
    // of the reads this pane makes, only Android's refuses so: a build that is not debuggable lets no shell in
    if (!(e instanceof DeviceError && e.code === 'UNSUPPORTED')) throw e;
    tellPart.forget();
    tellPart({ part: 'closed', ...owner });
  }
}

/**
 * Why something was not done. A part's own read says `unread` beside it: the pane tells that from the refusal of an act,
 * as real values it shows are then not hidden by any read.
 */
const refusal = (e: unknown) => ({ ok: false, text: e instanceof Error ? e.message : String(e) });

/** The apps' data as the device reads it, where it can. */
function dataOf(device: Device): AppData {
  const own = device.apps.data;
  if (!own) throw new Error(DATA_SAY.unsupported);
  return own;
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
  /**
   * An edit stops the app: a recording would not have it, and a measure's numbers would not be its own. `latest`: the
   * screen as the window's follower last read it, which reads while the pane shows.
   */
  o: { recording(): boolean; measuring(): boolean; latest?: () => Screen | undefined },
) {
  /** The app the pane shows: chosen as it shows, and kept while that app stops for a write; and its name, if it has one. */
  let app: string | undefined, appName: string | undefined;
  const groups = appGroups(() => data());
  const owner = (pkg: string) => ({ app: pkg, ...(appName && { appName }), ...groups.told() });
  let real = false;
  const folder = mkdtempSync(join(tmpdir(), `appdyno-data-${safeName(device.serial)}-`));
  const tell = (m: Record<string, unknown>) => {
    session().tell({ op: 'answer', name: 'data', ...m });
  };
  /** What each part last told, to tell no read by itself that found the same: a folder open or a row chosen stays. */
  let quietNow = false;
  const tellPart = partTeller(tell, () => quietNow);
  const shown = (key: string, value: string) =>
    real || !hiddenPref(policy, key, value) ? cut(value) : '•••';

  const refused = (e: unknown) => tell(refusal(e));
  const unread = (e: unknown) => tell({ ...refusal(e), unread: true });

  const data = () => dataOf(device);

  /** The app in front where it is a person's own, else the one shown before, and the App Group asked for. */
  const choose = async (group?: string) => {
    const front = await frontApp(device).catch(() => undefined);
    if (front?.mine && front.app) {
      const now = checkApp(policy, front.app);
      // real values were asked for of the app shown then: another's stay hidden until they are asked for
      if (app && app !== now) real = false;
      [app, appName] = [now, nameOf(front)];
    }
    return app ? groups.follow(app, group).then(held) : held();
  };
  /** The app the pane shows, or its App Group: what it opens, sets or pushes is that one's, whatever is in front since. */
  const held = () => {
    if (!app) throw new Error(DATA_SAY.none);
    return Promise.resolve(groups.shown() ?? app);
  };
  /** The app a change is for, as the pane named it: one it no longer shows is refused, as its rows were another's. */
  const heldFor = async (named: string) => {
    const pkg = await held();
    if (named !== pkg) throw new Error(DATA_SAY.moved);
    return pkg;
  };

  const files = async (pkg: string) => {
    const rows = treeRows((await data().files(pkg, '')).filter((e) => !SYSTEM_ENTRY.test(e.path)));
    tellPart({
      part: 'files',
      ...owner(pkg),
      entries: rows.slice(0, MOST_ENTRIES),
      ...(rows.length > MOST_ENTRIES && { more: rows.length - MOST_ENTRIES }),
      reveal: device.virtual && data().local !== undefined,
    });
  };

  const prefs = async (pkg: string) => {
    const read = await data().prefs(pkg);
    tellPart({
      part: 'prefs',
      ...owner(pkg),
      ...shownPrefs(read.files, shown),
      unread: read.unread,
    });
  };

  const sql = async (pkg: string) => {
    const copying = (name: string) => quietNow || tell({ line: said(DATA_SAY.copying, name) });
    tellPart({ part: 'sql', ...owner(pkg), databases: await databasesRead(data(), pkg, copying) });
  };

  const PARTS: Record<string, (pkg: string) => Promise<void>> = { files, prefs, sql };

  /** The part the pane shows, read again as the screen changes: the app in front may be another, or have written. */
  let shownPart = 'files';
  let reading = false;
  /** `quiet`: a read the screen's change asked for, which leaves what the pane shows until it answers. */
  const read = async (part: string, quiet = false, group?: string) => {
    shownPart = part;
    screens.reading();
    reading = true;
    quietNow = quiet;
    try {
      const pkg = await choose(group);
      if (!quiet) tell({ line: said(DATA_SAY.reading, appName ?? pkg) });
      await readOrShut((PARTS[part] ?? files)(pkg), tellPart, owner(pkg));
    } finally {
      reading = false;
      quietNow = false;
    }
  };
  const screens = settledScreens(
    o.latest,
    () => void read(shownPart, true).catch(unread),
    () => reading || o.recording() || o.measuring(),
  );

  const latest = lastAsked(tell, refused);

  const opened = openedIn(folder);
  /** A file's preview: a picture by its path, a database by its tables, a plist as XML, text cut and hidden. */
  const open = async (path: string) => {
    const pkg = await held();
    const hide = (text: string) => (real ? text : redactData(policy, text));
    return opened((at) => previewFile(data(), pkg, path, at, hide));
  };

  /** A query's first rows, or a table's, each cell hidden by its column or its shape unless real values show. */
  const rows = async ({ path, query, table }: { path: string; query?: string; table?: string }) => {
    const pkg = await held();
    const statement = query ?? `SELECT * FROM "${(table ?? '').replaceAll('"', '""')}"`;
    const got = await withCopy(data(), pkg, dataPath(path), (file) => queryOf(file, statement));
    return {
      table: { path, ...(table && { name: table }) },
      ...cellsOf(got.rows, shown),
      more: got.more,
    };
  };

  /** A person's edit, set here: what a removal asks of them they answered in the pane, and nothing is put back. */
  const set = async (m: ViewerControl<'dataSet'>) => {
    if (o.recording() || o.measuring()) {
      tell({ ok: false, text: o.recording() ? DATA_SAY.recording : DATA_SAY.measuring });
      return;
    }
    const pkg = await heldFor(m.app);
    const own = data();
    const value = m.value ?? null;
    const w = await prefWrite(own, { app: pkg, path: m.file, key: m.key, value });
    await own.setPref(pkg, w.name, m.key, w.typed);
    tell({ ok: true, text: await prefWritten(policy, own, pkg, w.name, m.key, w.typed) });
    await prefs(pkg);
  };

  /** What the pane chose, or the whole data where it chose none, into a new folder on the Desktop. */
  const pull = async (path: string | undefined) => {
    const pkg = await held();
    const to = join(homedir(), 'Desktop', `${pkg} ${stamp()}`);
    mkdirSync(to, { recursive: true, mode: 0o700 });
    await pullTo(device, data(), pkg, to, path, groups.shown());
    tell({ ok: true, text: DATA_SAY.pulled, pulled: to });
  };

  const push = async (m: ViewerControl<'dataPush'>) => {
    const pkg = await heldFor(m.app);
    const to = dataPath(m.folder ? `${m.folder}/${basename(m.file)}` : basename(m.file));
    await data().copyIn(pkg, m.file, to);
    tell({ ok: true, text: said(DATA_SAY.pushed, basename(m.file), m.folder || pkg) });
    await files(pkg);
  };

  const reveal = async () => {
    const local = await data().local?.(await held());
    if (local) tell({ reveal: local });
  };

  const controls: Record<string, (m: WindowControl) => Promise<void>> = {
    dataRead: (m) => read((m as Read).part, false, (m as Read).group),
    dataOpen: (m) => latest(open((m as ViewerControl<'dataOpen'>).path)),
    dataTable: (m) => latest(rows(m as ViewerControl<'dataTable'>)),
    dataQuery: (m) => latest(rows(m as ViewerControl<'dataQuery'>)),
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
      if (watched) screens.on(m.on);
      const done = watched ? (m.on ? read('files') : Promise.resolve()) : act?.(m);
      void done?.catch(watched || (m.op === 'control' && m.name === 'dataRead') ? unread : refused);
      return true;
    },

    /** The window closed: what it copied here goes with it. */
    end() {
      screens.on(false);
      rmSync(folder, { recursive: true, force: true });
    },
  };
}
