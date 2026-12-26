import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Devicectl } from '../src/devicectl.js';
import { PhoneData } from '../src/phone-data.js';
import { PhoneApps } from '../src/phone-manage.js';
import { SimulatorData, unopenable } from '../src/sim-data.js';
import { writeBplist, type Plist } from '../src/bplist.js';
import type { Simctl } from '../src/simctl.js';
import { SimulatorApps } from '../src/simulator-manage.js';

const UDID = 'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE';
const APP = 'dev.appdyno.fixture';

describe('an iOS app data', () => {
  let folder: string;
  let container: string;
  const put = (at: string, name: string, text: string) => {
    mkdirSync(join(at), { recursive: true });
    writeFileSync(join(at, name), text);
  };
  const simulator = () => {
    const simctl = {
      terminate: () => Promise.resolve(undefined),
      exec: (args: string[]) =>
        Promise.resolve(args[0] === 'get_app_container' ? `${container}\n` : ''),
    } as unknown as Simctl;
    return new SimulatorApps(simctl, UDID);
  };

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'app-data-test-'));
    container = join(folder, 'Devices', UDID, 'data');
    put(join(container, 'Documents'), 'old.txt', 'old');
    put(join(container, 'Library', 'Preferences'), 'p.plist', 'prefs');
    put(container, '.com.apple.mobile_container_manager.metadata.plist', 'system');
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it('a simulator gives what the app owns, without the system file beside it', async () => {
    const to = join(folder, 'to');
    mkdirSync(to);
    await simulator().downloadData(APP, to);
    expect(readFileSync(join(to, 'Documents', 'old.txt'), 'utf8')).toBe('old');
    expect(readFileSync(join(to, 'Library', 'Preferences', 'p.plist'), 'utf8')).toBe('prefs');
    expect(existsSync(join(to, '.com.apple.mobile_container_manager.metadata.plist'))).toBe(false);
  });

  it('a simulator replaces what the app owns, and what was there goes', async () => {
    const from = join(folder, 'from');
    put(join(from, 'Documents'), 'new.txt', 'new');
    await simulator().replaceData(APP, from);
    expect(readFileSync(join(container, 'Documents', 'new.txt'), 'utf8')).toBe('new');
    expect(existsSync(join(container, 'Documents', 'old.txt'))).toBe(false);
    expect(existsSync(join(container, 'Library', 'Preferences', 'p.plist'))).toBe(false);
  });

  it('a simulator refuses a container that is not its own', async () => {
    container = join(folder, 'elsewhere');
    await expect(simulator().downloadData(APP, folder)).rejects.toMatchObject({ code: 'INTERNAL' });
  });

  it("a simulator reads and writes nothing by a link that leads out of the app's data", async () => {
    // the app makes its links, and its container is a folder of this Mac
    const host = join(folder, 'host');
    put(host, 'secret.txt', 'secret');
    symlinkSync(host, join(container, 'Documents', 'out'));
    const simctl = {
      exec: (args: string[]) =>
        Promise.resolve(args[0] === 'get_app_container' ? `${container}\n` : ''),
    } as unknown as Simctl;
    const data = new SimulatorData(simctl, UDID);
    const to = join(folder, 'to');
    mkdirSync(to);
    const refused = { code: 'INVALID_ARGUMENT' };
    await expect(data.files(APP, 'Documents/out')).rejects.toMatchObject(refused);
    await expect(data.copyOut(APP, ['Documents/out/secret.txt'], to)).rejects.toMatchObject(
      refused,
    );
    expect(existsSync(join(to, 'Documents', 'out', 'secret.txt'))).toBe(false);
    await expect(
      data.copyIn(APP, join(host, 'secret.txt'), 'Documents/out/new.txt'),
    ).rejects.toMatchObject(refused);
    expect(existsSync(join(host, 'new.txt'))).toBe(false);
    // the link is listed as itself, and what is in the data is read as before
    expect((await data.files(APP, 'Documents')).map((f) => f.path)).toEqual([
      'Documents/old.txt',
      'Documents/out',
    ]);
    await data.copyOut(APP, ['Documents/old.txt'], to);
    expect(readFileSync(join(to, 'Documents', 'old.txt'), 'utf8')).toBe('old');
  });

  it("a phone's preferences are read from no link the copy of them holds", async () => {
    const host = join(folder, 'host.plist');
    writeFileSync(
      host,
      '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>k</key><string>secret</string></dict></plist>',
    );
    const ctl = {
      udid: UDID,
      // a copy that lands the app's link as a link, which leads to a file of this Mac
      json: (args: string[]) => {
        if (args[1] === 'copy') symlinkSync(host, args.at(-1) ?? '');
        return Promise.resolve({});
      },
    } as unknown as Devicectl;
    await expect(new PhoneData(ctl).prefs(APP, 'p')).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
  });

  it('a phone stops the app, and what it was not given goes too', async () => {
    const calls: string[][] = [];
    const stops: string[] = [];
    const ctl = {
      udid: UDID,
      terminate: (app: string) => {
        stops.push(app);
        return Promise.resolve();
      },
      json: (args: string[]) => {
        calls.push(args);
        return Promise.resolve({});
      },
    } as unknown as Devicectl;
    const from = join(folder, 'from');
    put(join(from, 'Documents'), 'new.txt', 'new');
    await new PhoneApps(ctl).replaceData(APP, from);
    expect(stops).toEqual([APP]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual(
      expect.arrayContaining(['to', 'appDataContainer', APP, from, '.', 'true']),
    );
  });
});

describe("a simulator's system apps", () => {
  it('leaves out one a person cannot open: no icon in its bundle, or one hidden until asked for', () => {
    const dir = mkdtempSync(join(tmpdir(), 'app-icons-test-'));
    const app = (name: string, info: Record<string, Plist>, type = 'System') => {
      mkdirSync(join(dir, name));
      writeFileSync(join(dir, name, 'Info.plist'), writeBplist(info));
      return { ApplicationType: type, Path: join(dir, name) };
    };
    try {
      expect(unopenable(app('Maps.app', { CFBundleIcons: {} }))).toBe(false);
      expect(unopenable(app('Poster.app', { CFBundleIdentifier: 'dev.poster' }))).toBe(true);
      const hidden = { CFBundleIcons: {}, SBIconVisibilityDefaultVisible: false };
      expect(unopenable(app('Previews.app', hidden))).toBe(true);
      // a person's own build with no icon is theirs to open
      expect(unopenable(app('Mine.app', {}, 'User'))).toBe(false);
      expect(unopenable({ ApplicationType: 'System', Path: join(dir, 'Gone.app') })).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('a grant', () => {
  it("resets to ask on a phone, and so takes the person's answer away, and on a simulator does not", () => {
    expect(new PhoneApps({ udid: UDID } as unknown as Devicectl).grantResets).toBe(true);
    expect('grantResets' in new SimulatorApps({} as Simctl, UDID)).toBe(false);
  });
});

describe('a launch on a phone', () => {
  it("keeps the app's arguments from the tool's own, as a dash would be taken for one", async () => {
    let args: string[] = [];
    const json = (given: string[]) => Promise.resolve(((args = given), {}));
    await new PhoneApps({ udid: UDID, json } as unknown as Devicectl).launchWith(APP, {
      language: 'de',
      args: ['-mode', 'test'],
    });
    expect(args.slice(args.indexOf(APP))).toEqual([
      APP,
      '--',
      '-AppleLanguages',
      '(de)',
      '-AppleLocale',
      'de',
      '-mode',
      'test',
    ]);
  });
});
