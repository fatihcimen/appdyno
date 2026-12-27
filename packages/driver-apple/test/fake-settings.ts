import { NODE_FLAGS as F, type Point, type Tree, type WireNode } from '@appdyno/protocol';
import type { SettingsPage } from '@appdyno/core';
import type { Path, SettingsHands } from '../src/settings-app.js';

/**
 * Settings as a runner reads it on an iPhone in Turkish, for the tests of the hands that drive it: what each page shows,
 * where, and what a touch or a drag there does.
 */
const W = 402;
const H = 874;
const TOP = 116;
const ROW = 52;
/** The height of a section's letter pinned under the bar, as Select Region's on iOS 27. */
const PINNED = 28;
export type Rect = [number, number, number, number];

/** What an iPhone holds that Settings shows. */
type Phone = {
  inspector: boolean;
  assistive: boolean;
  lock: string;
  lowPower?: boolean;
  languages: string[];
  region: string;
  /** The keyboards by their identifiers, as the Keyboards page lists them: a language added brings its own. */
  keyboards: string[];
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
/** The keyboards of the owner's iPhone Duo, by the ids their rows have. */
export const TURKISH = 'tr_TR@sw=Turkish-Q;hw=Automatic';
export const EMOJI = 'emoji@sw=Emoji';
export const ENGLISH = 'en_US@sw=QWERTY;hw=Automatic';

/**
 * Settings as a runner reads it on a phone in Turkish: ids where iOS 27 gives them, words only in the phone's language,
 * a page longer than the screen scrolled by drags, its questions as alerts, and each change of language a restart.
 */
export class FakeSettings implements SettingsHands {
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
  /** Rows Add Language lists before the languages it adds and as many after, as iOS lists iPhone's own and others. */
  around = 0;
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
  /** A language added brings a keyboard of its own where the phone has none of it, and its removal leaves it. */
  private added(lang: string) {
    const p = this.phone;
    if (!p.keyboards.some((k) => k.startsWith(`${lang}_`)))
      p.keyboards.push(`${lang}_${p.region}@sw=${lang.toUpperCase()};hw=Automatic`);
    return this.regioned(lang);
  }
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
      case 'add': {
        const others = Array.from({ length: this.around }, (_, i) => ({ words: `Dil ${i}` }));
        const addable = ADDABLE.map((lang) => {
          const own = new Intl.DisplayNames([lang], { type: 'language' }).of(lang) ?? lang;
          const keep = new Intl.DisplayNames([this.lang], { type: 'language' }).of(this.lang) ?? '';
          return {
            words: `${own}, ${this.name('language', lang)}`,
            tap: () =>
              this.ask([
                {
                  words: `${own} Kullan`,
                  then: () => (p.languages = [this.added(lang), ...p.languages]),
                  restarts: true,
                },
                {
                  words: `${keep} Kalsın`,
                  then: () => (p.languages = [...p.languages, this.added(lang)]),
                },
              ]),
          };
        });
        return [...others, ...addable, ...others];
      }
      case 'keyboards':
        return [
          ...p.keyboards
            .filter((id) => !this.deleted.includes(id))
            .map((id) => ({ id, words: id.split('@')[0] ?? id, language: id })),
          { id: 'AddNewKeyboard', words: 'Yeni Klavye Ekle…' },
        ];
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
    if (this.page === 'language' || this.page === 'keyboards')
      add('Button', [330, 70, 390, 106], { d: this.editing ? 'Bitti' : 'Düzenle' }, () => {
        if (!this.editing) return void (this.editing = true);
        this.editing = false;
        this.removing = undefined;
        // a keyboard goes at once, with no question and no restart
        if (this.page === 'keyboards') {
          this.phone.keyboards = this.phone.keyboards.filter((id) => !this.deleted.includes(id));
          this.deleted = [];
        } else if (this.deleted.length > 0)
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
    // Select Region's section letter, pinned under the bar once the list scrolls: a touch there chooses nothing
    if (this.page === 'region' && this.offset > 0)
      add(
        'Other',
        [0, TOP, W, TOP + PINNED],
        { d: 'T', f: F.visible | F.enabled },
        () => undefined,
      );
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
  type(): Promise<void> {
    throw new Error('no field here is typed into');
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

export const phone = (o: Partial<Phone> = {}): Phone => ({
  inspector: false,
  assistive: false,
  lock: '30s',
  languages: ['tr-TR', 'en-TR'],
  region: 'TR',
  keyboards: [TURKISH, EMOJI, ENGLISH],
  ...o,
});

/** An iPhone's hands, which open a page by its own link: to the page `pages` names for it. */
export class FakePhoneSettings extends FakeSettings {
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
    this.editing = false;
    this.deleted = [];
    return Promise.resolve();
  }
}
