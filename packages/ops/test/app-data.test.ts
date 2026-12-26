import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { AppData, Pref, PrefsFile } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { databasesOf, queryOf, tablesOf } from '../src/data-sqlite.js';
import { prefsFileFor, prefsText, redactData, typedValue } from '../src/data-prefs.js';
import { treeLines, treeOf } from '../src/data-tree.js';
import { DEFAULT_POLICY } from '../src/index.js';
import { connect } from './driving/shared.js';

const policy = DEFAULT_POLICY;
const hasSqlite = (() => {
  try {
    execFileSync('sqlite3', ['-version']);
    return true;
  } catch {
    return false;
  }
})();

/** An app's data as a driver gives it: a folder of this Mac's for its files, and its preferences kept here. */
class Data implements AppData {
  readonly top = mkdtempSync(join(tmpdir(), 'appdyno-data-test-'));
  files_: PrefsFile[] = [
    {
      name: 'settings',
      prefs: [
        { key: 'greeting', type: 'string', value: 'hello' },
        { key: 'launches', type: 'int', value: '3' },
        { key: 'auth_token', type: 'string', value: 'fixture-not-a-secret' },
      ],
    },
  ];
  writes: string[] = [];
  inGroups: string[] = [];

  groups(app: string) {
    return Promise.resolve(app.startsWith('group.') ? [] : this.inGroups);
  }

  files(_app: string, path: string) {
    const out: { path: string; size: number; folder?: true }[] = [];
    const walk = (rel: string) => {
      for (const name of execFileSync('ls', [join(this.top, rel)], { encoding: 'utf8' })
        .split('\n')
        .filter(Boolean)) {
        const p = rel ? `${rel}/${name}` : name;
        const st = statSync(join(this.top, p));
        out.push(
          st.isDirectory() ? { path: p, size: 0, folder: true } : { path: p, size: st.size },
        );
        if (st.isDirectory()) walk(p);
      }
    };
    walk(path);
    return Promise.resolve(out);
  }

  copyOut(_app: string, paths: string[], to: string) {
    for (const p of paths) {
      mkdirSync(dirname(join(to, p)), { recursive: true });
      cpSync(join(this.top, p), join(to, p));
    }
    return Promise.resolve();
  }

  copyIn(_app: string, from: string, path: string) {
    cpSync(from, join(this.top, path));
    return Promise.resolve();
  }

  prefs(_app: string, name?: string) {
    return Promise.resolve({
      files: structuredClone(this.files_.filter((f) => !name || f.name === name)),
      unread: ['files/datastore/a.preferences_pb: DataStore, which only the app reads'],
    });
  }

  setPref(_app: string, name: string, key: string, value?: Omit<Pref, 'key'>) {
    this.writes.push(`${name} ${key} ${value ? `${value.type} ${value.value}` : 'removed'}`);
    const file = this.files_.find((f) => f.name === name);
    if (!file) throw new Error(`no ${name}`);
    file.prefs = file.prefs.filter((p) => p.key !== key);
    if (value) file.prefs.push({ key, ...value });
    return Promise.resolve();
  }

  write(path: string, text: string) {
    mkdirSync(dirname(join(this.top, path)), { recursive: true });
    writeFileSync(join(this.top, path), text);
  }
}

describe("an app's files", () => {
  it('is a tree under its path, each folder the size of what it holds, cut at the depth asked', () => {
    const entries = [
      { path: 'Documents', size: 0, folder: true as const },
      { path: 'Documents/notes.json', size: 2048 },
      { path: 'Library', size: 0, folder: true as const },
      { path: 'Library/Caches', size: 0, folder: true as const },
      { path: 'Library/Caches/a', size: 1024 * 1024 },
      { path: 'Library/Caches/b', size: 10 },
      { path: 'tmp', size: 0, folder: true as const },
    ];
    const top = treeOf(entries, '');
    expect([top.size, top.files]).toEqual([2048 + 1024 * 1024 + 10, 3]);
    expect(treeLines(top, 2)).toEqual([
      'Documents/ 2.0 KB',
      '  notes.json 2.0 KB',
      'Library/ 1.0 MB',
      '  Caches/ 1.0 MB, 2 files',
      'tmp/ 0 B',
    ]);
    expect(treeLines(treeOf(entries, 'Library'), 1)).toEqual(['Caches/ 1.0 MB, 2 files']);
    expect(treeLines(top, 3, 2)).toEqual([
      'Documents/ 2.0 KB',
      '  notes.json 2.0 KB',
      '2 more: a path narrows the list',
    ]);
  });
});

describe("an app's databases", () => {
  it('lists its own first, then the ones the system keeps for it: the URL cache, cookies, TipKit', () => {
    const paths = [
      'Library/Caches/dev.app/Cache.db',
      'Library/Application Support/.tipkit/tips-store.db',
      'Documents/notes.sqlite',
      'Library/HTTPStorages/dev.app/httpstorages.sqlite',
      // a database of the app's own by the URL cache's name, where the app put it
      'Documents/Cache.db',
      'Library/Application Support/Model.store',
    ];
    expect(databasesOf(paths.map((path) => ({ path, size: 1 })))).toEqual([
      'Documents/notes.sqlite',
      'Documents/Cache.db',
      'Library/Application Support/Model.store',
      'Library/Caches/dev.app/Cache.db',
      'Library/Application Support/.tipkit/tips-store.db',
      'Library/HTTPStorages/dev.app/httpstorages.sqlite',
    ]);
  });
});

describe('preferences', () => {
  it("writes a value as the key's own type, else as JSON gives it, and refuses one that does not fit", () => {
    expect(typedValue('n', 5, undefined, false)).toEqual({ type: 'int', value: '5' });
    expect(typedValue('n', 2 ** 40, undefined, true)).toEqual({
      type: 'long',
      value: String(2 ** 40),
    });
    expect(typedValue('n', 0.5, undefined, false)).toEqual({ type: 'float', value: '0.5' });
    expect(typedValue('n', true, undefined, false)).toEqual({ type: 'bool', value: 'true' });
    expect(typedValue('n', '7', 'int', true)).toEqual({ type: 'int', value: '7' });
    expect(typedValue('n', 7, 'string', true)).toEqual({ type: 'string', value: '7' });
    expect(() => typedValue('n', 'seven', 'int', true)).toThrow('n is a int, and seven is none');
    expect(() => typedValue('n', 2 ** 40, 'int', true)).toThrow('is none');
    expect(() => typedValue('when', 'x', 'date', false)).toThrow('which the app sets itself');
  });

  it('hides what looks like a secret by its key or its shape, and says how many', () => {
    const lines = prefsText(
      policy,
      [
        {
          name: 'settings',
          prefs: [
            { key: 'greeting', type: 'string', value: 'hello' },
            { key: 'auth_token', type: 'string', value: 'abc' },
            { key: 'userPassword', type: 'string', value: 'hunter2' },
            { key: 'header', type: 'string', value: 'Bearer abcdefghijklmnop' },
            { key: 'count', type: 'int', value: '3' },
          ],
        },
      ],
      ['files/datastore/a.preferences_pb: DataStore, which only the app reads'],
    );
    expect(lines).toEqual([
      'settings:',
      '  greeting (string): hello',
      '  auth_token (string): •••',
      '  userPassword (string): •••',
      '  header (string): •••',
      '  count (int): 3',
      "3 hidden as secrets (•••): a person sees them in the Mac app's Data pane",
      'not read: files/datastore/a.preferences_pb: DataStore, which only the app reads',
    ]);
  });

  it('shows a data value that is UTF-8 text as its text, hides a secret it holds, and keeps base64 for bytes', () => {
    const b64 = (s: string | Buffer) => Buffer.from(s).toString('base64');
    const lines = prefsText(
      policy,
      [
        {
          name: 'dev.app',
          prefs: [
            { key: 'seen-intro', type: 'data', value: b64('true') },
            { key: 'last-state', type: 'data', value: b64('{"count":4,"ready":false}') },
            { key: 'note', type: 'data', value: b64('Gölge ağacı') },
            { key: 'header', type: 'data', value: b64('Bearer abcdefghijklmnop') },
            { key: 'icon', type: 'data', value: b64(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1])) },
          ],
        },
      ],
      [],
    );
    expect(lines).toEqual([
      'dev.app:',
      '  seen-intro (data, as text): true',
      '  last-state (data, as text): {"count":4,"ready":false}',
      '  note (data, as text): Gölge ağacı',
      '  header (data, as text): •••',
      `  icon (data): ${b64(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1]))}`,
      "1 hidden as secrets (•••): a person sees them in the Mac app's Data pane",
    ]);
  });

  it('hides in a file shown whole what its key names as a secret, in a plist and in SharedPreferences alike', () => {
    const plist =
      '<dict>\n\t<key>auth_token</key>\n\t<string>abc</string>\n\t<key>greeting</key>\n\t<string>hello</string>\n</dict>';
    expect(redactData(policy, plist)).toBe(
      '<dict>\n\t<key>auth_token</key>\n\t<string>•••</string>\n\t<key>greeting</key>\n\t<string>hello</string>\n</dict>',
    );
    const xml =
      '<map>\n    <string name="session_id">s1</string>\n    <int name="pin" value="1234" />\n    <null name="secret" />\n    <int name="count" value="3" />\n</map>';
    expect(redactData(policy, xml)).toBe(
      '<map>\n    <string name="session_id">•••</string>\n    <int name="pin" value="•••" />\n    <null name="secret" />\n    <int name="count" value="3" />\n</map>',
    );
    expect(redactData(policy, '{"refresh_token": "r1", "a": 1}')).toBe(
      '{"refresh_token": "•••", "a": 1}',
    );
  });

  it('writes to the file named, the one that holds the key, the app’s own domain, or the only one', () => {
    const two: PrefsFile[] = [
      { name: 'a', prefs: [{ key: 'k', type: 'string', value: '' }] },
      { name: 'b', prefs: [] },
    ];
    expect(prefsFileFor(two, 'k', '')).toBe('a');
    expect(prefsFileFor(two, 'new', 'b')).toBe('b');
    expect(prefsFileFor(two, 'new', '', 'dev.app')).toBe('dev.app');
    expect(prefsFileFor([{ name: 'only', prefs: [] }], 'new', '')).toBe('only');
    expect(() => prefsFileFor(two, 'new', '')).toThrow('new is in no file: path names one of a, b');
  });
});

describe.skipIf(!hasSqlite)("an app's database, on a copy", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-sql-test-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  /** A database whose table and row are in its write-ahead log alone, as a running app leaves one. */
  const walDb = () => {
    const db = join(dir, 'a.db');
    const make = `PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0; CREATE TABLE notes (id INTEGER, session_token TEXT); INSERT INTO notes VALUES (1, 'x');`;
    // copied while the shell holds it open: its close folds the log into the file
    const keep = `.shell cp ${db} ${dir}/kept && cp ${db}-wal ${dir}/kept-wal`;
    execFileSync('sqlite3', [db], { input: `${make}\n${keep}\n` });
    cpSync(join(dir, 'kept'), db);
    cpSync(join(dir, 'kept-wal'), `${db}-wal`);
    return db;
  };

  it('reads a row the log alone holds, and counts each table', async () => {
    const db = walDb();
    expect(await tablesOf(db)).toEqual([{ name: 'notes', rows: 1 }]);
    expect(await queryOf(db, 'SELECT * FROM notes;')).toEqual({
      rows: [{ id: 1, session_token: 'x' }],
      more: false,
    });
  });

  it('runs one statement that reads, and refuses a write, a second statement and what reaches other files', async () => {
    const db = walDb();
    for (const q of [
      'DELETE FROM notes',
      'SELECT 1; DROP TABLE notes',
      "SELECT writefile('/tmp/appdyno-x', 'y')",
      "SELECT readfile('/etc/hosts')",
      "ATTACH 'b.db' AS b",
      "VACUUM INTO 'v.db'",
      '.shell echo hi',
    ])
      await expect(queryOf(db, q), q).rejects.toThrow();
    expect(await queryOf(db, 'SELECT id FROM notes -- the last')).toEqual({
      rows: [{ id: 1 }],
      more: false,
    });
    expect(
      (
        await queryOf(
          db,
          'WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n LIMIT 80) SELECT i FROM n',
        )
      ).rows,
    ).toHaveLength(50);
  });
});

describe('transfer_files on an app’s data', () => {
  const opened = async () => {
    const data = new Data();
    const device = new FakeDevice();
    Object.assign(device.apps, { data });
    device.terminate = () => Promise.resolve();
    return { data, ...(await connect(device, { policy: { allowDataLoss: 'virtual' } })) };
  };
  afterEach(() => vi.unstubAllEnvs());

  it('lists, reads hidden, and writes down a write that restore puts back', async () => {
    const { data, call } = await opened();
    data.write('Documents/notes.json', '{"a":1}');
    expect((await call('transfer_files', { action: 'list' })).text).toBe(
      'dev.app: 7 B in 1 file\nDocuments/ 7 B\n  notes.json 7 B',
    );
    const read = await call('transfer_files', { action: 'prefs' });
    expect(read.text).toContain('auth_token (string): •••');
    expect(read.text).toContain('1 hidden as secrets');
    expect(read.text).not.toContain('fixture-not-a-secret');
    const set = await call('transfer_files', { action: 'prefs', key: 'greeting', value: 'hi' });
    expect(set.text).toMatch(
      /^set greeting \(string\) in settings: reads hi, with dev.app stopped; /,
    );
    await call('transfer_files', { action: 'prefs', key: 'fresh', value: 2 });
    expect((await call('set_device', { name: 'restore' })).text).toBe(
      'put back fresh of dev.app removed, greeting of dev.app',
    );
    expect(data.writes).toEqual([
      'settings greeting string hi',
      'settings fresh int 2',
      'settings fresh removed',
      'settings greeting string hello',
    ]);
  });

  it('names the App Groups the app is in at the top of its files and with all its preferences', async () => {
    const { data, call } = await opened();
    data.write('Documents/notes.json', '{"a":1}');
    data.inGroups = ['group.dev.example.shop'];
    const named = 'App Groups: group.dev.example.shop; app with one reads its data';
    expect((await call('transfer_files', { action: 'list' })).text).toBe(
      `dev.app: 7 B in 1 file\nDocuments/ 7 B\n  notes.json 7 B\n${named}`,
    );
    expect((await call('transfer_files', { action: 'prefs' })).text.split('\n').at(-1)).toBe(named);
    // not of one folder, one key or the group itself
    expect(
      (await call('transfer_files', { action: 'list', path: 'Documents' })).text,
    ).not.toContain('App Groups');
    expect((await call('transfer_files', { action: 'prefs', key: 'greeting' })).text).not.toContain(
      'App Groups',
    );
    expect(
      (await call('transfer_files', { action: 'list', app: 'group.dev.example.shop' })).text,
    ).not.toContain('App Groups');
  });

  it('removes a key, as the person allowed, and puts it back at the end of the session', async () => {
    const { data, call, ctx } = await opened();
    const gone = await call('transfer_files', { action: 'prefs', key: 'launches', value: null });
    expect(gone.text).toMatch(/^removed launches from settings: is gone/);
    expect(await ctx.end()).toEqual([]);
    expect(data.writes.at(-1)).toBe('settings launches int 3');
    ctx.close();
  });

  it('refuses to remove what no write could put back, as a date or a set the app wrote', async () => {
    const { data, call } = await opened();
    data.files_[0]?.prefs.push({
      key: 'installed_at',
      type: 'date',
      value: '2023-11-14T22:13:20Z',
    });
    const gone = await call('transfer_files', {
      action: 'prefs',
      key: 'installed_at',
      value: null,
    });
    expect(gone.text).toBe(
      'INVALID_ARGUMENT: installed_at is a date, which appdyno could not put back: the app removes it itself',
    );
    expect(data.writes).toEqual([]);
  });

  it('leaves nothing written down where the device refuses the write, as an iPhone does', async () => {
    const { data, call } = await opened();
    data.setPref = () => Promise.reject(new DeviceError('UNSUPPORTED', 'read, never written'));
    const set = await call('transfer_files', { action: 'prefs', key: 'greeting', value: 'hi' });
    expect(set.text).toBe('UNSUPPORTED: read, never written');
    expect((await call('set_device', { name: 'restore' })).text).toBe('nothing was changed');
  });

  it('refuses where the device opens no data, and a depth past the deepest', async () => {
    // a device of no such kind has no data at all, where the fake answers every name
    const bare = Object.assign(new FakeDevice(), {
      apps: { opener: () => Promise.resolve(undefined) },
    });
    const { call } = await connect(bare);
    expect((await call('transfer_files', { action: 'list' })).text).toMatch(
      /^UNSUPPORTED: this device opens no app's data/,
    );
    const { call: other } = await opened();
    expect((await other('transfer_files', { action: 'list', value: 11 })).text).toBe(
      'INVALID_ARGUMENT: list takes value: a depth from 1 to 10',
    );
  });
  it.skipIf(!hasSqlite)(
    'reads a database that is a file of the app, and no link to one of this Mac',
    async () => {
      const { data, call } = await opened();
      // a database of this Mac's, as a person's own app keeps one, outside the app's data
      const mine = join(mkdtempSync(join(tmpdir(), 'appdyno-sql-mac-')), 'mine.db');
      const make = "CREATE TABLE keys (v TEXT); INSERT INTO keys VALUES ('of-this-mac');";
      execFileSync('sqlite3', [mine], { input: make });
      data.write('Documents/own.db', '');
      execFileSync('sqlite3', [join(data.top, 'Documents/own.db')], { input: make });
      const query = { action: 'sql', value: 'SELECT v FROM keys' };
      expect((await call('transfer_files', { ...query, path: 'Documents/own.db' })).text).toBe(
        'Documents/own.db: 1 row\nv\nof-this-mac',
      );
      // the tables of each, the system's after the app's own, said so after its tables: the path stays the file's own
      data.write('Library/Caches/dev.app/Cache.db', '');
      execFileSync('sqlite3', [join(data.top, 'Library/Caches/dev.app/Cache.db')], { input: make });
      expect((await call('transfer_files', { action: 'sql' })).text).toBe(
        'Documents/own.db: keys 1 row\nLibrary/Caches/dev.app/Cache.db: keys 1 row; kept by the system',
      );
      symlinkSync(mine, join(data.top, 'Documents/a.db'));
      const linked = await call('transfer_files', { ...query, path: 'Documents/a.db' });
      expect(linked.text).toBe(
        "INVALID_ARGUMENT: Documents/a.db is no file of the app's data but a link or a folder: only a file is read",
      );
    },
  );
});
