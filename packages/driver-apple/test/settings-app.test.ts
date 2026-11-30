import {
  DeviceError,
  NODE_FLAGS as F,
  type Point,
  type Tree,
  type WireNode,
} from '@appdyno/protocol';
import type { SettingsPage } from '@appdyno/core';
import { describe, expect, it, vi } from 'vitest';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { Devicectl } from '../src/devicectl.js';
import { PhoneSettings } from '../src/phone-manage.js';
import {
  handsOf,
  onScreen,
  type Driven,
  type Path,
  type SettingsHands,
} from '../src/settings-app.js';
import { lockTimes, readInSettings, setInSettings } from '../src/settings-switches.js';
import { barButton, readWhole, regionCode, setWhole } from '../src/settings-language.js';

// the waits for a page to come in and for a restart pass at once: the fake has nothing that moves
vi.mock('@appdyno/core', async (actual) => ({
  ...(await actual<typeof import('@appdyno/core')>()),
  sleep: () => Promise.resolve(),
}));

const W = 402;
const H = 874;
const TOP = 116;
const ROW = 52;
type Rect = [number, number, number, number];

/** What an iPhone holds that Settings shows. */
type Phone = {
  inspector: boolean;
  assistive: boolean;
  lock: string;
  lowPower?: boolean;
  languages: string[];
  region: string;
};

/** A row of a page: its cell, what stands in it, and what a tap on it does. */
type Row = {
  id?: string;
  words: string;
  tap?: () => void;
  enabled?: boolean;
  /** A switch at its end, its own id where it has one. */
  /** `wide`: as an iPhone draws it, the row's width with no touch in its middle, its knob a switch of its own. */
  toggle?: { on: boolean; id?: string; wide?: boolean; flip: () => void };
  /** Words of its own beside its title, as a value. */
  value?: string;
  /** A language's row: a handle to drag it by, and in Edit its Remove. */
  language?: string;
};
type Button = { words: string; then: () => void; restarts?: boolean };

/** Auto-Lock's menu in Turkish, as the owner's phone says it. */
const LOCK_WORDS: Record<string, string> = {
  '30s': '30 saniye',
  '1m': '1 dakika',
  '2m': '2 dakika',
  '3m': '3 dakika',
  '4m': '4 dakika',
  '5m': '5 dakika',
  never: 'Hiçbir Zaman',
};
/** Every region Unicode names by a code of today, as Select Region lists some 250: 30 screens to scroll. */
const REGIONS = Array.from({ length: 26 * 26 }, (_, i) =>
  String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26)),
).filter(
  (code) =>
    new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' }).of(code) &&
    Intl.getCanonicalLocales(`und-${code}`)[0] === `und-${code}`,
);
const ADDABLE = ['de', 'en', 'es', 'fr', 'it', 'ja', 'nl', 'pt', 'tr'];

/**
 * Settings as a runner reads it on a phone in Turkish: ids where iOS 27 gives them, words only in the phone's language,
 * a page longer than the screen scrolled by drags, its questions as alerts, and each change of language a restart.
 */
class FakeSettings implements SettingsHands {
  page = '';
  offset = 0;
  editing = false;
  removing: string | undefined;
  deleted: string[] = [];
  alert: Button[] | undefined;
  restarts = 0;
  opened: SettingsPage[] = [];
  /** How much further than the finger a drag carries the list, as a simulator's flings it. */
  fling = 1;
  /** A list that glides on after a drag, seen halfway on the read after it; a touch meanwhile only stops it. */
  glide = false;
  private gliding: number | undefined;
  private halfway = false;

  constructor(readonly phone: Phone) {}

  private get lang() {
    return (this.phone.languages[0] ?? 'tr').replace(/-[A-Z]{2}$/, '');
  }
  private name = (type: 'language' | 'region', code: string) =>
    new Intl.DisplayNames([this.lang], { type }).of(code) ?? code;
  private go = (page: string) => () => {
    this.page = page;
    this.offset = 0;
  };
  /** Each language's id ends with the phone's region, as Settings writes it. */
  private regioned = (id: string) => `${id.replace(/-[A-Z]{2}$/, '')}-${this.phone.region}`;
  private ask(buttons: Button[]) {
    this.alert = [...buttons, { words: 'Vazgeç', then: () => undefined }];
  }

  /** Select Region's list, in the order of the phone's language. */
  private regions() {
    const names = REGIONS.map((code) => ({ code, words: this.name('region', code) }));
    return names.sort((a, b) => new Intl.Collator(this.lang).compare(a.words, b.words));
  }

  private rows(): Row[] {
    const p = this.phone;
    switch (this.page) {
      case 'apps':
        return Array.from({ length: 30 }, (_, i) =>
          i === 22
            ? { id: 'com.apple.mobilesafari', words: 'Safari', tap: this.go('safari') }
            : { id: `com.example.app${i}`, words: `Uygulama ${i}` },
        );
      case 'safari':
        return [
          { id: 'SEARCH', words: 'Arama' },
          { id: 'ADVANCED', words: 'İleri Düzey', tap: this.go('advanced') },
        ];
      case 'advanced':
        return [
          { words: 'JavaScript', toggle: { on: true, id: 'JAVASCRIPT', flip: () => undefined } },
          {
            words: 'Web Denetçisi',
            toggle: { on: p.inspector, flip: () => (p.inspector = !p.inspector) },
          },
          {
            id: 'REMOTE_AUTOMATION_ENABLED',
            words: 'Uzaktan Otomasyon',
            toggle: { on: false, id: 'REMOTE_AUTOMATION_ENABLED', flip: () => undefined },
          },
        ];
      case 'accessibility':
        return [
          { id: 'VOICEOVER', words: 'VoiceOver' },
          { id: 'TOUCH_REACHABILITY_TITLE', words: 'Dokunma', tap: this.go('touch') },
        ];
      case 'touch':
        return [{ id: 'AIR_TOUCH_TITLE', words: 'AssistiveTouch', tap: this.go('assistive') }];
      case 'assistive':
        return [
          {
            words: 'AssistiveTouch',
            toggle: {
              on: p.assistive,
              id: 'EnableAssistiveTouchSpecifier',
              wide: true,
              flip: () => (p.assistive = !p.assistive),
            },
          },
          { words: 'Üst Düzey Menüyü Özelleştir' },
        ];
      case 'display':
        return [
          ...['APPEARANCE', 'TEXT_SIZE', 'BOLD', 'BRIGHTNESS', 'NIGHT_SHIFT', 'TRUE_TONE'].map(
            (id) => ({ id, words: id }),
          ),
          {
            id: 'AUTOLOCK',
            words: 'Otomatik Kilit',
            value: LOCK_WORDS[p.lock],
            enabled: !p.lowPower,
            tap: this.go('autolock'),
          },
        ];
      case 'autolock':
        return Object.entries(LOCK_WORDS).map(([time, words]) => ({
          words,
          tap: () => (p.lock = time),
        }));
      case 'language':
        return [
          ...p.languages
            .filter((id) => !this.deleted.includes(id))
            .map((id) => ({ id, words: this.name('language', id), language: id })),
          { id: 'ADD_PREFERRED_LANGUAGE', words: 'Dil Ekle…', tap: this.go('add') },
          {
            id: 'LOCALE',
            words: `Bölge, ${this.name('region', p.region)}`,
            // it opens at the region the phone has
            tap: () => {
              this.page = 'region';
              const at = this.regions().findIndex(({ code }) => code === p.region);
              this.offset = Math.max(0, at * ROW - 300);
            },
          },
        ];
      case 'add':
        return ADDABLE.map((lang) => {
          const own = new Intl.DisplayNames([lang], { type: 'language' }).of(lang) ?? lang;
          const keep = new Intl.DisplayNames([this.lang], { type: 'language' }).of(this.lang) ?? '';
          return {
            words: `${own}, ${this.name('language', lang)}`,
            tap: () =>
              this.ask([
                {
                  words: `${own} Kullan`,
                  then: () => (p.languages = [this.regioned(lang), ...p.languages]),
                  restarts: true,
                },
                {
                  words: `${keep} Kalsın`,
                  then: () => (p.languages = [...p.languages, this.regioned(lang)]),
                },
              ]),
          };
        });
      case 'region':
        return this.regions().map(({ code, words }) => ({
          words,
          tap: () =>
            this.ask([
              {
                words: `${words} olarak değiştir`,
                then: () => {
                  p.region = code;
                  p.languages = p.languages.map(this.regioned);
                },
                restarts: true,
              },
            ]),
        }));
      default:
        return [];
    }
  }

  /** What the runner reads now, and what each place on it does. */
  private screen() {
    const nodes: WireNode[] = [];
    const taps: { b: Rect; then: () => void }[] = [];
    const drags: { b: Rect; id: string }[] = [];
    const add = (c: string, b: Rect, o: Partial<WireNode> = {}, then?: () => void) => {
      nodes.push({ p: 0, w: 0, c, b, f: F.visible | F.enabled | (then ? F.clickable : 0), ...o });
      if (then && (o.f ?? F.enabled) & F.enabled) taps.unshift({ b, then });
    };
    add('NavigationBar', [0, 62, W, TOP]);
    add('Button', [16, 62, 60, 106], { id: 'BackButton', d: 'Ayarlar' });
    if (this.page === 'language')
      add('Button', [330, 70, 390, 106], { d: this.editing ? 'Bitti' : 'Düzenle' }, () => {
        if (!this.editing) return void (this.editing = true);
        this.editing = false;
        this.removing = undefined;
        if (this.deleted.length > 0)
          this.ask([
            {
              words: 'Devam',
              then: () => {
                this.phone.languages = this.phone.languages.filter(
                  (id) => !this.deleted.includes(id),
                );
                this.deleted = [];
              },
              restarts: true,
            },
          ]);
      });
    this.rows().forEach((row, i) => {
      const y = TOP + i * ROW - this.offset;
      if (y + ROW <= TOP || y >= H) return;
      const enabled = row.enabled === false ? 0 : F.enabled;
      add(
        'Cell',
        [16, y, 386, y + ROW],
        { ...(row.id && { id: row.id }), d: row.words, f: F.visible | enabled },
        row.tap,
      );
      add('StaticText', [36, y + 16, 200, y + 36], {
        ...(row.id && { id: row.id }),
        d: row.words.split(', ')[0] ?? '',
      });
      if (row.value) add('StaticText', [250, y + 16, 350, y + 36], { d: row.value });
      if (row.toggle) {
        const t = row.toggle;
        const state = {
          t: t.on ? '1' : '0',
          f: F.visible | F.enabled | F.checkable | (t.on ? F.checked : 0),
        };
        // as on an iPhone, its knob stands a few points past it
        if (t.wide)
          add('Switch', [36, y + 10, 368, y + 41], { ...(t.id && { id: t.id }), ...state });
        add(
          'Switch',
          [320, y + 10, 371, y + 41],
          { ...(t.id && !t.wide && { id: t.id }), ...state },
          t.flip,
        );
      }
      const id = row.language;
      if (!id) return;
      if (this.editing && this.removing === id) {
        add('Button', [0, y + 15, 12, y + 37], { d: `${row.words} sil` });
        add('Button', [300, y, 386, y + ROW], { d: 'Sil' }, () => {
          this.deleted.push(id);
          this.removing = undefined;
        });
        return;
      }
      if (this.editing)
        add(
          'Button',
          [20, y + 15, 42, y + 37],
          { d: `${row.words} sil` },
          () => (this.removing = id),
        );
      add('Button', [339, y, 366, y + ROW], { d: `${row.words} yeniden sırala` });
      drags.push({ b: [339, y, 366, y + ROW], id });
    });
    if (this.alert) {
      nodes.push({
        p: 0,
        w: 0,
        c: 'Alert',
        b: [41, 349, 361, 349 + 56 * (this.alert.length + 1)],
        f: F.visible | F.enabled,
      });
      taps.length = 0;
      this.alert.forEach((button, i) => {
        add('Button', [57, 409 + 56 * i, 345, 457 + 56 * i], { d: button.words }, () => {
          this.alert = undefined;
          button.then();
          if (button.restarts) this.restarted = false;
        });
      });
    }
    const hash = JSON.stringify(nodes.map((n) => [n.c, n.id, n.b]));
    const tree: Tree = {
      windows: [
        {
          type: 1,
          pkg: 'com.apple.Preferences',
          layer: 0,
          b: [0, 0, W, H],
          active: true,
          focused: true,
        },
      ],
      nodes,
      truncated: false,
      elapsedMs: 1,
      hash,
    };
    return { tree, taps, drags };
  }

  /** False from an answer that restarts the phone until the restart came: a touch then is the test's fault. */
  restarted = true;

  open(page: SettingsPage) {
    this.opened.push(page);
    this.page =
      {
        language_region: 'language',
        apps: 'apps',
        display: 'display',
        accessibility: 'accessibility',
      }[page as string] ?? '';
    this.offset = 0;
    this.editing = false;
    this.deleted = [];
    this.alert = undefined;
    return Promise.resolve();
  }
  read() {
    if (!this.restarted) throw new Error('a read before the restart was waited for');
    if (this.gliding !== undefined && this.halfway)
      [this.offset, this.gliding, this.halfway] = [this.gliding, undefined, false];
    const { tree } = this.screen();
    if (this.gliding !== undefined) this.halfway = true;
    return Promise.resolve(tree);
  }
  tap(at: Point) {
    if (!this.restarted) throw new Error('a tap before the restart was waited for');
    if (this.gliding !== undefined) {
      [this.gliding, this.halfway] = [undefined, false];
      return Promise.resolve();
    }
    const hit = this.screen().taps.find(
      ({ b }) => at.x >= b[0] && at.x <= b[2] && at.y >= b[1] && at.y <= b[3],
    );
    hit?.then();
    return Promise.resolve();
  }
  drag(path: Path) {
    const from = path[0];
    const to = path.at(-1);
    if (!from || !to) return Promise.resolve();
    const handle = this.screen().drags.find(
      ({ b }) => from.x >= b[0] && from.x <= b[2] && from.y >= b[1] && from.y <= b[3],
    );
    if (handle) {
      const ids = this.phone.languages;
      const to_ = Math.max(
        0,
        Math.min(ids.length - 1, Math.floor((to.y - TOP + this.offset) / ROW)),
      );
      this.ask([
        {
          words: 'Devam',
          then: () => {
            const rest = ids.filter((id) => id !== handle.id);
            rest.splice(to_, 0, handle.id);
            this.phone.languages = rest;
          },
          restarts: true,
        },
      ]);
      return Promise.resolve();
    }
    const most = Math.max(0, this.rows().length * ROW - (H - TOP));
    const to_ = Math.max(0, Math.min(most, this.offset + (from.y - to.y) * this.fling));
    if (this.glide)
      [this.offset, this.gliding, this.halfway] = [(this.offset + to_) / 2, to_, false];
    else this.offset = to_;
    return Promise.resolve();
  }
  restarting(at: Point, maybe = false) {
    void this.tap(at);
    if (this.restarted && maybe) return Promise.resolve();
    if (this.restarted)
      throw new Error('a restart was waited for where the answer restarted nothing');
    this.restarted = true;
    this.restarts++;
    return Promise.resolve();
  }
}

const phone = (o: Partial<Phone> = {}): Phone => ({
  inspector: false,
  assistive: false,
  lock: '30s',
  languages: ['tr-TR', 'en-TR'],
  region: 'TR',
  ...o,
});

/** An iPhone's hands, which open a page by its own link: to the page `pages` names for it. */
class FakePhoneSettings extends FakeSettings {
  links: string[] = [];
  constructor(
    phone: Phone,
    readonly pages: Record<string, string>,
  ) {
    super(phone);
  }
  link(url: string) {
    this.links.push(url);
    this.page = this.pages[url] ?? '';
    this.offset = 0;
    return Promise.resolve();
  }
}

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

  it('touches a row once the list holds still, as one still gliding takes a touch as a stop', async () => {
    const p = phone();
    const h = new FakeSettings(p);
    h.glide = true;
    await setWhole(h, 'tr_TO (languages tr-TO, en-TO)');
    expect(p).toMatchObject({ region: 'TO', languages: ['tr-TO', 'en-TO'] });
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
