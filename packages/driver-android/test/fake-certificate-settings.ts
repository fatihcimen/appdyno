import { must } from '@appdyno/core';
import { NODE_FLAGS, type ActParams, type Tree, type WireNode } from '@appdyno/protocol';
import type { Adb } from '../src/adb.js';

/** A user CA as Settings lists it: by its name, and by its SHA-256 once opened. */
export type Listed = { name: string; sha256: string };

export const PICKER = 'com.example.files';
export const ENGLISH = {
  encryption_and_credential_settings_title: 'Encryption & credentials',
  credentials_install: 'Install a certificate',
  ca_certificate: 'CA certificate',
  certificate_warning_install_anyway: 'Install anyway',
  trusted_credentials_remove_label: 'Uninstall',
  trusted_credentials_remove_confirmation: 'Permanently remove the user CA certificate?',
  root_downloads: 'Downloads',
  drawer_open: 'Show roots',
};
/** The words a phone in Turkish has for them, as read on one. */
export const TURKISH: typeof ENGLISH = {
  encryption_and_credential_settings_title: 'Şifreleme ve kimlik bilgileri',
  credentials_install: 'Sertifika yükleme',
  ca_certificate: 'CA sertifikası',
  certificate_warning_install_anyway: 'Yine de yükle',
  trusted_credentials_remove_label: 'Kaldır',
  trusted_credentials_remove_confirmation: 'Kullanıcı CA sertifikası kalıcı olarak kaldırılsın mı?',
  root_downloads: 'İndirilenler',
  drawer_open: 'Kök dizinleri göster',
};

type Shown =
  | 'app'
  | 'security'
  | 'credentials'
  | 'install'
  | 'warning'
  | 'lock'
  | 'picker'
  | 'users'
  | 'opened'
  | 'asked';
type Row = {
  id?: string;
  c?: string;
  t?: string;
  d?: string;
  f?: number;
  in?: string;
  tap?: () => void;
};

const ACTIVITY: Record<Shown, string> = {
  app: 'com.example.app/.MainActivity',
  security: 'com.android.settings/.Settings$MoreSecurityPrivacySettingsActivity',
  credentials: 'com.android.settings/.SubSettings',
  install: 'com.android.settings/.SubSettings',
  warning: 'com.android.settings/.security.InstallCaCertificateWarning',
  lock: 'com.android.settings/.password.ConfirmDeviceCredentialActivity',
  picker: `${PICKER}/com.android.documentsui.picker.PickActivity`,
  users: 'com.android.settings/.Settings$TrustedCredentialsSettingsActivity',
  opened: 'com.android.settings/.Settings$TrustedCredentialsSettingsActivity',
  asked: 'com.android.settings/.Settings$TrustedCredentialsSettingsActivity',
};
const SHOWN = NODE_FLAGS.visible | NODE_FLAGS.enabled;
const ROW = 100;
/** How many rows a page shows at once. */
const FITS = 8;

/**
 * A phone's Settings and its picker of files as an emulator's were read on API 37, a page at a time: each touch is
 * matched to the row under it, so that one that misses, or lands on what stands over a page, is seen.
 */
export class FakeCertificateSettings {
  readonly cas: Listed[] = [];
  readonly files = new Map<string, string>();
  readonly touched: string[] = [];
  readonly sent: string[] = [];
  page: Shown = 'app';
  words: Partial<typeof ENGLISH> = ENGLISH;
  /** Where the picker was last left. */
  root = 'Recent';
  /** What stands in the way of an install until a person types it. */
  lock = false;
  /** Another app's page comes over all of it at this read of the screen, from 1. */
  comes = 0;
  /** A banner over the page's first rows, for so many reads. */
  banner = 0;
  reads = 0;
  /** The SHA-256 of the CA in each file on this Mac. */
  readonly macFiles = new Map<string, string>();
  private drawer = false;
  private down = 0;
  private at = 0;

  constructor(readonly name: string) {}

  /** What the person does at the phone's own prompt: it then goes on to the picker. */
  typeLock(drawer = false) {
    this.show('picker');
    this.drawer = drawer;
  }

  get adb() {
    return {
      exec: (_: string, command: string) => Promise.resolve(this.exec(command)),
      run: ([, , , from = '', to = '']: string[]) => {
        this.files.set(must(to.split('/').at(-1), 'a file'), this.macFiles.get(from) ?? '');
        return Promise.resolve('1 file pushed');
      },
    } as unknown as Adb;
  }

  private show(page: Shown) {
    this.page = page;
    this.down = 0;
    this.drawer = false;
  }

  private exec(command: string) {
    this.sent.push(command);
    if (command.includes('force-stop')) {
      // the picker stands in the task of Settings, and stays where its own app is not ended
      if (this.page !== 'app' && (this.page !== 'picker' || command.includes(PICKER)))
        this.show('app');
      return '';
    }
    if (command.includes('am start')) {
      this.show(command.includes('TRUSTED_CREDENTIALS_USER') ? 'users' : 'security');
      return 'Status: ok\nComplete\n';
    }
    if (command.startsWith('dumpsys activity'))
      return `topResumedActivity=ActivityRecord{1 u0 ${ACTIVITY[this.page]} t2}`;
    if (command.includes('OPEN_DOCUMENT'))
      return `${PICKER}/com.android.documentsui.picker.PickActivity\n`;
    if (command.includes('overlay lookup'))
      return [
        ...command.matchAll(/echo "(\w+)=\$\(cmd overlay lookup \S+ \S+ \S+ \S+:string\/(\w+)/g),
      ]
        .map(([, key, word]) => `${key ?? ''}=${this.words[word as keyof typeof ENGLISH] ?? ''}`)
        .join('\n');
    const gone = /^rm -f \S+\/(\S+)$/.exec(command)?.[1];
    if (gone) this.files.delete(gone);
    return '';
  }

  private rows(): Row[] {
    const w = this.words;
    const title = (t: string | undefined, tap: () => void, more: Row = {}): Row => ({
      id: 'android:id/title',
      t: t ?? 'Something else',
      tap,
      ...more,
    });
    const to = (page: Shown) => () => {
      this.show(page);
    };
    const cleared = () => this.touched.push('CLEARED');
    switch (this.page) {
      case 'app':
      case 'lock':
        return [];
      case 'security':
        return [
          ...Array.from({ length: 10 }, (_, i) => title(`Row ${i}`, () => undefined)),
          title(w.encryption_and_credential_settings_title, to('credentials')),
        ];
      case 'credentials':
        return [title(w.credentials_install, to('install')), title('Clear credentials', cleared)];
      case 'install':
        return [title(w.ca_certificate, to('warning'))];
      case 'warning':
        return [
          // a theme writes its buttons in capitals, by the phone's language
          {
            c: 'android.widget.Button',
            t: w.certificate_warning_install_anyway
              ?.toLocaleUpperCase('tr')
              .replaceAll('İ', w === TURKISH ? 'İ' : 'I'),
            tap: to(this.lock ? 'lock' : 'picker'),
          },
          { c: 'android.widget.Button', t: 'DON’T INSTALL', tap: to('install') },
        ];
      case 'picker':
        return this.pickerRows(title);
      case 'users':
        return this.cas.map((ca, i) => ({
          id: 'com.android.settings:id/trusted_credential_subject_primary',
          t: ca.name,
          tap: () => {
            this.at = i;
            this.page = 'opened';
          },
        }));
      case 'opened':
        return [
          { id: 'android:id/sha256_fingerprint', t: this.cas[this.at]?.sha256 ?? '' },
          {
            id: 'android:id/button2',
            c: 'android.widget.Button',
            t: w.trusted_credentials_remove_label,
            tap: () => (this.page = 'asked'),
          },
          {
            id: 'android:id/button1',
            c: 'android.widget.Button',
            t: 'OK',
            tap: () => (this.page = 'users'),
          },
        ];
      case 'asked':
        return [
          { id: 'android:id/message', t: w.trusted_credentials_remove_confirmation },
          { id: 'android:id/button2', c: 'android.widget.Button', t: 'Cancel' },
          {
            id: 'android:id/button1',
            c: 'android.widget.Button',
            t: 'OK',
            tap: () => {
              this.cas.splice(this.at, 1);
              this.page = 'users';
            },
          },
        ];
    }
  }

  private pickerRows(title: (t: string | undefined, tap: () => void, more?: Row) => Row): Row[] {
    const covered = this.drawer ? SHOWN | NODE_FLAGS.notImportant : SHOWN;
    const roots = ['Recent', this.words.root_downloads].map((root) =>
      title(
        root,
        () => {
          this.show('picker');
          this.root = root === 'Recent' ? 'Recent' : 'Downloads';
        },
        { in: 'roots_list' },
      ),
    );
    const files = this.root === 'Recent' ? [] : [...this.files.keys()].sort();
    return [
      {
        c: 'android.widget.ImageButton',
        d: this.words.drawer_open,
        f: covered,
        tap: () => (this.drawer = true),
      },
      ...(this.drawer ? roots : []),
      ...files.map((name) =>
        title(
          name,
          () => {
            // a drawer opened over the files takes the touch
            if (this.drawer) return void this.touched.push('THROUGH THE DRAWER');
            this.cas.push({ name: this.name, sha256: this.files.get(name) ?? '' });
            this.show('install');
          },
          { f: covered },
        ),
      ),
    ];
  }

  readonly hands = {
    tree: () => {
      this.reads++;
      if (this.comes && this.reads >= this.comes) return Promise.resolve(this.alert());
      return Promise.resolve(this.tree());
    },
    act: (a: ActParams) => {
      if (this.comes && this.reads >= this.comes) this.touched.push('THE ALERT');
      else if (this.banner > 0) this.touched.push('THE BANNER');
      else if (a.kind === 'gesture') this.down += FITS - 2;
      else if (a.kind === 'tap') {
        const row = this.placed().find(({ y }) => a.y >= y && a.y < y + ROW)?.row;
        this.touched.push(row?.t ?? row?.d ?? 'NOTHING');
        row?.tap?.();
      }
      return Promise.resolve();
    },
  };

  private placed() {
    const rows = this.rows();
    this.down = Math.max(0, Math.min(this.down, rows.length - FITS));
    return rows.slice(this.down, this.down + FITS).map((row, i) => ({ row, y: 200 + i * ROW }));
  }

  private tree(): Tree {
    const pkg = must(ACTIVITY[this.page].split('/')[0], 'a package');
    const list = this.page === 'users' ? 'cert_list' : 'recycler_view';
    const node = (p: number, n: Partial<WireNode>): WireNode => ({
      p,
      w: 0,
      c: 'android.view.View',
      b: [0, 200, 1000, 200 + FITS * ROW],
      f: SHOWN,
      ...n,
    });
    const banner = this.banner > 0;
    if (banner) this.banner--;
    return {
      windows: [
        { type: 1, pkg, layer: 0, b: [0, 0, 1000, 2000], active: true, focused: true },
        {
          type: 3,
          pkg: 'com.android.systemui',
          layer: 1,
          b: [0, 0, 1000, banner ? 900 : 100],
          active: false,
          focused: false,
        },
      ],
      nodes: [
        node(-1, { c: 'androidx.recyclerview.widget.RecyclerView', id: `x:id/${list}` }),
        node(-1, { id: 'x:id/roots_list' }),
        ...this.placed().map(
          ({ row: { c = 'android.widget.TextView', id, t, d, f, in: under }, y }) =>
            node(under ? 1 : 0, {
              c,
              b: [0, y, 1000, y + ROW],
              ...(id && { id }),
              ...(t && { t }),
              ...(d && { d }),
              ...(f && { f }),
            }),
        ),
      ],
      truncated: false,
      elapsedMs: 1,
      hash: '',
    };
  }

  private alert(): Tree {
    const node = (c: string, t: string, y: number): WireNode => ({
      p: -1,
      w: 0,
      c: `android.widget.${c}`,
      t,
      b: [0, y, 1000, y + ROW],
      f: SHOWN,
    });
    return {
      ...this.tree(),
      windows: [
        {
          type: 1,
          pkg: 'com.example.account',
          layer: 5,
          b: [0, 0, 1000, 2000],
          active: true,
          focused: true,
        },
      ],
      nodes: [
        node('TextView', 'Someone is signing in', 200),
        node('Button', 'Deny', 300),
        node('Button', 'Allow', 400),
      ],
    };
  }
}
