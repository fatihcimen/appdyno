import type { SettingsPage } from '@appdyno/core';
import { NODE_FLAGS as F, type Point, type Tree, type WireNode } from '@appdyno/protocol';
import type { Path, SettingsHands } from '../src/settings-app.js';

/**
 * The pages of an iPhone's Settings that its Wi-Fi proxy and a CA's trust stand on, as a runner read them on iOS 27.2.1
 * in Turkish: the ids iOS gives, the words only in the phone's language, and what a touch there does.
 */
const [W, H, BAR, ROW] = [428, 926, 101, 52];
type Box = [number, number, number, number];
type Placed = { b: Box; then: () => unknown };

export const WIFI = {
  network: 'Ev',
  address: '192.0.2.30',
  mask: '255.255.255.0',
  mode: 0 as 0 | 1 | 2,
  server: '',
  port: '',
  auth: false,
};
export type Profile = { id: string; name: string; trusted: boolean };

export class FakeNetworkSettings implements SettingsHands {
  page = '';
  offset = 0;
  /** What was touched, by the words or the id of what stands there: a touch on nothing is none. */
  touched: string[] = [];
  opened: string[] = [];
  /** No network is joined where it is off. */
  joined = true;
  /** How many reads the network's row stands without its button. */
  settling = 0;
  /** What Save writes: nothing, where it does not keep it. */
  keeps = true;
  /** A page this iOS draws otherwise: without the ids its rows are known by. */
  bare = false;
  profiles: Profile[] = [{ id: 'com.example.other', name: 'Another CA', trusted: true }];
  queued: Profile | undefined;
  /** The phone's passcode is asked for before a profile goes on, and typed by a person after that many looks. */
  passcodeAfter: number | undefined;
  private draft = { ...WIFI };
  /** What comes over the page as it is read, by the count of reads so far: an alert no walk asked for. */
  comes: ((read: number) => FakeNetworkSettings['alert']) | undefined;
  reads = 0;
  /** `title`: one of the system's own, over whatever app is open. */
  alert: { words: string[]; then: () => void; title?: string } | undefined;

  constructor(readonly wifi = { ...WIFI }) {}

  open(page: SettingsPage) {
    this.opened.push(page);
    this.go(page);
    return Promise.resolve();
  }
  link(url: string) {
    this.opened.push(url);
    this.go(url.endsWith('CERT_TRUST_SETTINGS') ? 'trust' : '');
    return Promise.resolve();
  }
  /** The phone takes a profile as downloaded, and says so over whatever is open. */
  queue(p: Omit<Profile, 'trusted'>) {
    this.queued = { ...p, trusted: false };
    this.alert = { title: 'Profil İndirildi', words: ['Kapat'], then: () => undefined };
  }
  private go(page: string) {
    this.page = page;
    this.offset = 0;
  }

  private screen() {
    const nodes: WireNode[] = [];
    const taps: Placed[] = [];
    const add = (c: string, b: Box, o: Partial<WireNode> = {}, then?: () => unknown) => {
      nodes.push({ p: 0, w: 0, c, b, f: F.visible | F.enabled | (then ? F.clickable : 0), ...o });
      if (then && (o.f ?? F.enabled) & F.enabled)
        taps.unshift({
          b,
          then: () => {
            this.touched.push(o.id ?? o.d ?? c);
            then();
          },
        });
    };
    const bar = (title: string, back = true, right?: string, on = true, then?: () => void) => {
      add('NavigationBar', [0, 47, W, BAR], { id: title });
      if (back) add('Button', [20, 47, 64, 91], { id: 'BackButton', d: 'Geri' }, () => undefined);
      if (right)
        add(
          'Button',
          [336, 51, 404, 87],
          { d: right, f: F.visible | F.clickable | (on ? F.enabled : 0) },
          then,
        );
    };
    const own = (id: string) => (this.bare ? {} : { id });
    let y = 136 - this.offset;
    const row = (c: string, o: Partial<WireNode>, then?: () => unknown) => {
      const b: Box = [20, y, 408, y + ROW];
      add(c, b, o, then);
      y += ROW;
      return b;
    };
    /** A switch the width of its row, its knob a switch of its own. */
    const toggle = (o: Partial<WireNode>, on: boolean, flip: () => void) => {
      const f = F.visible | F.enabled | F.clickable | F.checkable | (on ? F.checked : 0);
      const b = row('Switch', { ...o, f, t: on ? '1' : '0' });
      add('Switch', [327, b[1] + 10, 390, b[3] - 10], { f, t: on ? '1' : '0' }, flip);
    };
    const w = this.wifi;
    switch (this.page) {
      case 'wifi': {
        bar('Wi‑Fi');
        toggle({ ...own('wifiSettings.powerToggle'), d: 'Wi‑Fi' }, true, () => undefined);
        if (this.joined) {
          const b = row('Button', {
            ...own('wifiSettings.currentNetworkConnected'),
            d: `${w.network}, Güvenli Ağ`,
          });
          // on a phone just woken the row stands before the button to its page does
          if (this.settling > 0) this.settling--;
          else
            add('Button', [362, b[1] + 13, 388, b[3] - 13], { id: 'info.circle' }, () =>
              this.go('network'),
            );
        }
        for (let i = 0; i < 9; i++) {
          const b = row('Button', { ...own('wifiSettings.otherNetworkCell'), d: `Komşu ${i}` });
          add('Button', [362, b[1] + 13, 388, b[3] - 13], { id: 'info.circle' }, () =>
            this.go('theirs'),
          );
        }
        break;
      }
      case 'network':
        bar(w.network);
        row('Button', { ...own('wifiSettings.forgetButton'), d: 'Bu Ağı Unut' }, () =>
          this.go('forgotten'),
        );
        row('Button', { d: 'Parola' }, () => this.go('password'));
        for (let i = 0; i < 10; i++) row('StaticText', { d: `Satır ${i}` });
        row('StaticText', { ...own('networkDetails.ipAddressCell'), d: `IP Adresi, ${w.address}` });
        row('StaticText', { ...own('networkDetails.subnetMaskCell'), d: `Alt Ağ, ${w.mask}` });
        row('StaticText', { ...own('networkDetails.routerCell'), d: 'Yöneltici, 192.0.2.1' });
        row('Button', { ...own('networkDetails.configureDNSButton'), d: 'DNS, Otomatik' }, () =>
          this.go('dns'),
        );
        row('StaticText', { d: 'HTTP Proxy' });
        row('Button', { d: 'Proxy’yi Ayarla' }, () => {
          this.draft = { ...w };
          this.go('proxy');
        });
        break;
      case 'proxy': {
        const d = this.draft;
        const manual = d.mode !== 1 || (d.server !== '' && d.port !== '');
        const changed = JSON.stringify(d) !== JSON.stringify(w);
        bar('Proxy’yi Ayarla', true, 'Kaydet', manual && changed, () => {
          if (this.keeps)
            Object.assign(w, d.mode === 1 ? d : { ...d, server: '', port: '', auth: false });
          this.go('network');
        });
        (['Kapalı', 'Elle', 'Otomatik'] as const).forEach((words, i) =>
          row(
            'Button',
            {
              d: words,
              f: F.visible | F.enabled | F.clickable | (d.mode === i ? F.selected : 0),
            },
            () => (d.mode = i as 0 | 1 | 2),
          ),
        );
        if (d.mode !== 1) break;
        for (const field of ['server', 'port'] as const) {
          const b = row('Cell', {});
          add('TextField', [106, b[1] + 15, 388, b[3] - 15], {
            f: F.visible | F.enabled | F.editable,
            ...(d[field] && { t: d[field] }),
          });
        }
        toggle({ d: 'Kimlik Doğrulama' }, d.auth, () => (d.auth = !d.auth));
        break;
      }
      case 'device_management':
        bar('VPN ve Aygıt Yönetimi');
        row('Cell', { id: 'VPN', d: 'VPN' });
        for (const p of [...(this.queued ? [this.queued] : []), ...this.profiles])
          row('Cell', own(p.id), () => this.go(p === this.queued ? 'sheet' : 'theirs'));
        break;
      case 'sheet':
      case 'warning':
        bar(this.page === 'sheet' ? 'Profili Yükle' : 'Uyarı', false, 'Yükle', true, () => {
          if (this.page === 'warning')
            this.alert = { words: ['Vazgeç', 'Yükle'], then: () => this.install() };
          else this.go(this.passcodeAfter === undefined ? 'warning' : 'passcode');
        });
        add('Button', [24, 51, 60, 87], { d: 'Vazgeç' }, () => this.go('device_management'));
        break;
      case 'passcode':
        // its field and its digits, and no way on but the person's
        bar('Parolayı Girin', false);
        add('SecureTextField', [100, 200, 328, 240], { f: F.visible | F.enabled | F.password });
        break;
      case 'installed':
        bar('Profil Yüklendi', false, 'Bitti', true, () => this.go('device_management'));
        break;
      case 'trust':
        bar('Sertifika Güven Ayarları');
        for (const p of this.profiles)
          toggle({ id: p.name, d: p.name }, p.trusted, () => {
            if (p.trusted) p.trusted = false;
            else this.alert = { words: ['Vazgeç', 'Sürdür'], then: () => (p.trusted = true) };
          });
    }
    if (this.alert) {
      const { words, then, title } = this.alert;
      const over = title === undefined ? {} : { w: 1 };
      taps.length = 0;
      add('Alert', [54, 383, 374, 556], { d: title ?? 'Yükle', ...over });
      words.forEach((d, i) => {
        const wide = 288 / words.length;
        add('Button', [70 + wide * i, 492, 70 + wide * (i + 1), 540], { d, ...over }, () => {
          this.alert = undefined;
          if (i === words.length - 1) then();
        });
      });
    }
    const windows: Tree['windows'] = [
      {
        ...{ type: 1, pkg: 'com.apple.Preferences', layer: 0, b: [0, 0, W, H] as Box },
        ...{ active: true, focused: true },
      },
      ...(this.alert?.title !== undefined
        ? [
            {
              ...{ type: 1, pkg: 'com.apple.springboard', layer: 1 },
              ...{ b: [54, 383, 374, 556] as Box, active: true, focused: true },
            },
          ]
        : []),
    ];
    const tree: Tree = {
      ...{ windows, nodes, truncated: false, elapsedMs: 1 },
      hash: JSON.stringify(nodes.map((n) => [n.c, n.id, n.b, n.d, n.f])),
    };
    return { tree, taps, height: y + this.offset };
  }

  private install() {
    if (this.queued) this.profiles.push(this.queued);
    this.queued = undefined;
    this.go('installed');
  }

  read() {
    this.reads++;
    if (this.comes) this.alert = this.comes(this.reads);
    if (this.page === 'passcode' && this.passcodeAfter !== undefined && this.passcodeAfter-- <= 0) {
      this.passcodeAfter = undefined;
      this.go('warning');
    }
    return Promise.resolve(this.screen().tree);
  }
  tap(at: Point) {
    this.at(at)?.then();
    return Promise.resolve();
  }
  private at = (p: Point) =>
    this.screen().taps.find(({ b }) => p.x >= b[0] && p.x <= b[2] && p.y >= b[1] && p.y <= b[3]);
  type(at: Point, text: string) {
    const fields = this.screen()
      .tree.nodes.filter((n) => n.c === 'TextField')
      .map((n) => n.b[1] <= at.y && at.y <= n.b[3]);
    this.touched.push('field');
    if (fields[0]) this.draft.server = text;
    else if (fields[1]) this.draft.port = text;
    else throw new Error('typed into nothing');
    return Promise.resolve();
  }
  drag(path: Path) {
    const [from, to] = [path[0], path.at(-1)];
    const most = Math.max(0, this.screen().height - H);
    if (from && to) this.offset = Math.max(0, Math.min(most, this.offset + from.y - to.y));
    return Promise.resolve();
  }
  restarting(): Promise<void> {
    throw new Error('nothing here restarts the phone');
  }
}
