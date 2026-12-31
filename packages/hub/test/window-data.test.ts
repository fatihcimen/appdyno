import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { onMac, pause, type AppData, type Pref, type PrefsFile, type Screen } from '@appdyno/core';
import { DEFAULT_POLICY } from '@appdyno/ops';
import { DeviceError } from '@appdyno/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { DATA_SAY, windowData } from '../src/window-data.js';
import { takeBack } from '../src/window-undo.js';

/** An app's data in a folder of this test's, its preferences kept here, as a simulator's driver has it. */
class Data implements AppData {
  constructor(readonly top: string) {}
  prefsNow: PrefsFile[] = [
    {
      name: 'dev.app',
      prefs: [
        { key: 'greeting', type: 'string', value: 'hello' },
        { key: 'auth_token', type: 'string', value: 'fixture-not-a-secret' },
      ],
    },
  ];
  /** Files the app wrote since, listed with the rest. */
  written: string[] = [];
  /** The app or App Group each read of files was of. */
  readOf: string[] = [];
  groups(app: string) {
    return Promise.resolve(app === 'dev.app' ? ['group.dev.app'] : []);
  }
  files(app: string, path: string) {
    this.readOf.push(app);
    // a build Android lets no shell into, as `run-as` refuses it
    if (app === 'dev.release')
      return Promise.reject(
        new DeviceError('UNSUPPORTED', `${app}'s data opens only on a debuggable build`),
      );
    const all = [
      // what the system keeps in a container, which the pane lists not: no file of the app's
      { path: '.com.apple.mobile_container_manager.metadata.plist', size: 579 },
      { path: 'SystemData', size: 0, folder: true as const },
      { path: 'SystemData/com.apple.SafariViewService', size: 0, folder: true as const },
      { path: 'Documents', size: 0, folder: true as const },
      { path: 'Documents/notes.json', size: 30 },
      ...this.written.map((p) => ({ path: p, size: 2 })),
      { path: 'Library', size: 0, folder: true as const },
      { path: 'Library/Preferences', size: 0, folder: true as const },
      { path: 'Library/Preferences/dev.app.plist', size: 2048 },
    ];
    // what is under the folder, as a simulator lists one: a file's own path lists nothing
    return Promise.resolve(all.filter((e) => e.path.startsWith(path ? `${path}/` : '')));
  }
  copyOut(_app: string, paths: string[], to: string) {
    for (const p of paths) {
      mkdirSync(dirname(join(to, p)), { recursive: true });
      cpSync(join(this.top, p), join(to, p), { recursive: true });
    }
    return Promise.resolve();
  }
  copyIn(_app: string, from: string, path: string) {
    mkdirSync(dirname(join(this.top, path)), { recursive: true });
    writeFileSync(join(this.top, path), readFileSync(from));
    return Promise.resolve();
  }
  prefs() {
    return Promise.resolve({ files: structuredClone(this.prefsNow), unread: [] });
  }
  setTo: string[] = [];
  setPref(app: string, _name: string, key: string, value?: Omit<Pref, 'key'>) {
    this.setTo.push(app);
    const file = this.prefsNow[0];
    if (file)
      file.prefs = [
        ...file.prefs.filter((p) => p.key !== key),
        ...(value ? [{ key, ...value }] : []),
      ];
    return Promise.resolve();
  }
  local() {
    return Promise.resolve(this.top);
  }
}

describe("a window's Data pane", () => {
  let base: string;
  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), 'appdyno-data-pane-'));
    vi.stubEnv('APPDYNO_STATE_DIR', join(base, 'state'));
    // a person's Desktop, of this test's own
    vi.stubEnv('HOME', join(base, 'home'));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(base, { recursive: true, force: true });
  });

  const paneOn = () => {
    const top = join(base, 'container');
    mkdirSync(join(top, 'Documents'), { recursive: true });
    writeFileSync(join(top, 'Documents', 'notes.json'), '{"session_token": "abc", "a": 1}');
    mkdirSync(join(top, 'Library', 'Preferences'), { recursive: true });
    writeFileSync(
      join(top, 'Library', 'Preferences', 'dev.app.plist'),
      '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>auth_token</key><string>xyz</string><key>greeting</key><string>hello</string></dict></plist>\n',
    );
    const data = new Data(top);
    const front = { app: 'dev.app' };
    const device = Object.assign(new FakeDevice(), {
      frontApp: () => Promise.resolve(front.app),
    });
    Object.assign(device.apps, {
      data,
      listApps: () =>
        Promise.resolve([
          { id: 'dev.app', name: 'Dev App' },
          { id: 'dev.other' },
          { id: 'dev.release', name: 'Release App' },
        ]),
      downloadData: (_app: string, to: string) => {
        writeFileSync(join(to, 'all'), 'everything');
        return Promise.resolve();
      },
    });
    device.terminate = () => Promise.resolve();
    Object.defineProperty(device, 'platform', { value: 'ios' });
    const told: Record<string, unknown>[] = [];
    const session = () => ({ tell: (m: Record<string, unknown>) => void told.push(m) });
    /** The screen as the window's follower read it last, by its hash alone. */
    const screen = { hash: '' };
    const pane = windowData(device, DEFAULT_POLICY, session, {
      recording: () => false,
      measuring: () => false,
      latest: () => (screen.hash ? (screen as Screen) : undefined),
    });
    /** What the pane was told with this field, once it has been. */
    const said = async (field: string) => {
      await expect.poll(() => told.some((m) => field in m), { timeout: 6_000 }).toBe(true);
      const m = told.find((x) => field in x);
      told.length = 0;
      return m ?? {};
    };
    const control = (m: Record<string, unknown>) =>
      pane.onWindow({ op: 'control', ...m } as Parameters<typeof pane.onWindow>[0]);
    return { pane, data, told, said, control, top, front, screen };
  };

  it("lists the app in front's files as it shows, and opens a file hidden as a log is until real values are asked for", async () => {
    const { pane, said, control } = paneOn();
    expect(pane.onWindow({ op: 'paneWatch', pane: 'data', on: true })).toBe(true);
    expect(await said('part')).toMatchObject({
      part: 'files',
      app: 'dev.app',
      // a person reads the app's name: the pane said the data of dev.app
      appName: 'Dev App',
      reveal: true,
      entries: [
        { path: 'Documents', size: '30 B', folder: true, files: 1 },
        { path: 'Documents/notes.json', size: '30 B' },
        { path: 'Library', size: '2.0 KB', folder: true, files: 1 },
        { path: 'Library/Preferences', size: '2.0 KB', folder: true, files: 1 },
        { path: 'Library/Preferences/dev.app.plist', size: '2.0 KB' },
      ],
    });
    control({ name: 'dataOpen', path: 'Documents/notes.json' });
    const opened = await said('opened');
    expect(opened.text).toBe('{"session_token": "•••", "a": 1}');
    // a plist is read by plutil, which a Mac has and Linux, where no window opens, has not
    if (onMac()) {
      control({ name: 'dataOpen', path: 'Library/Preferences/dev.app.plist' });
      const plist = String((await said('opened')).text);
      expect(plist).toContain('<string>•••</string>');
      expect(plist).toContain('<string>hello</string>');
    }
    control({ name: 'dataReal', on: true });
    control({ name: 'dataOpen', path: 'Documents/notes.json' });
    expect((await said('opened')).text).toBe('{"session_token": "abc", "a": 1}');
    // hidden, the pane lets real values go
    pane.onWindow({ op: 'paneWatch', pane: 'data', on: false });
    control({ name: 'dataOpen', path: 'Documents/notes.json' });
    expect((await said('opened')).text).toContain('•••');
    pane.end();
  });

  it('tells the file or the rows asked for last, and none asked for before them that came later', async () => {
    const { data, pane, said, told, control, top } = paneOn();
    writeFileSync(join(top, 'Documents', 'slow.txt'), 'slow');
    const copyOut = data.copyOut.bind(data);
    let release: () => void = () => undefined;
    const held = new Promise<void>((done) => (release = done));
    data.copyOut = async (app, paths, to) => {
      if (paths[0]?.endsWith('slow.txt')) await held;
      await copyOut(app, paths, to);
    };
    control({ name: 'dataRead', part: 'files' });
    await said('part');
    control({ name: 'dataOpen', path: 'Documents/slow.txt' });
    control({ name: 'dataOpen', path: 'Documents/notes.json' });
    expect(await said('opened')).toMatchObject({ opened: 'Documents/notes.json' });
    release();
    await pause(100);
    expect(told).toEqual([]);
    pane.end();
  });

  it('marks the refusal of a read of a part, and of no file that will not open', async () => {
    const { data, pane, said, control } = paneOn();
    control({ name: 'dataRead', part: 'files' });
    await said('part');
    control({ name: 'dataOpen', path: 'Documents/none.txt' });
    expect(await said('ok')).not.toHaveProperty('unread');
    data.files = () => Promise.reject(new Error('the device is gone'));
    control({ name: 'dataRead', part: 'files' });
    expect(await said('ok')).toMatchObject({ ok: false, unread: true });
    pane.end();
  });

  it('keeps the picture shown for the window to read, though a file asked for before it comes later', async () => {
    const { data, pane, said, control, top } = paneOn();
    writeFileSync(join(top, 'Documents', 'shown.png'), 'a picture');
    const files = data.files.bind(data);
    let release: () => void = () => undefined;
    const held = new Promise<void>((done) => (release = done));
    let first = true;
    // the device is slow to list the first file's folder, and answers for the second
    data.files = async (app, path) => {
      const slow = path === 'Documents' && first;
      if (slow) first = false;
      if (slow) await held;
      return files(app, path);
    };
    const copied: string[] = [];
    const copyOut = data.copyOut.bind(data);
    data.copyOut = async (app, paths, to) => {
      await copyOut(app, paths, to);
      copied.push(...paths);
    };
    control({ name: 'dataRead', part: 'files' });
    await said('part');
    control({ name: 'dataOpen', path: 'Documents/notes.json' });
    control({ name: 'dataOpen', path: 'Documents/shown.png' });
    const { picture } = await said('opened');
    release();
    await expect.poll(() => copied.at(-1)).toBe('Documents/notes.json');
    await pause(50);
    expect(readFileSync(String(picture), 'utf8')).toBe('a picture');
    // what was copied for the file no longer asked for is not left here
    const folder = String(picture).split('/open')[0] ?? '';
    const left = readdirSync(folder, { recursive: true }).map(String);
    expect(left.filter((f) => f.includes('notes'))).toEqual([]);
    pane.end();
    expect(existsSync(folder)).toBe(false);
  });

  it('hides the values of an app that came in front after real ones were asked for another', async () => {
    const { pane, said, control, front } = paneOn();
    control({ name: 'dataRead', part: 'files' });
    await said('part');
    control({ name: 'dataReal', on: true });
    control({ name: 'dataRead', part: 'prefs' });
    expect(await said('part')).toMatchObject({ app: 'dev.app', hidden: 0 });
    front.app = 'dev.other';
    control({ name: 'dataRead', part: 'prefs' });
    expect(await said('part')).toMatchObject({ app: 'dev.other', hidden: 1 });
    control({ name: 'dataOpen', path: 'Documents/notes.json' });
    expect((await said('opened')).text).toContain('•••');
    pane.end();
  });

  it('sets the key of the app it shows, though another app came in front since it read', async () => {
    const { data, said, control, front } = paneOn();
    control({ name: 'dataRead', part: 'prefs' });
    expect(await said('part')).toMatchObject({ app: 'dev.app' });
    front.app = 'dev.other';
    control({ name: 'dataSet', app: 'dev.app', file: 'dev.app', key: 'greeting', value: 'hi' });
    expect((await said('ok')).ok).toBe(true);
    expect(data.setTo).toEqual(['dev.app']);
    // a read asks again, and shows the app now in front; a change the pane names for the app before is refused
    control({ name: 'dataRead', part: 'files' });
    expect(await said('part')).toMatchObject({ app: 'dev.other' });
    control({ name: 'dataSet', app: 'dev.app', file: 'dev.app', key: 'greeting', value: 'no' });
    expect(await said('ok')).toMatchObject({ ok: false, text: DATA_SAY.moved });
    expect(data.setTo).toEqual(['dev.app']);
  });

  it('reads the preferences hidden, and sets one as the person’s own, not written down to be put back', async () => {
    const { data, said, control } = paneOn();
    control({ name: 'dataRead', part: 'prefs' });
    const read = await said('part');
    expect(read).toMatchObject({ part: 'prefs', hidden: 1 });
    expect(JSON.stringify(read.files)).toContain('"value":"•••"');
    // one shown hidden or cut is marked, as Set would write what the pane shows of it over the app's own value
    data.prefsNow[0]?.prefs.push({ key: 'long', type: 'string', value: 'x'.repeat(300) });
    control({ name: 'dataRead', part: 'prefs' });
    const [file] = (await said('part')).files as { prefs: { key: string; partial?: true }[] }[];
    expect(file?.prefs.filter((p) => p.partial).map((p) => p.key)).toEqual(['auth_token', 'long']);
    control({ name: 'dataSet', app: 'dev.app', file: 'dev.app', key: 'greeting', value: 'hi' });
    expect((await said('ok')).ok).toBe(true);
    expect(data.prefsNow[0]?.prefs.find((p) => p.key === 'greeting')?.value).toBe('hi');
    expect(existsSync(join(base, 'state', 'prefs'))).toBe(false);
  });

  it('takes a key out at once and puts it back as it was, a hidden value never sent to the window', async () => {
    const { data, said, told, control } = paneOn();
    control({ name: 'dataRead', part: 'prefs' });
    await said('part');
    control({ name: 'dataSet', app: 'dev.app', file: 'dev.app', key: 'auth_token' });
    const gone = await said('undo');
    expect(gone).toMatchObject({ ok: true });
    expect(data.prefsNow[0]?.prefs.map((p) => p.key)).toEqual(['greeting']);
    await takeBack(gone.undo as number);
    expect(data.prefsNow[0]?.prefs.find((p) => p.key === 'auth_token')).toEqual({
      key: 'auth_token',
      type: 'string',
      value: 'fixture-not-a-secret',
    });
    expect(JSON.stringify(told)).not.toContain('fixture-not-a-secret');
    // a key set where there was none goes again
    control({ name: 'dataSet', app: 'dev.app', file: 'dev.app', key: 'fresh', value: 'yes' });
    await takeBack((await said('undo')).undo as number);
    expect(data.prefsNow[0]?.prefs.some((p) => p.key === 'fresh')).toBe(false);
  });

  it('puts a file in the place of the app’s own at once, and the one before back', async () => {
    const { said, control, top } = paneOn();
    control({ name: 'dataRead', part: 'files' });
    await said('part');
    const file = join(base, 'notes.json');
    const there = join(top, 'Documents', 'notes.json');
    writeFileSync(file, 'mine');
    control({ name: 'dataPush', app: 'dev.app', file, folder: 'Documents' });
    const put = await said('undo');
    expect(put.text).toBe('Replaced notes.json in Documents');
    expect(readFileSync(there, 'utf8')).toBe('mine');
    await takeBack(put.undo as number);
    expect(readFileSync(there, 'utf8')).toContain('session_token');
    expect((await said('ok')).text).toBe('Restored notes.json');
  });

  it('pulls to a new folder on the Desktop, pushes a file in, and reveals the container on a simulator', async () => {
    const { said, control, top } = paneOn();
    // what it pulls and pushes is the app it shows, read as it shows
    control({ name: 'dataRead', part: 'files' });
    await said('part');
    control({ name: 'dataPull' });
    const pulled = String((await said('pulled')).pulled);
    expect(pulled.startsWith(join(base, 'home', 'Desktop', 'dev.app '))).toBe(true);
    expect(readFileSync(join(pulled, 'all'), 'utf8')).toBe('everything');
    const file = join(base, 'in.txt');
    writeFileSync(file, 'pushed');
    control({ name: 'dataPush', app: 'dev.app', file, folder: 'Documents' });
    expect((await said('ok')).text).toBe(
      DATA_SAY.pushed.replace('%@', 'in.txt').replace('%@', 'Documents'),
    );
    expect(readFileSync(join(top, 'Documents', 'in.txt'), 'utf8')).toBe('pushed');
    control({ name: 'dataReveal' });
    expect((await said('reveal')).reveal).toBe(top);
  });

  it("offers the app's App Groups, and shows one the pane chooses in place of its own container", async () => {
    const { data, said, control } = paneOn();
    control({ name: 'dataRead', part: 'files' });
    expect(await said('part')).toMatchObject({ app: 'dev.app', groups: ['group.dev.app'] });
    control({ name: 'dataRead', part: 'files', group: 'group.dev.app' });
    expect(await said('part')).toMatchObject({ app: 'group.dev.app', appName: 'Dev App' });
    expect(data.readOf.at(-1)).toBe('group.dev.app');
    // a whole pull of a group copies its top folders, as no app's download takes a group
    control({ name: 'dataPull' });
    const pulled = String((await said('pulled')).pulled);
    expect(readFileSync(join(pulled, 'Documents', 'notes.json'), 'utf8')).toContain('"a": 1');
    // a key set and a file pushed are the group's, as the pane names it
    control({
      name: 'dataSet',
      app: 'group.dev.app',
      file: 'dev.app',
      key: 'greeting',
      value: 'hi',
    });
    await said('ok');
    expect(data.setTo.at(-1)).toBe('group.dev.app');
    const file = join(base, 'in.txt');
    writeFileSync(file, 'pushed');
    control({ name: 'dataPush', app: 'group.dev.app', file, folder: 'Documents' });
    await said('ok');
    expect(data.readOf.at(-1)).toBe('group.dev.app');
    // a group it is not in is its own container again
    control({ name: 'dataRead', part: 'files', group: 'group.another' });
    expect(await said('part')).toMatchObject({ app: 'dev.app' });
  });

  it('reads the part shown again by itself once the screen changes and stands still: another app in front, or a file it wrote', async () => {
    const { pane, said, told, data, front, screen } = paneOn();
    screen.hash = 'list';
    pane.onWindow({ op: 'paneWatch', pane: 'data', on: true });
    expect(await said('part')).toMatchObject({ app: 'dev.app' });
    // the screen changed, its data did not: nothing is told, and what the person opened or chose stays
    screen.hash = 'list, scrolled';
    await pause(1_800);
    expect(told).toEqual([]);
    // the app writes a file as a person taps: the screen changes, and the list has it with no button pressed
    data.written.push('Documents/saved.json');
    screen.hash = 'saved';
    await expect.poll(() => told.some((m) => 'part' in m), { timeout: 6_000 }).toBe(true);
    // what the pane showed stands until the new read answers: no "Reading the data" over it
    expect(told.filter((m) => 'line' in m)).toEqual([]);
    const again = told.find((m) => 'part' in m) as { entries: { path: string }[] };
    expect(again.entries.map((e) => e.path)).toContain('Documents/saved.json');
    told.length = 0;
    front.app = 'dev.other';
    screen.hash = 'other';
    expect(await said('part')).toMatchObject({ part: 'files', app: 'dev.other' });
    // hidden, it reads nothing
    pane.onWindow({ op: 'paneWatch', pane: 'data', on: false });
    screen.hash = 'later';
    await pause(1_600);
    expect(told).toEqual([]);
    pane.end();
  });

  it('is shut for an app whose data the device lets no one read, named as a person knows it, and opens again for one it may', async () => {
    const { pane, said, told, front, screen } = paneOn();
    front.app = 'dev.release';
    screen.hash = 'release';
    pane.onWindow({ op: 'paneWatch', pane: 'data', on: true });
    // the window is told the app is shut, not the tool's refusal to show as an error
    expect(await said('part')).toMatchObject({
      part: 'closed',
      app: 'dev.release',
      appName: 'Release App',
    });
    expect(told.filter((m) => m.ok === false)).toEqual([]);
    front.app = 'dev.app';
    screen.hash = 'readable';
    expect(await said('part')).toMatchObject({ part: 'files', app: 'dev.app' });
    front.app = 'dev.release';
    screen.hash = 'release again';
    expect(await said('part')).toMatchObject({ part: 'closed', app: 'dev.release' });
    // back to the one it read: its files are told again, though they are what it told before the pane was shut
    front.app = 'dev.app';
    screen.hash = 'readable again';
    expect(await said('part')).toMatchObject({ part: 'files', app: 'dev.app' });
    pane.end();
  });
});
