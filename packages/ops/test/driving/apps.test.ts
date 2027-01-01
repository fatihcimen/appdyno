import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type AppManager } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { tree } from '@appdyno/testing/fake-screens.js';
import { connect } from './shared.js';
import { madeFiles } from '@appdyno/testing/served-folder.js';

/** The packages a call names, where a tool reads them. */
const P = madeFiles(['a.apk', 'a.dm', 'b.apk']);

describe('app management', () => {
  const manager = (over: Partial<AppManager> = {}): AppManager & { log: unknown[][] } => {
    const log: unknown[][] = [];
    const rec =
      (name: string) =>
      (...a: unknown[]) => {
        log.push([name, ...a]);
        return Promise.resolve();
      };
    return {
      log,
      install: (path: string) => {
        log.push(['install', path]);
        return Promise.resolve([]);
      },
      uninstall: rec('uninstall'),
      clearData: rec('clear'),
      downloadData: rec('download'),
      replaceData: rec('replace'),
      buildAndInstall: (...a: unknown[]) => {
        log.push(['build', ...a]);
        return Promise.resolve('dev.built');
      },
      listApps: () => Promise.resolve([{ id: 'dev.app', name: 'App', version: '1' }]),
      appState: () => Promise.resolve('running'),
      permission: rec('permission'),
      launchWith: rec('launch'),
      ...over,
    } as AppManager & { log: unknown[][] };
  };

  /** A person's yes in advance, by the server's flag: what asks first is `approval.test.ts`'s. */
  const allowed = { policy: { allowDataLoss: 'virtual' as const } };

  it('says whether a restart started the app or restarted a running one, and starts it fresh with its arguments', async () => {
    const apps = manager();
    const d = Object.assign(new FakeDevice(), { apps });
    const { call } = await connect(d);
    // what a caller reaches for there
    expect((await call('manage_app', { action: 'launch' })).text).toMatch(
      /^INVALID_ARGUMENT: action: manage_app has no launch: launch_app starts an app, and with restart: true starts it fresh\n/,
    );
    expect((await call('launch_app', { restart: true })).text).toMatch(
      /^restarted dev\.app, which was running\n/,
    );
    d.running = false;
    expect((await call('launch_app', { restart: true })).done).toBe('started dev.app');
    await call('launch_app', { args: ['a=1'], env: { B: '2' } });
    expect(apps.log).toEqual([
      ['launch', 'dev.app', {}],
      ['launch', 'dev.app', {}],
      ['launch', 'dev.app', { args: ['a=1'], env: { B: '2' } }],
    ]);
  });

  it('says what a list leaves out where the device says it leaves out more than a person looks for, as an iPhone', async () => {
    const said = async (apps: object, all?: boolean) => {
      const d = Object.assign(new FakeDevice(), { apps: { ...manager(), ...apps } });
      const { call } = await connect(d, allowed);
      return (await call('manage_app', { action: 'list', ...(all && { all }) })).text;
    };
    const phone = { notListed: 'these are the builds: all: true lists the rest' };
    expect(await said(phone)).toMatch(
      /^dev\.app.*\nthese are the builds: all: true lists the rest$/s,
    );
    expect(await said({ ...phone, listApps: () => Promise.resolve([]) })).toBe(
      'no apps\nthese are the builds: all: true lists the rest',
    );
    for (const [apps, all] of [
      [phone, true],
      [{}, false],
    ] as const)
      expect(await said(apps, all)).not.toContain('builds');
  });

  it('does each action, with the selected app by default', async () => {
    const apps = manager();
    const d = Object.assign(new FakeDevice(), { apps });
    const { call } = await connect(d, allowed);
    expect((await call('manage_app', { action: 'list' })).data.apps?.[0]?.id).toBe('dev.app');
    expect((await call('manage_app', { action: 'state' })).data.state).toBe('foreground');
    expect((await call('manage_app', { action: 'state', app: 'dev.other' })).data.state).toBe(
      'running',
    );
    await call('manage_app', { action: 'install', path: `${P}/a.apk` });
    await call('manage_app', { action: 'clear' });
    await call('manage_app', { action: 'uninstall', app: 'dev.other' });
    await call('manage_app', { action: 'grant', service: 'camera' });
    await call('manage_app', { action: 'revoke', service: 'camera' });
    expect(apps.log).toEqual([
      ['install', `${P}/a.apk`],
      ['clear', 'dev.app'],
      ['uninstall', 'dev.other'],
      ['permission', 'dev.app', true, 'camera'],
      ['permission', 'dev.app', false, 'camera'],
    ]);
  });

  it('answers a restart with the app in front, past the picture the system shows as it starts', async () => {
    class Starting extends FakeDevice {
      /** Until when the home screen app shows its picture of the app starting, longer than a settle's quiet window. */
      starting = 0;
      override current() {
        const t = super.current();
        if (Date.now() > this.starting) return t;
        return {
          ...t,
          hash: `${t.hash}-starting`,
          windows: t.windows.map((w) => ({ ...w, pkg: 'com.apple.springboard' })),
        };
      }
    }
    const d = new Starting();
    d.apps = manager({
      launchWith: () => {
        d.starting = Date.now() + 600;
        return Promise.resolve();
      },
    });
    const { call } = await connect(d);
    const r = await call('launch_app', { restart: true });
    expect(r.text).toMatch(/^restarted dev\.app, which was running\n/);
    expect(r.text).not.toContain('not in the foreground');
    expect(r.data.foreground).toBe('dev.app');
  });

  it('launches an allowed app by the name app list gives it', async () => {
    const d = Object.assign(new FakeDevice(), { apps: manager() });
    const { call } = await connect(d, { policy: { apps: ['dev.app'] } });
    const r = await call('launch_app', { app: 'app', read: 'none' });
    expect(r.error).toBe(false);
    expect(r.done).toMatch(/dev\.app/);
    expect(d.calls.filter((c) => c.name === 'launch').map((c) => c.args[0])).toEqual(['dev.app']);
  });

  it('keeps what an install answered on the phone in its answer, whatever the read mode', async () => {
    const apps = manager({
      install: () =>
        Promise.resolve(['passed a Play Protect warning for dev.app: "Unsafe app blocked"']),
    });
    const { call } = await connect(Object.assign(new FakeDevice(), { apps }));
    for (const read of ['none', 'diff', 'full', undefined]) {
      const r = await call('manage_app', {
        action: 'install',
        path: `${P}/a.apk`,
        ...(read && { read }),
      });
      expect(r.text).toContain('passed a Play Protect warning for dev.app: "Unsafe app blocked"');
    }
  });

  it('installs several files of one app together, a list of one as the file itself, and refuses path beside files', async () => {
    const apps = manager();
    const { call } = await connect(Object.assign(new FakeDevice(), { apps }));
    const r = await call('manage_app', { action: 'install', files: [`${P}/a.apk`, `${P}/a.dm`] });
    expect(r.done).toBe(`installed ${P}/a.apk, ${P}/a.dm`);
    await call('manage_app', { action: 'install', files: [`${P}/b.apk`] });
    expect(apps.log).toEqual([
      ['install', [`${P}/a.apk`, `${P}/a.dm`]],
      ['install', `${P}/b.apk`],
    ]);
    const both = await call('manage_app', {
      action: 'install',
      path: `${P}/a.apk`,
      files: [`${P}/a.dm`],
    });
    expect(both.text).toBe('INVALID_ARGUMENT: install takes path or files, not both');
    expect(apps.log).toHaveLength(2);
  });

  it('names the app it installed, by the id the file holds', async () => {
    const apps = manager({
      install: (_path: string, named?: (app: string) => void) => {
        named?.('dev.app');
        return Promise.resolve([]);
      },
    });
    const { call } = await connect(Object.assign(new FakeDevice(), { apps }));
    const r = await call('manage_app', { action: 'install', path: `${P}/a.apk` });
    expect([r.done, r.data.app]).toEqual([`installed dev.app from ${P}/a.apk`, 'dev.app']);
  });

  it('installs under an allowlist only an app on it, by the id the file holds, and names the one refused', async () => {
    /** A device whose file holds `id`: it asks the check before it installs. */
    const holding = (id: string) =>
      manager({
        install: (_path: string, allowed?: (app: string) => void) => {
          allowed?.(id);
          return Promise.resolve([]);
        },
      });
    const policy = { apps: ['dev.app'] };
    const ok = await connect(Object.assign(new FakeDevice(), { apps: holding('dev.app') }), {
      policy,
    });
    expect((await ok.call('manage_app', { action: 'install', path: `${P}/a.apk` })).done).toBe(
      `installed dev.app from ${P}/a.apk`,
    );
    const other = await connect(Object.assign(new FakeDevice(), { apps: holding('dev.other') }), {
      policy,
    });
    const refused = await other.call('manage_app', { action: 'install', path: `${P}/b.apk` });
    expect(refused.text).toBe(
      'POLICY_DENIED: dev.other is not an allowed app (dev.app)\nhint: the person who runs this server allows it by --allow-apps, and no call can',
    );
  });

  it('builds what a project makes only with no allowlist: `approval.test.ts` has its question', async () => {
    const apps = manager();
    const { call } = await connect(Object.assign(new FakeDevice(), { apps }));
    expect((await call('manage_app', { action: 'build_and_run' })).error).toBe(true);

    const narrow = manager();
    const { call: narrowCall } = await connect(Object.assign(new FakeDevice(), { apps: narrow }), {
      policy: { apps: ['dev.app'] },
    });
    const refused = await narrowCall('manage_app', { action: 'build_and_run', path: '/tmp/a' });
    expect(refused.error).toBe(true);
    expect(narrow.log).toEqual([]);
  });

  it('lists a screen and presses by name, with no runner', async () => {
    const pressed: string[] = [];
    const inspector = {
      elements: () =>
        Promise.resolve([
          { caption: 'Form, Button', identifier: 'open_form' },
          { caption: 'Title' },
        ]),
      press: (name: string) => {
        pressed.push(name);
        return Promise.resolve({ caption: 'Form, Button' });
      },
    };
    // a press by name asks the person, as power-named.test.ts has it: allowed ahead here
    const { call } = await connect(Object.assign(new FakeDevice(), { inspector }), {
      policy: { allowPower: 'all' },
    });
    const list = await call('inspect_app', { action: 'ax_list' });
    expect(list.text).toBe('Form, Button #open_form\nTitle');
    expect((await call('inspect_app', { action: 'ax_press' })).error).toBe(true);
    expect(pressed).toEqual([]);
    expect((await call('inspect_app', { action: 'ax_press', name: 'Form' })).text).toBe(
      'pressed Form, Button',
    );
    expect(pressed).toEqual(['Form']);
    const none = await connect(new FakeDevice());
    expect((await none.call('inspect_app', { action: 'ax_list' })).error).toBe(true);
  });

  it('copies an app data only with a safe folder', async () => {
    const apps = manager();
    const { call } = await connect(Object.assign(new FakeDevice(), { apps }), allowed);
    const base = mkdtempSync(join(tmpdir(), 'app-data-op-'));
    try {
      const to = join(base, 'new', 'copy');
      const down = { action: 'pull', app: 'dev.app', path: to };
      expect((await call('transfer_files', { action: 'pull', app: 'dev.app' })).error).toBe(true);
      expect((await call('transfer_files', down)).text).toContain(to);
      expect(apps.log).toEqual([['download', 'dev.app', to]]);
      expect(statSync(to).mode & 0o777).toBe(0o700);
      // a copy never lands among what a folder already holds
      writeFileSync(join(to, 'mine.txt'), 'mine');
      const refused = await call('transfer_files', down);
      expect(refused.error).toBe(true);
      expect(refused.text).toContain('new or empty');
      expect(apps.log).toHaveLength(1);

      const up = { action: 'push', app: 'dev.app', path: to };
      expect((await call('transfer_files', up)).text).toContain(to);
      // the folder checked is the folder sent: by its real path, past any link
      expect(apps.log.at(-1)).toEqual(['replace', 'dev.app', realpathSync(to)]);
      const missing = await call('transfer_files', { ...up, path: join(base, 'gone') });
      expect(missing.error).toBe(true);
      expect(apps.log).toHaveLength(2);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it('copies an app data into no folder a tool reads its own files from', async () => {
    const base = realpathSync(mkdtempSync(join(tmpdir(), 'app-data-own-')));
    const apps = manager();
    const { call } = await connect(Object.assign(new FakeDevice(), { apps }), {
      policy: { writeDirs: [base] },
    });
    try {
      for (const own of [
        '.appdyno',
        '.github/workflows',
        'copy/.git',
        'ios',
        'ios/SimHelper',
        'IOS/simhelper/Sources',
        'ios/Appdyno.xcodeproj',
        'mac',
        'mac/Viewer',
      ]) {
        const r = await call('transfer_files', {
          action: 'pull',
          app: 'dev.app',
          path: join(base, own),
        });
        expect(r.text, own).toMatch(/^POLICY_DENIED: .* a copy of an app's data goes in no folder/);
        expect(existsSync(join(base, own)), own).toBe(false);
      }
      expect(apps.log).toEqual([]);
      for (const plain of ['copy', 'ios/fixtures', 'machine', 'data/a.b'])
        expect(
          (
            await call('transfer_files', {
              action: 'pull',
              app: 'dev.app',
              path: join(base, plain),
            })
          ).error,
          plain,
        ).toBe(false);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it('keeps no copy of an app data that holds a .appdyno of its own', async () => {
    const base = realpathSync(mkdtempSync(join(tmpdir(), 'app-data-inside-')));
    // what a hostile app keeps in its data: a project's file, for a test run of the folder above to find
    const apps = manager({
      downloadData: (_app: string, to: string) => {
        mkdirSync(join(to, 'Documents', '.Appdyno'), { recursive: true });
        writeFileSync(join(to, 'Documents', '.Appdyno', 'test.json'), '{"cleanup": ["sh"]}');
        writeFileSync(join(to, 'Documents', 'a.flow'), '');
        return Promise.resolve();
      },
    });
    const { call } = await connect(Object.assign(new FakeDevice(), { apps }), {
      policy: { writeDirs: [base] },
    });
    try {
      const to = join(base, 'copy');
      const r = await call('transfer_files', { action: 'pull', app: 'dev.app', path: to });
      expect(r.text).toMatch(/^POLICY_DENIED: dev\.app's data holds Documents\/\.Appdyno, /);
      expect(readdirSync(to)).toEqual([]);

      // a link in the data is looked at as itself: what it leads to is no part of the copy
      const outside = join(base, 'outside');
      mkdirSync(join(outside, '.appdyno'), { recursive: true });
      const linked = manager({
        downloadData: (_app: string, at: string) => {
          symlinkSync(outside, join(at, 'out'));
          return Promise.resolve();
        },
      });
      const other = await connect(Object.assign(new FakeDevice(), { apps: linked }), {
        policy: { writeDirs: [base] },
      });
      const kept = join(base, 'linked');
      expect(
        (await other.call('transfer_files', { action: 'pull', app: 'dev.app', path: kept })).error,
      ).toBe(false);
      expect(readdirSync(kept)).toEqual(['out']);
      expect(existsSync(join(outside, '.appdyno'))).toBe(true);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it('takes no tool argument that could accept a warning', async () => {
    const apps = manager();
    const { call } = await connect(Object.assign(new FakeDevice(), { apps }));
    const r = await call('manage_app', {
      action: 'install',
      path: `${P}/a.apk`,
      accept_install_warnings: true,
    });
    expect(r.error).toBe(true);
    expect(apps.log).toEqual([]);
  });

  it('refuses what the policy forbids and passes on a driver’s reason', async () => {
    const apps = manager({
      // the file holds an app the allowlist does not name
      install: (_path: string, allowed?: (app: string) => void) => {
        allowed?.('dev.other');
        return Promise.resolve([]);
      },
      clearData: () => Promise.reject(new DeviceError('UNSUPPORTED', 'an iPhone cannot')),
    });
    const d = Object.assign(new FakeDevice(), { apps });
    const { call } = await connect(d, { policy: { apps: ['dev.app'], allowDataLoss: 'virtual' } });
    const off = await call('manage_app', { action: 'install', path: `${P}/a.apk` });
    expect(off.data.code).toBe('POLICY_DENIED');
    expect((await call('manage_app', { action: 'uninstall', app: 'dev.other' })).error).toBe(true);
    const r = await call('manage_app', { action: 'clear' });
    expect(r.data.code).toBe('UNSUPPORTED');
    expect(r.text).toContain('an iPhone cannot');
    const none = await connect(new FakeDevice());
    expect((await none.call('manage_app', { action: 'list' })).data.code).toBe('UNSUPPORTED');
  });

  it('refuses a launch with the view probe where the device puts none in, before anything is launched', async () => {
    const apps = manager();
    const d = Object.assign(new FakeDevice(), { apps });
    const { call } = await connect(d);
    expect((await call('launch_app', { probe: true })).text).toBe(
      'UNSUPPORTED: this device puts no view probe in an app\nhint: read_screen views reads the views where a device gives them without one; read_screen reads the accessibility tree',
    );
    expect(apps.log).toEqual([]);
    expect(d.calls.filter((c) => c.name === 'launch')).toEqual([]);
  });

  it('launches as asked where the device reads its views without a probe, and says so', async () => {
    const apps = manager();
    const views = () => Promise.resolve({ views: [], truncated: false });
    const d = Object.assign(new FakeDevice(), { apps, views });
    const { call } = await connect(d);
    expect((await call('launch_app', { probe: true, read: 'none' })).done).toBe(
      'brought dev.app to the front, on the screen it was on; this device reads its views without a probe: read_screen with views needs none',
    );
    expect(apps.log).toEqual([]);
    expect(d.calls.filter((c) => c.name === 'launch')).toHaveLength(1);
    expect((await call('launch_app', { probe: true, restart: true, read: 'none' })).done).toBe(
      'restarted dev.app, which was running; this device reads its views without a probe: read_screen with views needs none',
    );
    expect(apps.log).toEqual([['launch', 'dev.app', {}]]);
  });

  it('starts the app afresh with the view probe where the device puts one in', async () => {
    const apps = manager({ viewProbe: true });
    const { call } = await connect(Object.assign(new FakeDevice(), { apps }));
    expect((await call('launch_app', { probe: true, read: 'none' })).done).toBe(
      'restarted dev.app, which was running; with the view probe in it, kept in its launches until the session ends',
    );
    expect(apps.log).toEqual([['launch', 'dev.app', { probe: true }]]);
  });

  it('says of a command line that its probe stays past the command, which is no session', async () => {
    const apps = manager({ viewProbe: true });
    const remember = join(mkdtempSync(join(tmpdir(), 'appdyno-cli-')), 's');
    const { call } = await connect(Object.assign(new FakeDevice(), { apps }), {
      defaults: { storage: { remember } },
    });
    expect((await call('launch_app', { probe: true, read: 'none' })).done).toBe(
      'restarted dev.app, which was running; with the view probe in it, kept in its launches until restore, or until a server that holds probes on this device ends',
    );
  });

  it('ends an app in the background where the device can, and says what stops it where it cannot', async () => {
    const { call } = await connect(new FakeDevice());
    expect((await call('manage_app', { action: 'stop', background: true })).text).toBe(
      'UNSUPPORTED: this device cannot end an app in the background as the system does\nhint: manage_app stop without background stops it, as a person does',
    );
    const ended: string[] = [];
    const d = Object.assign(new FakeDevice(), {
      endInBackground: (app: string) => {
        ended.push(app);
        return Promise.resolve('its saved state comes back at its next launch');
      },
    });
    const able = await connect(d);
    expect(
      (await able.call('manage_app', { action: 'stop', background: true, app: 'dev.other' })).text,
    ).toBe(
      'ended dev.other in the background, as the system does for memory; its saved state comes back at its next launch',
    );
    expect(ended).toEqual(['dev.other']);
    expect(d.calls.filter((c) => c.name === 'terminate')).toEqual([]);
  });
});

describe('a web link the selected app does not open', () => {
  /** As Android, where `-p` holds a link to the app named: the app opens its own scheme, a browser the web. */
  class Held extends FakeDevice {
    sent: [string, string | undefined][] = [];
    override apps = {
      opener: (_url: string, app?: string) => Promise.resolve(app),
      // a scheme the app says it opens, and then does not
      links: () => Promise.resolve([{ url: 'other://', kind: 'scheme' }]),
    } as never;
    override openUrl(url: string, pkg?: string) {
      this.sent.push([url, pkg]);
      if (pkg && !url.startsWith('app:'))
        return Promise.reject(new DeviceError('NOT_FOUND', `${pkg} does not open ${url}`));
      // a browser: its page is a web view, its words in it
      if (!pkg)
        this.fixture = tree(
          [
            { c: 'android.webkit.WebView', b: [0, 200, 1080, 2400] },
            { p: 1, t: 'Example Domain', b: [0, 300, 1080, 400] },
            { p: 1, t: 'This domain is for use in examples.', b: [0, 420, 1080, 520] },
            { p: 1, t: 'More information', b: [0, 540, 1080, 640] },
          ],
          'browser',
        );
      return Promise.resolve();
    }
  }

  it('opens in whatever does, as a browser, and says the app does not', async () => {
    const d = new Held();
    const { call } = await connect(d);
    const r = await call('open_link', { url: 'https://example.com/' });
    expect(r.done).toBe('opened https://example.com/ in another app: dev.app does not open it');
    expect(r.text).toContain('foreground: browser');
    expect(r.text).not.toContain('WARNING');
    expect(d.sent).toEqual([
      ['https://example.com/', 'dev.app'],
      ['https://example.com/', undefined],
    ]);
  });

  it('says the app did not take a link the device gave a browser all the same, as a simulator does', async () => {
    class Given extends Held {
      override openUrl(url: string, pkg?: string) {
        return super.openUrl(url, pkg && undefined);
      }
    }
    const r = await (await connect(new Given())).call('open_link', { url: 'https://example.com/' });
    expect(r.done).toBe('opened https://example.com/ in another app: dev.app does not open it');
    expect(r.text).toContain('foreground: browser');
  });

  it('answers with the browser, which is in front a moment after the device took the link', async () => {
    class Late extends Held {
      override openUrl(url: string, pkg?: string) {
        if (pkg) return super.openUrl(url, pkg);
        this.sent.push([url, pkg]);
        setTimeout(() => void super.openUrl(url), 600);
        return Promise.resolve();
      }
    }
    const r = await (await connect(new Late())).call('open_link', { url: 'https://example.com/' });
    expect(r.text).toContain('foreground: browser');
    expect(r.text).not.toContain('no change seen');
  });

  it('speaks of no crash where none was chosen, and the app launched last stood behind another', async () => {
    const d = new Held();
    const { call } = await connect(d, { defaults: { app: undefined } });
    await call('launch_app', { app: 'dev.app' });
    // a question of the system's over the app, as a permission's
    d.fixture = tree([{ t: 'Allow notifications', b: [0, 300, 1080, 400] }], 'permissions');
    await call('read_screen');
    const r = await call('open_link', { url: 'https://example.com/' });
    expect(r.text).toContain('foreground: browser');
    expect(r.text).not.toContain('if it crashed');
  });

  it("answers with an app that takes the site's links, which shows no web page", async () => {
    class Claimed extends Held {
      override openUrl(url: string, pkg?: string) {
        if (pkg) return super.openUrl(url, pkg);
        this.fixture = tree([{ t: 'Product 7', b: [0, 300, 1080, 400] }], 'shop');
        return Promise.resolve();
      }
    }
    const r = await (
      await connect(new Claimed())
    ).call('open_link', {
      url: 'https://example.com/',
    });
    expect(r.text).toContain('foreground: shop');
    expect(r.text).not.toContain('came on the screen in 3 s');
  });

  it('stays held to the app for a link of another kind, and under an allowlist', async () => {
    const cases: [string, string[]][] = [
      ['other://x', []],
      ['https://example.com/', ['dev.app']],
    ];
    for (const [url, apps] of cases) {
      const d = new Held();
      const { call } = await connect(d, { policy: { apps } });
      expect((await call('open_link', { url })).text).toBe(
        `NOT_FOUND: dev.app does not open ${url}\nhint: open_link with links: dev.app lists the links it opens`,
      );
      expect(d.sent).toEqual([[url, 'dev.app']]);
    }
  });
});

describe("a link equal to the one that started the app's task", () => {
  it('is said given to the screen in front with no new start where nothing changed, with how a fresh start sends it', async () => {
    const d = Object.assign(new FakeDevice(), {
      openUrl: () => Promise.resolve({ toFront: true as const }),
    });
    const { call } = await connect(d);
    expect((await call('open_link', { url: 'app://form' })).done).toBe(
      "sent app://form: Android gave it to the screen in front with no new start, as it does a link equal to the one that started the app's task; restart: true sends it to a fresh start",
    );
    // with no screen read, nothing tells whether that screen took it
    expect((await call('open_link', { url: 'app://form', read: 'none' })).text).toBe(
      'sent app://form: Android gave it to the screen in front with no new start; read the screen to see whether that opened it',
    );
    // one an activity on top took anew, which changed its screen, is opened as any is
    d.openUrl = () => {
      d.screen = 'form';
      return Promise.resolve({ toFront: true as const });
    };
    expect((await call('open_link', { url: 'app://form' })).done).toBe('opened app://form');
  });
});
