import { DeviceError, type Tree, type WireNode } from '@appdyno/protocol';
import { describe, expect, it, vi } from 'vitest';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { Devicectl } from '../src/devicectl.js';
import { PhoneSettings } from '../src/phone-manage.js';
import { handsOf, onScreen, type Driven } from '../src/settings-app.js';
import { lockTimes, readInSettings, setInSettings } from '../src/settings-switches.js';
import {
  barButton,
  keepKeyboards,
  readKeyboards,
  readWhole,
  regionCode,
  setWhole,
} from '../src/settings-language.js';
import {
  EMOJI,
  ENGLISH,
  FakePhoneSettings,
  FakeSettings,
  phone,
  TURKISH,
  type Rect,
} from './fake-settings.js';

// the waits for a page to come in and for a restart pass at once: the fake has nothing that moves
vi.mock('@appdyno/core', async (actual) => ({
  ...(await actual<typeof import('@appdyno/core')>()),
  sleep: () => Promise.resolve(),
}));

/** The Keyboards page's link, as an iPhone of iOS 27.2.1 opened it. */
const KEYBOARDS = 'prefs:root=General&path=Keyboard/KEYBOARDS';

describe("the Settings app driven as a person's hands", () => {
  it('reads each switch, turns it on, reads it back, and puts back what it read', async () => {
    const p = phone();
    const h = new FakeSettings(p);
    for (const name of ['web_inspector', 'assistive_touch'] as const) {
      const was = await readInSettings(h, name);
      expect(was).toBe('off');
      await setInSettings(h, name, 'on');
      expect(await readInSettings(h, name)).toBe('on');
      await setInSettings(h, name, was);
      expect(await readInSettings(h, name)).toBe(was);
    }
    // Safari's row is past the first screen of Apps, and Web Inspector is found by Remote Automation's place after it;
    // AssistiveTouch's switch, as an iPhone's, is as wide as its row, whose middle a tap does not turn
    expect(p).toMatchObject({ inspector: false, assistive: false });
  });

  it("opens a switch's page by its link on an iPhone, found there by its own id, else walks there", async () => {
    const p = phone();
    const h = new FakePhoneSettings(p, {
      'prefs:root=SAFARI&path=ADVANCED': 'advanced',
      'prefs:root=ACCESSIBILITY&path=TOUCH_REACHABILITY_TITLE/AIR_TOUCH_TITLE': 'assistive',
    });
    await setInSettings(h, 'assistive_touch', 'on');
    expect(h.opened).toEqual([]);
    // Web Inspector's own id is not on this page, as on a simulator: its place after Remote Automation is not taken
    // where a link went, and Apps is walked
    await setInSettings(h, 'web_inspector', 'on');
    expect(h.opened).toEqual(['apps']);
    expect(p).toMatchObject({ inspector: true, assistive: true });
    expect(h.links).toHaveLength(2);
  });

  it('refuses a switch it cannot find, naming the ids the page has', async () => {
    const h = new FakeSettings(phone());
    h.open = () => {
      h.page = 'touch';
      return Promise.resolve();
    };
    await expect(readInSettings(h, 'web_inspector')).rejects.toThrow(
      /^Settings shows no row com\.apple\.mobilesafari: its page has BackButton, AIR_TOUCH_TITLE/,
    );
  });

  it("reads Auto-Lock's time from words in the phone's language, offers its menu, and sets it and back", async () => {
    const p = phone();
    const h = new FakeSettings(p);
    expect(await readInSettings(h, 'auto_lock')).toBe('30s');
    expect(await lockTimes(h)).toEqual(['30s', '1m', '2m', '3m', '4m', '5m', 'never']);
    await setInSettings(h, 'auto_lock', '5');
    expect(await readInSettings(h, 'auto_lock')).toBe('5m');
    await setInSettings(h, 'auto_lock', 'never');
    expect(await readInSettings(h, 'auto_lock')).toBe('never');
    await setInSettings(h, 'auto_lock', '30s');
    expect(p.lock).toBe('30s');
    await expect(setInSettings(h, 'auto_lock', 'soon')).rejects.toThrow(
      'auto_lock: never, 30s or minutes as 5m, not soon',
    );
    await expect(setInSettings(h, 'auto_lock', '10m')).rejects.toThrow(
      /^Settings shows no Auto-Lock time 10m/,
    );
    p.lowPower = true;
    await expect(setInSettings(h, 'auto_lock', '1m')).rejects.toThrow(
      /Low Power Mode keeps it at 30 seconds/,
    );
  });

  it("reads the whole phone's language and region, sets them through each restart, and puts back exactly what it read", async () => {
    const p = phone();
    const h = new FakeSettings(p);
    const was = await readWhole(h);
    expect(was).toBe('tr_TR (languages tr-TR, en-TR)');
    // as on a simulator, a locale alone is the phone's one language: the region first, found in Select Region by its
    // name in Turkish, then German added as the phone's, then the others removed
    await setWhole(h, 'de-DE');
    expect(await readWhole(h)).toBe('de_DE');
    expect(p.languages).toEqual(['de-DE']);
    expect(h.restarts).toBe(3);
    // and back, from a phone in German
    await setWhole(h, was);
    expect(await readWhole(h)).toBe(was);
    // a language kept after the phone's restarts nothing; one moved to the top by its handle does
    const before = h.restarts;
    await setWhole(h, 'tr_TR (languages tr-TR, en-TR, de-TR)');
    expect(h.restarts).toBe(before);
    await setWhole(h, 'tr_TR (languages en-TR, tr-TR)');
    expect(await readWhole(h)).toBe('en_TR (languages en-TR, tr-TR)');
    await setWhole(h, was);
    expect(p).toMatchObject({ region: 'TR', languages: ['tr-TR', 'en-TR'] });
    // set again, it finds it done and restarts nothing
    const restarts = h.restarts;
    await setWhole(h, was);
    expect(h.restarts).toBe(restarts);
  });

  it("comes back by half as far to a row a list's fling carried past, as at Select Region's end on a simulator", async () => {
    const p = phone();
    const h = new FakeSettings(p);
    h.fling = 2;
    // Tonga stands under the bar as the list opens at Türkiye, and each half screen's drag carries it off the screen
    await setWhole(h, 'tr_TO (languages tr-TO, en-TO)');
    expect(p).toMatchObject({ region: 'TO', languages: ['tr-TO', 'en-TO'] });
  });

  // Deutsch stands under the screen as Add Language opens, and under the band after one half screen's drag
  it.each([
    // iPhone Duo's list carries a drag 1.67 times the finger's way: a half screen more took Deutsch off the top
    [1.67, 25, 'brings a row seen just under the band as far as the middle, no further'],
    // and one carried off the screen even so is sought back the other way
    [2.5, 34, 'comes back the other way to a row a scroll carried off the screen'],
  ])(
    'with a list carrying a drag %s times as far, %i rows over Deutsch, %s',
    async (fling, around) => {
      const p = phone();
      const h = new FakeSettings(p);
      h.fling = fling;
      h.around = around;
      await setWhole(h, 'de_TR (languages de-TR, tr-TR, en-TR)');
      expect(p.languages).toEqual(['de-TR', 'tr-TR', 'en-TR']);
    },
  );

  // a simulator's fling took United States to just under Select Region's bar, its centre under the letter U pinned there
  it.each([
    [1.45, 'GB'],
    [2.05, 'FR'],
  ])(
    'with a list carrying a drag %s times as far, touches region %s clear of the letter pinned under the bar',
    async (fling, region) => {
      const p = phone();
      const h = new FakeSettings(p);
      h.fling = fling;
      await setWhole(h, `tr_${region} (languages tr-${region}, en-${region})`);
      expect(p.region).toBe(region);
    },
  );

  it('touches a row once the list holds still, as one still gliding takes a touch as a stop', async () => {
    const p = phone();
    const h = new FakeSettings(p);
    h.glide = true;
    await setWhole(h, 'tr_TO (languages tr-TO, en-TO)');
    expect(p).toMatchObject({ region: 'TO', languages: ['tr-TO', 'en-TO'] });
  });

  it('reads the keyboards by their ids, and takes off only those a language brought since, the ones read kept', async () => {
    const p = phone();
    const h = new FakePhoneSettings(p, { [KEYBOARDS]: 'keyboards' });
    const was = await readKeyboards(h);
    expect(was).toBe(`${TURKISH}, ${EMOJI}, ${ENGLISH}`);
    // German alone brings its keyboard; English, taken off and back, brings none, as the phone has its own
    await setWhole(h, 'de-DE');
    await setWhole(h, 'tr_TR (languages tr-TR, en-TR)');
    expect(p.keyboards).toEqual([TURKISH, EMOJI, ENGLISH, 'de_DE@sw=DE;hw=Automatic']);
    await keepKeyboards(h, was);
    expect(await readKeyboards(h)).toBe(was);
    expect(h.links).toEqual([KEYBOARDS, KEYBOARDS, KEYBOARDS]);
    // a list as it is touches nothing
    h.editing = false;
    await keepKeyboards(h, `${was}, ja_JP@sw=Kana;hw=Automatic`);
    expect(h.editing).toBe(false);
    await expect(keepKeyboards(h, '')).rejects.toThrow('keyboards: the identifiers to keep');
  });

  it("reads a list longer than the screen whole, and leaves another app's keyboard alone", async () => {
    const many = Array.from({ length: 24 }, (_, i) => `x${i}_TR@sw=X${i};hw=Automatic`);
    const other = 'com.example.keyboard.Extension';
    const p = phone({ keyboards: [TURKISH, ...many, other] });
    const h = new FakePhoneSettings(p, { [KEYBOARDS]: 'keyboards' });
    expect((await readKeyboards(h)).split(', ')).toEqual([TURKISH, ...many]);
    await keepKeyboards(h, [TURKISH, ...many.slice(0, 20)].join(', '));
    expect(p.keyboards).toEqual([TURKISH, ...many.slice(0, 20), other]);
    // a page that shows none is no list to keep, and a device with no link to it has none to read
    const none = new FakePhoneSettings(phone({ keyboards: [] }), { [KEYBOARDS]: 'keyboards' });
    await expect(readKeyboards(none)).rejects.toThrow('Settings shows no keyboard row');
    await expect(readKeyboards(new FakeSettings(phone()))).rejects.toThrow('opens by its link');
  });

  it('refuses what is no language, and an empty list', async () => {
    const h = new FakeSettings(phone());
    await expect(setWhole(h, 'tr_TR (languages none)')).rejects.toThrow(
      'an iPhone has at least one language',
    );
    await expect(setWhole(h, 'Turkish')).rejects.toThrow(
      'locale: a language such as tr-TR, not Turkish',
    );
    await expect(setWhole(h, 'xq-TR')).rejects.toThrow('locale: xq is no language');
  });

  it('knows a region by its name in any language', () => {
    expect(regionCode('Türkiye', 'tr')).toBe('TR');
    expect(regionCode('Almanya', 'tr')).toBe('DE');
    expect(regionCode('Vereinigte Staaten', 'de')).toBe('US');
  });

  it("looks past a list's rows off the screen: unseen, or seen and piled at its top as Add Language's", () => {
    const node = (d: string, b: Rect, f = 17) =>
      ({ c: 'StaticText', d, b, f, p: 0, w: 0 }) as WireNode;
    const pile = ['Deutsch', 'Español', 'Français', 'Italiano'].map((d) =>
      node(d, [0, 132, 330, 152]),
    );
    const shown = [node('Türkçe', [36, 196, 366, 217]), node('Turkish', [36, 196, 366, 217])];
    const off = node('Suomi', [8, -13262, 458, -13210], 16);
    expect(onScreen([...pile, ...shown, off])).toEqual(shown);
  });

  it("finds Edit in the navigation bar, or beside the page where an iPhone of two screens puts the bar's buttons", () => {
    const node = (c: string, b: Rect, id?: string) =>
      ({ c, b, f: 17, p: 0, w: 0, ...(id && { id }) }) as WireNode;
    const rows = [node('Cell', [20, 120, 382, 182], 'tr-TR'), node('Button', [335, 120, 362, 182])];
    const page = (nodes: WireNode[]): Tree => ({
      windows: [],
      nodes,
      truncated: false,
      elapsedMs: 1,
      hash: '',
    });
    const edit = node('Button', [328, 66, 382, 102]);
    const bar = node('NavigationBar', [0, 62, 402, 116]);
    expect(
      barButton(page([bar, node('Button', [16, 62, 60, 106], 'BackButton'), edit, ...rows])),
    ).toBe(edit);
    // as on iPhone Duo in Edit: Cancel and Done in a column right of the page, Done under Cancel
    const cancel = node('Button', [399, 179, 437, 217]);
    const done = node('Button', [399, 239, 437, 277]);
    const duo = [node('NavigationBar', [0, 24, 466, 82]), cancel, done];
    expect(barButton(page([...duo, ...rows]))).toBe(done);
  });
});

describe("a runner's hands through a restart", () => {
  const driven = (trees: (() => Tree)[], pids: number[]) => {
    const acts: unknown[] = [];
    const d: Driven = {
      typeText: () => Promise.resolve(),
      openSettings: () => Promise.resolve(),
      tree: () => Promise.resolve().then(() => (trees.shift() ?? (() => tree))()),
      act: (a) => Promise.resolve(void acts.push(a)),
    };
    let pid = 0;
    const settingsPid = () => Promise.resolve(pids[Math.min(pid++, pids.length - 1)] ?? 0);
    return { h: handsOf(d, settingsPid), acts };
  };
  const tree: Tree = { windows: [], nodes: [], truncated: false, elapsedMs: 1, hash: '' };
  const gone = () => {
    throw new DeviceError('AGENT_UNAVAILABLE', 'the runner went with the restart');
  };

  it(
    'opens Settings again while the services after a restart do not answer, and not what is refused',
    fakeTimed(async () => {
      const fails = [new Error('simctl spawn: could not reach a helper'), new Error('again')];
      let opened = 0;
      const d: Driven = {
        typeText: () => Promise.resolve(),
        openSettings: () => {
          const e = fails.shift();
          if (e) return Promise.reject(e);
          opened++;
          return Promise.resolve();
        },
        tree: () => Promise.resolve(tree),
        act: () => Promise.resolve(),
      };
      await handsOf(d, () => Promise.resolve(0)).open('language_region');
      expect(opened).toBe(1);
      const refused = new DeviceError('UNSUPPORTED', 'no display page in Settings');
      d.openSettings = () => Promise.reject(refused);
      await expect(handsOf(d, () => Promise.resolve(0)).open('display')).rejects.toBe(refused);
    }),
  );

  it('comes back from a tap that may restart nothing once Settings has stood a while', async () => {
    // its end and the time it stands, then a clock past that: no restart came
    const t0 = Date.now();
    const now = vi
      .spyOn(Date, 'now')
      .mockReturnValueOnce(t0)
      .mockReturnValueOnce(t0)
      .mockReturnValue(t0 + 11_000);
    try {
      const { h, acts } = driven([], [100]);
      await h.restarting({ x: 1, y: 2 }, true);
      expect(acts).toEqual([{ kind: 'tap', x: 1, y: 2 }]);
    } finally {
      now.mockRestore();
    }
  });

  it("waits for Settings' process to end, then for the runner to answer again", async () => {
    const { h, acts } = driven([gone], [100, 100, 200]);
    await h.restarting({ x: 1, y: 2 });
    expect(acts).toEqual([{ kind: 'tap', x: 1, y: 2 }]);
  });

  it('leaves the lock screen after it to the caller, which types the saved passcode', async () => {
    const locked = () => {
      throw new DeviceError('DEVICE_LOCKED', 'locked behind its passcode');
    };
    const { h } = driven([locked], [100, 200]);
    await expect(h.restarting({ x: 1, y: 2 })).rejects.toMatchObject({ code: 'DEVICE_LOCKED' });
  });
});

describe("an iPhone's settings held by its Settings app", () => {
  const ctl = new Devicectl('00008140-000000000000001C');

  it('goes there for those alone, the whole locale too, and an app’s locale stays its launches’', async () => {
    const p = phone({ inspector: true });
    const h = new FakeSettings(p);
    const settings = new PhoneSettings(ctl, undefined, (run) => run(h));
    expect(await settings.get('web_inspector')).toBe('on');
    expect(await settings.get('locale', '')).toBe('tr_TR (languages tr-TR, en-TR)');
    // with no app at all it is neither, as the window's look reads it
    await expect(settings.get('locale')).rejects.toThrow('or app "" for the whole phone');
    expect(await settings.get('locale', 'dev.appdyno.fixture')).toBe('');
    expect(await settings.choices('auto_lock')).toEqual([
      '30s',
      '1m',
      '2m',
      '3m',
      '4m',
      '5m',
      'never',
    ]);
    expect(await settings.set('assistive_touch', 'on')).toMatch(/Settings app by the runner/);
    expect(p.assistive).toBe(true);
    expect(settings.inSettingsApp('locale', '')).toBe(true);
    expect(settings.inSettingsApp('locale')).toBe(false);
    expect(settings.inSettingsApp('locale', 'dev.appdyno.fixture')).toBe(false);
    expect(settings.inSettingsApp('dark_mode')).toBe(false);
    expect(settings.inSettingsApp('keyboards')).toBe(true);
  });

  it('refuses them where no runner drives Settings, as before', async () => {
    const settings = new PhoneSettings(ctl);
    expect(settings.inSettingsApp('auto_lock')).toBe(false);
    await expect(settings.get('auto_lock')).rejects.toThrow(
      "an iPhone's auto_lock is set in its Settings app by the runner, which this phone has none of here",
    );
    await expect(settings.set('locale', 'tr-TR')).rejects.toThrow(
      "an iPhone's language is set on the phone",
    );
  });
});
