import { AlertOver, leavingAfter, PasscodeWanted, sleep, type ActOptions } from '@appdyno/core';
import {
  DeviceError,
  NODE_FLAGS,
  type ActParams,
  type Point,
  type Tree,
  type WireNode,
} from '@appdyno/protocol';
import { amStartError, shq } from './adb.js';

/** What a walk through the phone's Settings takes of it: its screen, read, and a finger on it. */
export type SettingsHands = {
  tree(): Promise<Tree>;
  act(action: ActParams, opts?: ActOptions): Promise<unknown>;
};

const SETTINGS = 'com.android.settings';
/**
 * What the walk looks for, each by the name the system's Settings has for it: the phone says the word itself, in its own
 * language. Read on API 36 and 37; one without it leaves the walk where it stands.
 */
const WORDS = {
  encryption: `${SETTINGS}:string/encryption_and_credential_settings_title`,
  install: `${SETTINGS}:string/credentials_install`,
  ca: `${SETTINGS}:string/ca_certificate`,
  anyway: `${SETTINGS}:string/certificate_warning_install_anyway`,
  uninstall: `${SETTINGS}:string/trusted_credentials_remove_label`,
  forGood: `${SETTINGS}:string/trusted_credentials_remove_confirmation`,
  downloads: 'com.android.providers.downloads:string/root_downloads',
};
/** The page the way to an install begins at: Android 14's own, and the one it was a part of before. */
const PAGES = [
  `-n '${SETTINGS}/.Settings$MoreSecurityPrivacySettingsActivity'`,
  '-a android.settings.SECURITY_SETTINGS',
];
/** The CAs a person added, a tab of Trusted credentials, on a task of its own. */
const USER_CAS = '-f 0x10008000 -a com.android.settings.TRUSTED_CREDENTIALS_USER';
/** The pages that ask for the screen lock, by their activities: the system's own prompt stands over the first. */
const ASKS_LOCK = /ConfirmDeviceCredential|ConfirmLock(Password|Pattern|Pin)/;
const DOWNLOAD = '/sdcard/Download';
/** What a page's rows stand in, which a drag moves. */
const LISTS = /(RecyclerView|ListView|GridView|ScrollView)$/;

const PAGE_MS = 8_000;
const LOOK_MS = 250;
/** How far a page is looked down for a row: a person's Downloads may be long. */
const SCROLLS = 40;
/** A finger that stops before it lifts, so that a list stops with it. */
const DRAG_MS = 300;
const STOPS_MS = 150;

/** A word as a page may write it: a button may show it in capitals, which change more than case in Turkish or Greek. */
const plain = (s = '') =>
  s.toUpperCase().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim();
const same = (n: WireNode, word: string | undefined) => !!word && plain(n.t ?? n.d) === plain(word);
const idOf = (n: WireNode) => n.id?.split('/')[1];
const centre = ({ b: [l, t, r, b] }: WireNode): Point => ({
  x: Math.round((l + r) / 2),
  y: Math.round((t + b) / 2),
});

/** The window a touch goes to, by its app, with what it shows. */
class Page {
  readonly pkg: string;
  /** What a person sees and a finger reaches: not what a drawer opened over it covers. */
  readonly shown: WireNode[];
  readonly all: WireNode[];
  readonly mark: string;

  private constructor(
    private readonly tree: Tree,
    private readonly at: number,
  ) {
    this.pkg = tree.windows[at]?.pkg ?? '';
    this.all = tree.nodes.filter((n) => n.w === at);
    this.shown = this.all.filter(
      (n) => n.f & NODE_FLAGS.visible && !(n.f & NODE_FLAGS.notImportant && (n.t ?? n.d)),
    );
    this.mark = JSON.stringify(this.shown.map((n) => [n.t, n.b]));
  }

  static of(tree: Tree) {
    const focused = tree.windows.findIndex((w) => w.focused);
    return new Page(tree, focused < 0 ? tree.windows.findIndex((w) => w.type === 1) : focused);
  }

  /** The window drawn over this one where a finger would go, as a banner is. */
  over(p: Point) {
    const layer = this.tree.windows[this.at]?.layer ?? 0;
    const i = this.tree.windows.findIndex(
      ({ layer: l, b: [x, y, r, b] }) => l > layer && p.x >= x && p.x < r && p.y >= y && p.y < b,
    );
    return i < 0 ? undefined : new Page(this.tree, i);
  }

  under(n: WireNode, id: string): boolean {
    const parent = this.tree.nodes[n.p];
    return !!parent && (idOf(parent) === id || this.under(parent, id));
  }

  /** What stands there, for a person to be told: its words, whose it is, and its buttons. */
  asAlert(): DeviceError {
    const words = this.shown.flatMap((n) =>
      n.c.endsWith('Button') ? [] : [(n.t ?? '').trim()].filter(Boolean),
    );
    const buttons = this.shown.filter((n) => n.c.endsWith('Button')).map((n) => n.t ?? n.d ?? '');
    const said = words[0] ? `"${words[0].slice(0, 120)}"` : 'whose words only a screenshot shows';
    return new AlertOver(`${said} (${this.pkg || 'the system'})`, buttons.filter(Boolean));
  }
}
type Find = (p: Page) => WireNode | undefined;

/** The file an install picks, in the phone's Download folder: named by the CA, so that no other is ever taken for it. */
const fileOf = (sha256: string) =>
  `appdyno-${sha256.replaceAll(':', '').slice(0, 16).toLowerCase()}.crt`;

/**
 * The CAs a person added to a phone, driven in its own Settings as a person's hands would, where no root is: one is
 * told by its SHA-256, which Settings shows for each, and nothing is touched but what the phone's own words or the
 * page's ids name. The screen is read before each touch, which goes out only where that page is in front and nothing
 * stands over it.
 */
export class SettingsCertificates {
  /** The CA whose screen lock a call left asked for on the phone, for the next to go on from. */
  private waits: string | undefined;

  constructor(
    private readonly serial: string,
    private readonly sh: (command: string) => Promise<string>,
    private readonly push: (from: string, to: string) => Promise<unknown>,
    private readonly hands: SettingsHands,
  ) {}

  /** Whether the phone holds it. Where a person has yet to type the screen lock, nothing is opened over that. */
  async trusts(sha256: string, name?: string) {
    if (this.waits === sha256 && (await this.midway()) !== 'left') return false;
    return this.walk(async () => (await this.opened(sha256, name)) !== undefined);
  }

  async add(file: string, sha256: string) {
    const name = fileOf(sha256);
    const at = this.waits === sha256 ? await this.midway() : 'left';
    this.waits = undefined;
    try {
      await this.walk(async () => {
        if (at === 'asks') throw this.asksLock(sha256);
        if (at === 'left') {
          await this.push(file, `${DOWNLOAD}/${name}`);
          await this.toPicker(sha256);
        }
        await this.pick(name, sha256);
      });
    } catch (e) {
      // the file stays for the hands that go on from here, a person's or the caller's, until `remove`
      if (e instanceof DeviceError && e.code === 'UNSUPPORTED')
        throw new DeviceError(e.code, `${e.message}; the file to pick is in Download, ${name}`);
      if (!(e instanceof PasscodeWanted)) await this.forget(sha256);
      throw e;
    }
    await this.forget(sha256);
  }

  async remove(sha256: string, name?: string) {
    this.waits = undefined;
    await this.forget(sha256);
    await this.walk(async () => {
      const words = await this.words();
      if (!(await this.opened(sha256, name))) return;
      // its own fingerprint is read on the very page whose button is touched
      await this.touch(SETTINGS, 'its Uninstall button', (p) =>
        fingerprint(p) === sha256
          ? p.shown.find((n) => /^button\d$/.test(idOf(n) ?? '') && same(n, words.uninstall))
          : undefined,
      );
      await this.touch(SETTINGS, 'its question of an uninstall', (p) =>
        p.shown.some((n) => same(n, words.forGood))
          ? p.shown.find((n) => idOf(n) === 'button1')
          : undefined,
      );
      await this.see(SETTINGS, 'the list of user certificates again', listed);
    });
  }

  /** The file an install picked from, which holds no key; gone from the phone's library with it. */
  private async forget(sha256: string) {
    await this.sh(`rm -f ${DOWNLOAD}/${fileOf(sha256)}`);
  }

  /** `run`, and Settings closed after it, the picker it opened too: what was in front before is in front again. */
  private walk<T>(run: () => Promise<T>) {
    return leavingAfter(run, async () => {
      const top = /([\w.]+)\/\S*PickActivity/.exec(await this.top())?.[1];
      await this.sh(`am force-stop ${SETTINGS}${top ? `; am force-stop ${shq(top)}` : ''}`);
    });
  }

  private top = () =>
    this.sh('dumpsys activity activities | grep -m1 -E "topResumedActivity|mResumedActivity"');

  /** Where an install that waited for the screen lock stands: still asked, at the file, or left by the person. */
  private async midway() {
    const top = await this.top();
    if (ASKS_LOCK.test(top)) return 'asks';
    return /\/\S*PickActivity/.test(top) ? 'picks' : 'left';
  }

  private asksLock(sha256: string) {
    this.waits = sha256;
    return new PasscodeWanted(this.serial, 'to install the certificate');
  }

  private async words(): Promise<Partial<Record<keyof typeof WORDS | 'roots', string>>> {
    const names: Record<string, string> = { ...WORDS };
    const pick = await this.sh(
      "cmd package resolve-activity --brief -a android.intent.action.OPEN_DOCUMENT -t '*/*' -c android.intent.category.OPENABLE | tail -n 1",
    );
    const picker = /^([\w.]+)\//.exec(pick.trim())?.[1];
    if (picker) names.roots = `${picker}:string/drawer_open`;
    const out = await this.sh(
      Object.entries(names)
        .map(
          ([k, at]) =>
            `echo "${k}=$(cmd overlay lookup --user 0 ${at.split(':')[0] ?? ''} ${at} 2>/dev/null | head -n 1)"`,
        )
        .join('; '),
    );
    return Object.fromEntries(
      out.split('\n').flatMap((line) => {
        const [, k = '', word = ''] = /^(\w+)=(.+)$/.exec(line.trim()) ?? [];
        return word && !word.startsWith('Error:') ? [[k, word]] : [];
      }),
    );
  }

  private async open(pages: string[]) {
    let error: string | undefined;
    await this.sh(`am force-stop ${SETTINGS}`);
    for (const page of pages) {
      error = amStartError(await this.sh(`am start -W ${page} 2>&1`));
      if (!error) return;
    }
    throw lost(`the page of its certificates (${String(error)})`);
  }

  /** From Settings' page of what is encrypted to the system's own picker of files, or to where the screen lock is asked. */
  private async toPicker(sha256: string) {
    const words = await this.words();
    const row = (word: string | undefined) => (p: Page) =>
      p.shown.find((n) => idOf(n) === 'title' && same(n, word));
    await this.open(PAGES);
    await this.touch(
      SETTINGS,
      `"${words.encryption ?? 'Encryption & credentials'}"`,
      row(words.encryption),
    );
    await this.touch(SETTINGS, `"${words.install ?? 'Install a certificate'}"`, row(words.install));
    await this.touch(SETTINGS, `"${words.ca ?? 'CA certificate'}"`, row(words.ca));
    await this.touch(SETTINGS, `"${words.anyway ?? 'Install anyway'}"`, (p) =>
      p.shown.find((n) => n.c.endsWith('Button') && same(n, words.anyway)),
    );
    // a phone with a screen lock asks for it here, and goes on to the picker by itself
    const end = Date.now() + PAGE_MS;
    for (;;) {
      const at = await this.midway();
      if (at === 'picks') return;
      if (at === 'asks') throw this.asksLock(sha256);
      if (Date.now() >= end) throw await this.refusal(SETTINGS, "the system's picker of files");
      await sleep(LOOK_MS);
    }
  }

  /** The CA's file, picked in Download, which the picker is taken to where it opened elsewhere. */
  private async pick(name: string, sha256: string) {
    const words = await this.words();
    const picker = /([\w.]+)\/\S*PickActivity/.exec(await this.top())?.[1] ?? '';
    const file: Find = (p) =>
      p.shown.find((n) => idOf(n) === 'title' && n.t === name && !p.under(n, 'roots_list'));
    const root: Find = (p) =>
      p.shown.find(
        (n) => p.under(n, 'roots_list') && idOf(n) === 'title' && same(n, words.downloads),
      );
    const first = await this.see(
      picker,
      'its files',
      (p) => file(p) ?? root(p) ?? p.shown.find((n) => same(n, words.roots)),
    );
    if (!file(first)) {
      if (!root(first))
        await this.touch(picker, `"${words.roots ?? 'Show roots'}"`, (p) =>
          p.shown.find((n) => same(n, words.roots)),
        );
      await this.touch(picker, `"${words.downloads ?? 'Downloads'}"`, root);
    }
    await this.touch(picker, `${name} in Download`, file);
    const end = Date.now() + PAGE_MS;
    while ((await this.top()).includes('PickActivity')) {
      if (Date.now() >= end) throw lost(`an install of ${name}, picked`);
      await sleep(LOOK_MS);
    }
    if ((await this.midway()) === 'asks') throw this.asksLock(sha256);
    await this.see(SETTINGS, 'its page again after the install', (p) => p.shown[0]);
  }

  /** The CA of that SHA-256 opened from the list of those a person added; none where the phone has none of it. */
  private async opened(sha256: string, name?: string) {
    await this.open([USER_CAS]);
    const rows = (p: Page) =>
      p.shown.filter(
        (n) => idOf(n)?.startsWith('trusted_credential_subject') && n.t && (!name || n.t === name),
      );
    let before = '';
    for (let i = 0; i < SCROLLS; i++) {
      const page = await this.still(SETTINGS, 'the list of user certificates', listed);
      if (page.mark === before) return undefined;
      before = page.mark;
      // several may have one name: each is opened, and told by its fingerprint
      for (const [nth] of rows(page).entries()) {
        await this.touch(SETTINGS, 'a user certificate', (p) =>
          listed(p) ? rows(p)[nth] : undefined,
        );
        const open = await this.see(SETTINGS, "a certificate's SHA-256", (p) =>
          fingerprint(p) ? p.all[0] : undefined,
        );
        if (fingerprint(open) === sha256) return open;
        await this.touch(SETTINGS, 'its OK button', (p) =>
          fingerprint(p) ? p.shown.find((n) => idOf(n) === 'button1') : undefined,
        );
      }
      await this.scroll(await this.see(SETTINGS, 'the list of user certificates', listed));
    }
    return undefined;
  }

  /** The page in front once it is `of`'s and `find` finds something on it: nothing is touched. */
  private async see(of: string, what: string, find: Find) {
    const end = Date.now() + PAGE_MS;
    for (;;) {
      const page = await this.page();
      if (page?.pkg === of && find(page)) return page;
      if (Date.now() >= end) throw await this.refusal(of, what);
      await sleep(LOOK_MS);
    }
  }

  /** As `see`, once two reads of it are the same: a list fills as it is read. */
  private async still(of: string, what: string, find: Find) {
    let page = await this.see(of, what, find);
    for (let i = 0; i < SCROLLS; i++) {
      await sleep(LOOK_MS);
      const next = await this.see(of, what, find);
      if (next.mark === page.mark) return next;
      page = next;
    }
    return page;
  }

  /** Touches what `find` finds on `of`'s page, by the read it was found on; a page that stands without it is looked down. */
  private async touch(of: string, what: string, find: Find) {
    let end = Date.now() + PAGE_MS;
    let last = '';
    let scrolls = 0;
    let over: Page | undefined;
    for (;;) {
      const page = await this.page();
      if (page?.pkg === of) {
        const node = find(page);
        over = node && page.over(centre(node));
        if (node && !over) {
          await this.hands.act({ kind: 'tap', ...centre(node) }, { settle: {}, read: 'none' });
          return;
        }
        if (!node && page.mark === last && scrolls < SCROLLS && (await this.scroll(page))) {
          scrolls++;
          end = Date.now() + PAGE_MS;
          last = `after ${page.mark}`;
          continue;
        }
        // the page a scroll left as it was has no more to show
        if (last === `after ${page.mark}`) scrolls = SCROLLS;
        last = page.mark;
      }
      if (Date.now() >= end) throw over?.asAlert() ?? (await this.refusal(of, what));
      await sleep(LOOK_MS);
    }
  }

  /** A page down its list, by the read just made; false where it has none, or something stands over it. */
  private async scroll(page: Page) {
    const list = page.shown
      .filter((n) => !(n.f & NODE_FLAGS.notImportant) && LISTS.test(n.c))
      .sort((a, b) => b.b[3] - b.b[1] - (a.b[3] - a.b[1]))[0];
    if (!list) return false;
    const [l, t, r, b] = list.b;
    const x = Math.round((l + r) / 2);
    const from = { x, y: Math.round(t + (b - t) * 0.8) };
    const to = { x, y: Math.round(t + (b - t) * 0.35) };
    if (page.over(from) ?? page.over(to)) return false;
    const path = [
      { ...from, t: 0 },
      { ...to, t: DRAG_MS },
      { ...to, t: DRAG_MS + STOPS_MS },
    ];
    await this.hands.act({ kind: 'gesture', pointers: [path] }, { settle: {}, read: 'none' });
    return true;
  }

  /** The page in front; none in the moment between two. */
  private async page() {
    try {
      return Page.of(await this.hands.tree());
    } catch (e) {
      if (e instanceof DeviceError && e.code === 'NOT_FOUND') return undefined;
      throw e;
    }
  }

  /** Why the walk stops: what stands over the page is a person's to answer, and any other page the caller's to go on from. */
  private async refusal(of: string, what: string): Promise<DeviceError> {
    const page = await this.page();
    // a question of Settings' own that the walk did not bring is no other: its buttons are a dialog's
    const asks = page?.shown.some((n) => /^button[123]$/.test(idOf(n) ?? ''));
    return page && (page.pkg !== of || asks) ? page.asAlert() : lost(what);
  }
}

const lost = (what: string) =>
  new DeviceError(
    'UNSUPPORTED',
    `the phone's Settings does not show ${what} where appdyno knows it`,
  );
const listed: Find = (p) => p.shown.find((n) => idOf(n) === 'cert_list');
/** The SHA-256 of the certificate a dialog shows. */
const fingerprint = (p: Page) => p.all.find((n) => idOf(n) === 'sha256_fingerprint')?.t?.trim();
