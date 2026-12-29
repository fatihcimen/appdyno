import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  androidProvider,
  IosBarePhone,
  iphoneProvider,
  Simctl,
  simulatorProvider,
  type DeviceProvider,
  pause,
} from './workspace.js';
import { ok, opsOn, SIM_FIXTURE, type Answer, type Call } from './helpers.js';

/**
 * The fixture's files, preferences and database, read and written as an agent does: a value the app has just written
 * reads back, a row its database holds in its write-ahead log alone counts, and a preference written with the app
 * stopped is what the app shows on its own screen at its next start, until a restore puts it back. On the simulator
 * APPDYNO_IOS_UDID names (its App Group too), the emulator or phone APPDYNO_ANDROID_SERIAL names, and the iPhone
 * APPDYNO_IPHONE_UDID names, each with the fixture installed; on a phone, only the fixture's container is read.
 */
const APP = 'dev.appdyno.fixture';
const SIMULATOR = process.env.APPDYNO_IOS_UDID ?? '';
const ANDROID = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const IPHONE = process.env.APPDYNO_IPHONE_UDID ?? '';
// what it writes down to put back is its own, never a person's state folder's
process.env.APPDYNO_STATE_DIR = mkdtempSync(join(tmpdir(), 'appdyno-browse-'));

/** A value no run before this one wrote. */
const unique = (what: string) => `${what}${String(Date.now() % 1_000_000)}`;

type Kind = {
  name: string;
  serial: string;
  provider: () => DeviceProvider;
  /** The fixture's data screen, started afresh: it counts a launch and adds a row each time. */
  open: (call: Call) => Promise<unknown>;
  /** Where the fixture keeps its file and its database. */
  notes: string;
  database: string;
  /** Its preferences are read and never written, as on an iPhone. */
  prefsReadOnly?: boolean;
  /**
   * The fixture's own preferences file, which a new key names where the app has more than one: a web view the app
   * opened keeps its own on Android.
   */
  prefsFile?: string;
};

const ios = (
  name: string,
  serial: string,
  provider: () => DeviceProvider,
  prefsReadOnly = false,
): Kind => ({
  name,
  serial,
  provider,
  open: (call) =>
    call('launch_app', { restart: true, env: { APPDYNO_FIXTURE_SCREEN: 'data' }, read: 'none' }),
  notes: 'Documents/notes.json',
  database: 'Library/Application Support/fixture.sqlite',
  prefsReadOnly,
});

const KINDS: Kind[] = [
  ios('a simulator', SIMULATOR, () => simulatorProvider()),
  // with nothing of appdyno's installed on the phone: none of this needs its runner
  ios('an iPhone', IPHONE, () => ({ ...iphoneProvider(), open: (s) => new IosBarePhone(s) }), true),
  {
    name: 'Android',
    serial: ANDROID,
    provider: () => androidProvider(),
    open: async (call) => {
      await call('launch_app', { restart: true, read: 'none' });
      return call('open_link', { url: 'appdyno-fixture://open/data', read: 'none' });
    },
    notes: 'files/notes.json',
    database: 'databases/fixture.db',
    prefsFile: 'settings',
  },
];

/** A preference's line as an answer gives it, by its key. */
const prefOf = (text: string, key: string) =>
  new RegExp(`^ {2}${key.replace('.', '\\.')} \\((\\w+)\\): (.*)$`, 'm').exec(text)?.slice(1);

/** The launches the fixture's file says now; none before its first one is in it. */
const launchesSaid = async (call: Call) =>
  prefOf(
    (await call('transfer_files', { action: 'prefs', key: 'launches' })).text,
    'launches',
  )?.[1];

/**
 * The launches the fixture counted, once two reads two seconds apart agree: a phone's file is the daemon's to write, a
 * few seconds after the app wrote it, and an app just installed has no count in it till then.
 */
async function launches(call: Call) {
  for (let was = await launchesSaid(call), i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 2_000));
    const now = await launchesSaid(call);
    if (now !== undefined && now === was) return Number(now);
    was = now;
  }
  throw new Error('the launch count did not settle in 20 s');
}

/** How many rows the fixture's table holds, by one query. */
const rows = async (call: Call, db: string) => {
  const r = ok(
    await call('transfer_files', {
      action: 'sql',
      path: db,
      value: 'SELECT count(*) AS n FROM notes',
    }),
  );
  return Number(r.text.split('\n')[2]);
};

for (const kind of KINDS)
  describe.runIf(kind.serial)(`an app's data on ${kind.name}`, () => {
    let call: Call;
    let end: () => Promise<unknown>;
    beforeAll(async () => {
      if (kind === KINDS[0]) await new Simctl().install(kind.serial, SIM_FIXTURE);
      const ops = opsOn(kind.provider(), kind.serial, APP);
      call = ops.call;
      end = () => ops.ctx.end();
      // its own launch in the file first: on an iPhone Duo two reads two seconds apart agreed on the count before it
      const was = await launchesSaid(call);
      await kind.open(call);
      for (let i = 0; i < 30 && (await launchesSaid(call)) === was; i++) await pause(1_000);
    }, 120_000);
    afterAll(async () => {
      await end();
    });

    it('reads back what the app has just written, a token hidden, and the row its log alone holds', async () => {
      const before = await launches(call);
      const count = await rows(call, kind.database);
      ok((await kind.open(call)) as Answer);
      // a phone's file is the daemon's to write, a few seconds after the app: read again until it is
      let read = ok(await call('transfer_files', { action: 'prefs' }));
      for (let i = 0; i < 10 && prefOf(read.text, 'launches')?.[1] !== String(before + 1); i++) {
        await new Promise((r) => setTimeout(r, 1_000));
        read = ok(await call('transfer_files', { action: 'prefs' }));
      }
      expect(prefOf(read.text, 'launches')).toEqual(['int', String(before + 1)]);
      expect(prefOf(read.text, 'auth_token')).toEqual(['string', '•••']);
      expect(read.text).not.toContain('fixture-not-a-secret');
      expect(read.text).toMatch(/\d+ hidden as secrets/);
      expect(await rows(call, kind.database)).toBe(count + 1);
      const last = ok(
        await call('transfer_files', {
          action: 'sql',
          path: kind.database,
          value: 'SELECT * FROM notes ORDER BY id DESC LIMIT 1',
        }),
      );
      expect(last.text).toMatch(/\| opened \| •••$/m);
    }, 180_000);

    it('lists its files with their sizes, and its database with its table', async () => {
      const list = ok(await call('transfer_files', { action: 'list', value: 3 }));
      expect(list.text.split('\n')[0]).toMatch(
        new RegExp(`^${APP}: [\\d.]+ (B|KB|MB) in \\d+ files$`),
      );
      expect(list.text).toMatch(new RegExp(`^ +${kind.notes.split('/').at(-1) ?? ''} 26 B$`, 'm'));
      // Android's folder of what no backup takes, where the fixture keeps a file
      // and where a web view the app opened keeps its own beside it
      if (kind.database.startsWith('databases/'))
        expect(list.text).toMatch(/^no_backup\/ .+\n(?: {2,}\S.*\n)* {2}install_id 7 B$/m);
      const dbs = ok(await call('transfer_files', { action: 'sql' }));
      expect(dbs.text).toMatch(new RegExp(`^${kind.database}: .*\\bnotes \\d+ rows?$`, 'm'));
    }, 120_000);

    it.runIf(kind.prefsReadOnly)(
      'refuses a preference write on an iPhone, saying why',
      async () => {
        const set = await call('transfer_files', { action: 'prefs', key: 'greeting', value: 'x' });
        expect(set.text).toMatch(/^UNSUPPORTED: an iPhone's preferences daemon keeps/);
      },
      60_000,
    );

    it.runIf(!kind.prefsReadOnly)(
      'writes a preference the app shows at its next start, and puts it back at restore',
      async () => {
        const was = prefOf(
          ok(await call('transfer_files', { action: 'prefs', key: 'greeting' })).text,
          'greeting',
        )?.[1];
        const greeting = unique('from appdyno ');
        const set = ok(
          await call('transfer_files', { action: 'prefs', key: 'greeting', value: greeting }),
        );
        expect(set.text).toContain(`: reads ${greeting}, with ${APP} stopped`);
        const own = kind.prefsFile ? { path: kind.prefsFile } : {};
        ok(
          await call('transfer_files', { action: 'prefs', key: 'gone_soon', value: true, ...own }),
        );
        ok(
          await call('transfer_files', { action: 'prefs', key: 'gone_soon', value: null, ...own }),
        );
        await kind.open(call);
        const shown = { id: 'result', text: `greeting: ${greeting}` };
        expect(
          ok(await call('check_element', { selector: shown, timeoutMs: 10_000 })).data.met,
        ).toBe(true);
        const back = ok(await call('set_device', { name: 'restore' }));
        expect(back.text).toContain(`greeting of ${APP}`);
        const after = ok(await call('transfer_files', { action: 'prefs', key: 'greeting' }));
        expect(prefOf(after.text, 'greeting')?.[1]).toBe(was);
        expect(ok(await call('transfer_files', { action: 'prefs', key: 'gone_soon' })).text).toBe(
          `gone_soon is in no preferences file of ${APP}`,
        );
      },
      240_000,
    );

    it.runIf(kind === KINDS[0])(
      "reads the App Group's container and suite, and writes its suite until restore",
      async () => {
        const group = 'group.dev.appdyno.fixture';
        const shared = async () =>
          prefOf(ok(await call('transfer_files', { action: 'prefs', app: group })).text, 'shared');
        expect(ok(await call('transfer_files', { action: 'list', app: group })).text).toMatch(
          /^ {2}Preferences\/ /m,
        );
        expect(await shared()).toEqual(['string', 'from the app']);
        const set = ok(
          await call('transfer_files', {
            action: 'prefs',
            app: group,
            key: 'shared',
            value: 'set',
          }),
        );
        expect(set.text).toContain(`set shared (string) in ${group}: reads set`);
        ok(await call('set_device', { name: 'restore' }));
        expect(await shared()).toEqual(['string', 'from the app']);
      },
      60_000,
    );
  });
