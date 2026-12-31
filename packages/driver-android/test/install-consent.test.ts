import { must } from '@appdyno/core';
import { chmodSync, copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Point, Tree } from '@appdyno/protocol';
import { DeviceError } from '@appdyno/protocol';
import { afterAll, assert, describe, expect, it, vi } from 'vitest';
import { Adb } from '../src/adb.js';
import { AndroidApps } from '../src/apps.js';
import {
  answerInstallPrompts,
  installStep,
  type InstallScreen,
  type InstallStep,
} from '../src/install-consent.js';
import { focusSteady } from '../src/wake.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';

/**
 * fixtures/install/*.json are real: agent reads of the prompts on a Xiaomi 25078RA3EY (HyperOS 3, Android 16, tr-TR),
 * with only the prompt's own window's nodes kept. consent and scan came from installing the fixture; warning,
 * warning-details and scan-after-warning from the same fixture built for an old Android (targetSdk 24). samsung-*
 * are the same prompts on a Samsung SM-A525F (One UI 6.1, Android 14, en-US). Where a test changes one, it says
 * "hand-written".
 */
const dir = join(import.meta.dirname, 'fixtures/install');
const real = (name: string) => JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8')) as Tree;
/** Hand-written: the recording with some of its words changed by hand, so not a record of any phone. */
const handWritten = (name: string, words: Record<string, string>) => {
  const t = real(name);
  for (const n of t.nodes) if (n.t && words[n.t] !== undefined) n.t = words[n.t];
  return t;
};
const FIXTURE = 'dev.appdyno.fixture';
const app = { id: FIXTURE, names: ['appdyno fixture', FIXTURE] };
const WARNED = "Bu uygulama, Android'in daha eski bir sürümü için geliştirilmiş";
const touch = (s: InstallStep | undefined) => {
  if (!s || !('touch' in s)) throw new Error(`no touch: ${JSON.stringify(s)}`);
  return s;
};
const left = (s: InstallStep | undefined) => {
  if (!s || !('left' in s)) throw new Error(`not left alone: ${JSON.stringify(s)}`);
  return s;
};
const centre = (t: Tree, text: string) => {
  const node = t.nodes.find((n) => n.t === text);
  assert(node);
  const [l, top, r, b] = node.b;
  return { x: Math.round((l + r) / 2), y: Math.round((top + b) / 2) };
};

describe('the USB install prompt', () => {
  it('is known by its ids and takes a touch on accept, not on the button that counts down', () => {
    const t = real('consent');
    const s = touch(installStep(t, app, false));
    expect(s.touch).toEqual(centre(t, 'Yükle'));
    expect(s.touch).not.toEqual(centre(t, 'Reddet (9)'));
    expect(s.said).toContain(`tapped "Yükle" on the phone's USB install prompt for ${FIXTURE}`);
  });

  it('never touches the remember box', () => {
    const t = real('consent');
    const remember = t.nodes.find((n) => n.id?.endsWith(':id/do_not_ask_checkbox'));
    assert(remember);
    const box = remember.b;
    const { x, y } = touch(installStep(t, app, true)).touch;
    expect(x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3]).toBe(false);
  });

  it('is left alone when it names another app (hand-written)', () => {
    const t = handWritten('consent', { 'appdyno fixture': 'Another app' });
    const s = left(installStep(t, app, true));
    expect(s.left).toContain('"Another app"');
    expect(s.left).toContain(FIXTURE);
  });

  it('is not recognised when accept counts down, or deny does not (hand-written)', () => {
    const swapped = handWritten('consent', { Yükle: 'Yükle (9)', 'Reddet (9)': 'Reddet' });
    expect(installStep(swapped, app, true)).toBeUndefined();
  });
});

describe("Play Protect's prompt to send the app to Google", () => {
  it.each(['scan', 'scan-after-warning'])(
    'is answered no, with or without the flag: %s',
    (name) => {
      const t = real(name);
      for (const warnings of [false, true]) {
        const s = touch(installStep(t, app, warnings));
        expect(s.touch).toEqual(centre(t, 'Gönderme'));
        expect(s.said).toContain('"Gönderme"');
        expect(s.said).toContain(`${FIXTURE} stayed on this machine`);
      }
    },
  );

  it('is answered no in English, read on a Samsung', () => {
    const t = real('samsung-scan');
    expect(touch(installStep(t, app, false)).touch).toEqual(centre(t, "Don't send"));
  });

  it('in a language it was not seen in is left for a person: no guess can send the app (hand-written)', () => {
    const t = handWritten('scan', {
      'Bilinmeyen uygulamaları her zaman gönder': 'Unbekannte Apps immer senden',
      'Bu seferlik gönder': 'Dieses Mal senden',
      Gönderme: 'Nicht senden',
    });
    for (const warnings of [false, true]) {
      const s = left(installStep(t, app, warnings));
      expect(s.left).toContain('"Nicht senden"');
      expect(s.hint).toContain('do not send');
    }
  });

  it('is left alone when it names another app (hand-written)', () => {
    const t = handWritten('scan', { 'appdyno fixture': 'Another app' });
    expect(left(installStep(t, app, true)).left).toContain('does not name');
  });

  it('is not answered before its buttons are drawn (hand-written)', () => {
    const t = real('scan');
    t.nodes = t.nodes.filter((n) => n.c !== 'android.widget.Button');
    expect(installStep(t, app, true)).toBeUndefined();
  });
});

describe('a Play Protect warning', () => {
  it.each(['warning', 'warning-details'])(
    'is not touched without the flag, and is quoted: %s',
    (name) => {
      const s = left(installStep(real(name), app, false));
      expect(s.left).toContain('Güvenli olmayan uygulama engellendi');
      expect(s.left).toContain(WARNED);
      expect(s.left).toContain(FIXTURE);
      expect(s.hint).toContain('--accept-install-warnings');
      expect(s.hint).toContain('APPDYNO_ACCEPT_INSTALL_WARNINGS=1');
    },
  );

  it('with the flag opens its details, which pass nothing yet', () => {
    const t = real('warning');
    const s = touch(installStep(t, app, true));
    expect(s.touch).toEqual(centre(t, 'Diğer ayrıntılar'));
    expect(s.said).toBeUndefined();
  });

  it('with the flag is passed by its last line, and the answer quotes it with the app', () => {
    const s = touch(installStep(real('warning-details'), app, true));
    // the line "Yine de yükleyin" in the text at [80,945,640,1145], where the screenshot has it
    expect(s.touch.x).toBeGreaterThan(80);
    expect(s.touch.y).toBeGreaterThan(1105);
    expect(s.touch.y).toBeLessThan(1145);
    expect(s.said).toContain(`passed a Play Protect warning for ${FIXTURE}`);
    expect(s.said).toContain('Güvenli olmayan uygulama engellendi');
    expect(s.said).toContain(WARNED);
    expect(s.said).not.toContain('Yine de yükleyin');
  });

  it('that it cannot pass is left for a person even with the flag (hand-written)', () => {
    const t = handWritten('warning', { 'Diğer ayrıntılar': 'Başka bir şey' });
    expect(left(installStep(t, app, true)).hint).toContain('answer it on the phone');
  });

  it("reads the same in English on another maker's phone", () => {
    const quoted = "This app was built for an older version of Android and doesn't include";
    const closed = real('samsung-warning');
    expect(left(installStep(closed, app, false)).left).toContain(quoted);
    expect(touch(installStep(closed, app, true)).touch).toEqual(centre(closed, 'More details'));
    // the line "Install anyway" in the text at [146,1315,934,1551], where the screenshot has it
    const s = touch(installStep(real('samsung-warning-details'), app, true));
    expect(s.touch.x).toBeGreaterThan(146);
    expect(s.touch.y).toBeGreaterThan(1490);
    expect(s.touch.y).toBeLessThan(1551);
    expect(s.said).toContain(quoted);
    expect(s.said).not.toContain('Install anyway');
  });
});

const CONSENT_WINDOW =
  'Window{1 u0 com.miui.securitycenter/com.miui.permcenter.install.AdbInstallActivity}';
const PROTECT_WINDOW =
  'Window{2 u0 com.android.vending/com.google.android.finsky.protectdialogs.activity.PlayProtectDialogsActivity}';
const APK = join(dir, 'plain.apk');
const names = vi.fn(() => Promise.resolve(app));

/** A phone that shows these screens in turn: each touch moves to the next, unless it ignores touches. */
function phone(
  screens: { focus: string; tree?: Tree }[],
  o: { ignores?: boolean; adbInput?: string; opensLater?: boolean } = {},
) {
  let at = 0;
  let looks = 0;
  const presses: Point[] = [];
  const ensureAwake = vi.fn(() => {
    if (screens[at]?.focus === '') at++;
    return Promise.resolve();
  });
  const s: Omit<InstallScreen, 'ensureAwake'> & {
    presses: Point[];
    ended: () => boolean;
    ensureAwake: typeof ensureAwake;
  } = {
    presses,
    ended: () => at >= screens.length,
    currentFocus: () =>
      Promise.resolve(
        (o.opensLater && looks++ === 0 ? undefined : screens[at]?.focus) ?? 'Window{0 u0 launcher}',
      ),
    focusSteady: () => Promise.resolve(true),
    ensureAwake,
    tree: () => Promise.resolve(screens[at]?.tree ?? real('consent')),
    press: (p) => {
      presses.push(p);
      if (!o.ignores) at++;
      return Promise.resolve();
    },
    shell: () => Promise.resolve(o.adbInput ?? '0'),
  };
  return s;
}

describe('answering during an install', () => {
  // the watcher's waits are real time, of no interest here
  const fast = async (run: () => Promise<void>) => {
    vi.useFakeTimers();
    try {
      const done = run();
      await vi.runAllTimersAsync();
      await done;
    } finally {
      vi.useRealTimers();
    }
  };
  const until = (s: ReturnType<typeof phone>) => () => !s.ended();

  it('answers no to the scan, then yes to the consent, and says both', async () => {
    const s = phone([
      { focus: PROTECT_WINDOW, tree: real('scan') },
      { focus: CONSENT_WINDOW, tree: real('consent') },
    ]);
    const said: string[] = [];
    await fast(() => answerInstallPrompts(s, names, false, until(s), said));
    expect(s.presses).toEqual([centre(real('scan'), 'Gönderme'), centre(real('consent'), 'Yükle')]);
    expect(said.join('\n')).toContain('stayed on this machine');
    expect(said.join('\n')).toContain('tapped "Yükle"');
  });

  it('with the flag goes all the way past a warning, as on the phone', async () => {
    const s = phone([
      { focus: PROTECT_WINDOW, tree: real('warning') },
      { focus: PROTECT_WINDOW, tree: real('warning-details') },
      { focus: PROTECT_WINDOW, tree: real('scan-after-warning') },
      { focus: CONSENT_WINDOW, tree: real('consent') },
    ]);
    const said: string[] = [];
    await fast(() => answerInstallPrompts(s, names, true, until(s), said));
    expect(s.presses).toHaveLength(4);
    expect(said).toHaveLength(3);
    expect(said[0]).toContain('passed a Play Protect warning');
  });

  it('without the flag refuses at the warning, with no touch', async () => {
    const s = phone([{ focus: PROTECT_WINDOW, tree: real('warning') }]);
    const said: string[] = [];
    let e: unknown;
    await fast(() =>
      answerInstallPrompts(s, names, false, until(s), said).catch((x: unknown) => void (e = x)),
    );
    expect(s.presses).toEqual([]);
    expect((e as DeviceError).code).toBe('PERMISSION_REQUIRED');
    expect((e as DeviceError).message).toContain('Güvenli olmayan');
  });

  it('touches only once the prompt has stopped sliding', async () => {
    const reads = [real('consent-sliding'), real('consent-sliding'), real('consent')];
    const sliding = reads[1]?.windows[1];
    assert(sliding);
    sliding.b = [22, 1203, 698, 1736];
    const s = phone([{ focus: CONSENT_WINDOW }]);
    let i = 0;
    s.tree = () => Promise.resolve(must(reads[Math.min(i++, reads.length - 1)], 'a read'));
    const said: string[] = [];
    await fast(() => answerInstallPrompts(s, names, false, until(s), said));
    // two reads of the same place came after the slide
    expect(i).toBeGreaterThanOrEqual(4);
    expect(s.presses).toEqual([centre(real('consent'), 'Yükle')]);
  });

  it('wakes a screen that went dark while the install is pending', async () => {
    const s = phone([{ focus: '' }, { focus: CONSENT_WINDOW, tree: real('consent') }]);
    await fast(() => answerInstallPrompts(s, names, false, until(s), []));
    expect(s.ensureAwake).toHaveBeenCalled();
    expect(s.presses).toHaveLength(1);
  });

  it('wakes a screen that goes dark while the prompt is looked at, with no wait on a focus it no longer has', async () => {
    // the first look finds the prompt; then the screen is dark, with no focus, and the next look wakes it
    const s = phone([{ focus: '' }, { focus: CONSENT_WINDOW, tree: real('consent') }]);
    const focus = s.currentFocus;
    let looks = 0;
    s.currentFocus = () => (looks++ === 0 ? Promise.resolve(CONSENT_WINDOW) : focus());
    s.focusSteady = vi.fn(() => Promise.resolve(looks > 1));
    const tree = vi.spyOn(s, 'tree');
    await fast(() => answerInstallPrompts(s, names, false, until(s), []));
    expect(s.ensureAwake).toHaveBeenCalledOnce();
    expect(tree.mock.invocationCallOrder[0]).toBeGreaterThan(
      must(s.ensureAwake.mock.invocationCallOrder[0], 'a wake'),
    );
    expect(s.presses).toEqual([centre(real('consent'), 'Yükle')]);
  });

  it('says at once that a focus it holds has gone dark, where after a wake it waits for one', async () => {
    vi.useFakeTimers();
    try {
      let asked = 0;
      const dark = () => (asked++, Promise.resolve('mCurrentFocus=null'));
      const begun = Date.now();
      expect(await focusSteady(dark, true)).toBe(false);
      expect(asked).toBe(1);
      const waited = focusSteady(dark);
      await vi.runAllTimersAsync();
      expect(await waited).toBe(true);
      // the 5 s a phone just woken gets, which a prompt that says no after 10 s cannot spare
      expect(Date.now() - begun).toBeGreaterThanOrEqual(5_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it('touches nothing once a person has answered the prompt first, and says nothing', async () => {
    // hand-written: the prompt's own read with no window in focus, as a person's tap closed it after the focus was read
    const answered = real('consent');
    answered.windows = answered.windows.map((w) => ({ ...w, focused: false }));
    const s = phone([{ focus: CONSENT_WINDOW, tree: answered }]);
    const said: string[] = [];
    let looks = 0;
    await fast(() => answerInstallPrompts(s, names, false, () => looks++ < 5, said));
    expect(s.presses).toEqual([]);
    expect(said).toEqual([]);
  });

  it('says so when touches are ignored, and names the setting it does not change', async () => {
    const s = phone([{ focus: CONSENT_WINDOW, tree: real('consent') }], { ignores: true });
    let e: unknown;
    await fast(() =>
      answerInstallPrompts(s, names, false, () => true, []).catch((x: unknown) => void (e = x)),
    );
    expect(s.presses).toHaveLength(3);
    expect((e as DeviceError).message).toContain('ignored 3 touches');
    expect((e as DeviceError).hint).toContain('turn on "USB debugging (Security settings)"');
  });

  it('with that setting already on does not send a person to it', async () => {
    const s = phone([{ focus: CONSENT_WINDOW, tree: real('consent') }], {
      ignores: true,
      adbInput: '1\n',
    });
    let e: unknown;
    await fast(() =>
      answerInstallPrompts(s, names, false, () => true, []).catch((x: unknown) => void (e = x)),
    );
    expect((e as DeviceError).hint).toContain('already reads on');
  });

  it('where the maker has no such setting names none: a Samsung has no such property', async () => {
    const s = phone([{ focus: PROTECT_WINDOW, tree: real('samsung-warning') }], {
      ignores: true,
      adbInput: '\n',
    });
    let e: unknown;
    await fast(() =>
      answerInstallPrompts(s, names, true, () => true, []).catch((x: unknown) => void (e = x)),
    );
    expect((e as DeviceError).message).toContain('ignored 3 touches');
    expect((e as DeviceError).hint).toBe('answer it on the phone');
  });

  it('passes on the refusal of injected input', async () => {
    const s = phone([{ focus: CONSENT_WINDOW, tree: real('consent') }]);
    const refusal = new DeviceError(
      'PERMISSION_REQUIRED',
      'the device refuses injected input',
      'USB debugging (Security settings)',
    );
    s.press = async () => Promise.reject(refusal);
    let e: unknown;
    await fast(() =>
      answerInstallPrompts(s, names, false, () => true, []).catch((x: unknown) => void (e = x)),
    );
    expect(e).toBe(refusal);
  });

  it('other trouble leaves the install alone and is said', async () => {
    const s = phone([{ focus: CONSENT_WINDOW, tree: real('consent') }]);
    s.tree = async () => Promise.reject(new DeviceError('AGENT_CONFLICT', 'another tool holds it'));
    const said: string[] = [];
    let polls = 0;
    await fast(() => answerInstallPrompts(s, names, false, () => polls++ < 3, said));
    expect(s.presses).toEqual([]);
    expect(said).toEqual(["could not answer the phone's prompt: another tool holds it"]);
  });

  it('a finger-up refused once does not cost the answer its line', async () => {
    const s = phone([{ focus: CONSENT_WINDOW, tree: real('consent') }]);
    const press = s.press.bind(s);
    let tries = 0;
    s.press = async (p, ms) => {
      if (++tries === 1) throw new DeviceError('INTERNAL', 'the input event was not delivered');
      return press(p, ms);
    };
    const said: string[] = [];
    await fast(() => answerInstallPrompts(s, names, false, until(s), said));
    expect(tries).toBe(2);
    expect(said).toEqual([`tapped "Yükle" on the phone's USB install prompt for ${FIXTURE}`]);
  });

  it('does not read the file before a prompt shows', async () => {
    const s = phone([{ focus: 'Window{0 u0 launcher}' }]);
    const read = vi.fn(() => Promise.resolve(app));
    let polls = 0;
    await fast(() => answerInstallPrompts(s, read, false, () => polls++ < 3, []));
    expect(read).not.toHaveBeenCalled();
    expect(s.presses).toEqual([]);
  });

  it('touches nothing when the file cannot say what it is', async () => {
    const s = phone([{ focus: CONSENT_WINDOW, tree: real('consent') }]);
    const unread = async () => Promise.reject(new Error('no package in its manifest'));
    let e: unknown;
    await fast(() =>
      answerInstallPrompts(s, unread, false, until(s), []).catch((x: unknown) => void (e = x)),
    );
    expect(s.presses).toEqual([]);
    expect((e as DeviceError).message).toContain('no package in its manifest');
  });
});

describe('install', () => {
  /** `props`: what the phone reads of its "Install via USB" switch, then its maker and brand, as `getprop` prints them. */
  const adb = (run: (stop?: AbortSignal) => Promise<string>, props = '') =>
    ({
      exec: (_s: string, c: string) =>
        Promise.resolve(c.includes('persist.security.adbinstall') ? props : ''),
      run: (_a: string[], _ms: number, stop?: AbortSignal) => run(stop),
    }) as unknown as Adb;
  const restricted = () =>
    Promise.reject(new Error('Failure [INSTALL_FAILED_USER_RESTRICTED: Install canceled by user]'));
  const SWITCH_ON = '1\n/\nXiaomi\nRedmi\n';

  /** A refusal `waitMs` after the install began, on a clock of the test's own. */
  const after = (waitMs: number) => {
    let now = 1_000_000;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
    return {
      clock,
      refused: () => {
        now += waitMs;
        return restricted();
      },
    };
  };

  it('with the setting off leaves the screen alone and answers as before', async () => {
    const screen = phone([{ focus: CONSENT_WINDOW, tree: real('consent') }]);
    const { clock, refused } = after(15_000);
    const apps = new AndroidApps(adb(refused, SWITCH_ON), 'phone', screen, {
      prompts: false,
      warnings: true,
    });
    const e = await apps.install(APK).catch((x: unknown) => x);
    clock.mockRestore();
    expect(screen.presses).toEqual([]);
    expect((e as DeviceError).message).toBe(
      'the phone asked on its screen whether to install over USB, and no one said yes in time',
    );
    expect((e as DeviceError).hint).toContain('within 10 s');
  });

  it('names the switch of a Redmi whose installs over USB are off, as it asks nothing', async () => {
    const apps = new AndroidApps(adb(restricted, '0\n/\nXiaomi\nRedmi\n'), 'phone', phone([]), {
      prompts: true,
      warnings: false,
    });
    const e = (await apps.install(APK).catch((x: unknown) => x)) as DeviceError;
    expect(e.code).toBe('PERMISSION_REQUIRED');
    expect(e.message).toBe(
      'the phone refused the install over USB without asking on its screen: Developer options › "Install via USB" is off',
    );
    expect(e.hint).toContain('turn on Developer options › "Install via USB"');
    expect(e.hint).toContain('Mi account');
  });

  it.each([
    ['a Redmi whose switch reads on, refused at once', SWITCH_ON, 0, 'without asking'],
    ['a POCO, by its brand', '\n/\nXiaomi\nPOCO\n', 15_000, 'without asking'],
    ['a phone with no such switch, refused at once', '\n/\nvivo\nvivo\n', 0, 'without asking'],
    [
      'a phone with no such switch, refused after a wait',
      '\n/\nvivo\nvivo\n',
      15_000,
      'no one said yes',
    ],
  ])('reads %s', async (_, props, waitMs, says) => {
    const { clock, refused } = after(waitMs);
    const apps = new AndroidApps(adb(refused, props), 'phone', phone([]), {
      prompts: false,
      warnings: false,
    });
    const e = (await apps.install(APK).catch((x: unknown) => x)) as DeviceError;
    clock.mockRestore();
    expect(e.message).toContain(says);
    expect(e.message).not.toContain('is off');
  });

  it.each([
    [
      'INSTALL_FAILED_UPDATE_INCOMPATIBLE: Existing package dev.appdyno.fixture signatures do not match newer version; ignoring!',
      'PERMISSION_REQUIRED',
      'signed with another key',
    ],
    [
      'INSTALL_FAILED_VERSION_DOWNGRADE: Downgrade detected: Update version code 1 is older than current 2',
      'INVALID_ARGUMENT',
      'an older version',
    ],
    ['INSTALL_FAILED_INSUFFICIENT_STORAGE', 'UNSUPPORTED', 'no room'],
    [
      'INSTALL_FAILED_OLDER_SDK: Failed parse during installPackageLI: Requires newer sdk version #36 (current version is #34)',
      'UNSUPPORTED',
      'older than',
    ],
    [
      'INSTALL_FAILED_NO_MATCHING_ABIS: Failed to extract native libraries, res=-113',
      'UNSUPPORTED',
      'another processor',
    ],
  ])('names what %s means and what a person can do', async (reason, code, means) => {
    // as adb says it, with the exit status 1 the adb client gives it as
    const said = `Performing Streamed Install\nadb: failed to install ${APK}: Failure [${reason}]`;
    const refused = () => Promise.reject(new DeviceError('INTERNAL', `adb: ${said}`));
    const apps = new AndroidApps(adb(refused), 'phone', phone([]), {
      prompts: false,
      warnings: false,
    });
    const e = (await apps.install(APK).catch((x: unknown) => x)) as DeviceError;
    expect(e.code).toBe(code);
    expect(e.message).toContain(means);
    expect(e.message).not.toContain('Performing Streamed Install');
    expect(e.hint).toBeTruthy();
  });

  it('finds the reason past the start of what adb said, which its message keeps', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-install-'));
    const bin = join(dir, 'adb');
    const deep = `/${'deep/'.repeat(60)}app.apk`;
    writeFileSync(
      bin,
      `#!/bin/sh\necho "Performing Streamed Install"\necho "adb: failed to install ${deep}: Failure [INSTALL_FAILED_VERSION_DOWNGRADE: Downgrade detected]"\nexit 1\n`,
    );
    chmodSync(bin, 0o755);
    const real = Object.assign(new Adb({ bin }), { exec: () => Promise.resolve('') });
    const apps = new AndroidApps(real, 'phone', phone([]), { prompts: false, warnings: false });
    const e = (await apps.install(APK).catch((x: unknown) => x)) as DeviceError;
    expect(e.code).toBe('INVALID_ARGUMENT');
    rmSync(dir, { recursive: true });
  });

  it('says an uninstall to replace an app of another key loses its data, and does none by itself', async () => {
    const said = `adb: failed to install ${APK}: Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE: Existing package dev.appdyno.fixture signatures do not match newer version; ignoring!]`;
    const uninstall = vi.fn();
    const apps = new AndroidApps(
      adb(() => Promise.reject(new DeviceError('INTERNAL', said))),
      'phone',
      phone([]),
      { prompts: false, warnings: false },
    );
    Object.assign(apps, { uninstall });
    const e = (await apps.install(APK).catch((x: unknown) => x)) as DeviceError;
    expect(e.hint).toContain('all it keeps on the device; nothing uninstalls it by itself');
    expect(uninstall).not.toHaveBeenCalled();
  });

  it('asks whether the app the file holds may go in, by its package, before the phone is reached', async () => {
    const screen = phone([{ focus: CONSENT_WINDOW, tree: real('consent') }]);
    const run = vi.fn(() => Promise.resolve('Success'));
    const apps = new AndroidApps(adb(run), 'phone', screen, { prompts: false, warnings: false });
    const asked: string[] = [];
    const no = (id: string) => {
      asked.push(id);
      throw new Error(`${id} is not allowed`);
    };
    await expect(apps.install(APK, no)).rejects.toThrow('dev.appdyno.fixture is not allowed');
    expect(asked).toEqual(['dev.appdyno.fixture']);
    expect(run).not.toHaveBeenCalled();
    await apps.install(APK, (id) => asked.push(id));
    expect(run).toHaveBeenCalledOnce();
  });

  it("refuses a prompt already open: it is an earlier install's, and nothing is touched or started", async () => {
    const screen = phone([{ focus: PROTECT_WINDOW, tree: real('warning') }]);
    const run = vi.fn(() => Promise.resolve('Success'));
    const apps = new AndroidApps(adb(run), 'phone', screen, { prompts: true, warnings: true });
    const e = await apps.install(APK).catch((x: unknown) => x);
    expect((e as DeviceError).message).toContain('from before this install');
    expect(run).not.toHaveBeenCalled();
    expect(screen.presses).toEqual([]);
  });

  it(
    'says so when the phone says no to a prompt it tapped, and names the setting',
    fakeTimed(async () => {
      const screen = phone([{ focus: CONSENT_WINDOW, tree: real('consent') }], {
        opensLater: true,
      });
      // the prompt said no a moment after the touch: after it, however long the file's names take to read for real while
      // the fake clock runs on
      const refused = async () => {
        while (screen.presses.length === 0) await new Promise((r) => setTimeout(r, 100));
        await new Promise((r) => setTimeout(r, 500));
        return restricted();
      };
      const e = await new AndroidApps(adb(refused), 'phone', screen)
        .install(APK)
        .catch((x: unknown) => x);
      expect(screen.presses).toHaveLength(1);
      expect((e as DeviceError).message).toContain('though its prompt was tapped');
      expect((e as DeviceError).message).toContain('tapped "Yükle"');
      expect((e as DeviceError).hint).toContain('USB debugging (Security settings)');
    }),
  );

  it('returns at once where no prompt comes, and says nothing', async () => {
    const screen = phone([{ focus: 'Window{0 u0 launcher}' }]);
    const apps = new AndroidApps(
      adb(() => Promise.resolve('Success')),
      'emulator-5680',
      screen,
    );
    expect(await apps.install(APK)).toEqual([]);
    expect(screen.presses).toEqual([]);
  });

  it('ends the pending adb when a person must answer', async () => {
    const screen = phone([{ focus: PROTECT_WINDOW, tree: real('warning') }], { opensLater: true });
    let stopped = false;
    const pending = (stop?: AbortSignal) =>
      new Promise<string>((_, no) =>
        stop?.addEventListener('abort', () => {
          stopped = true;
          no(new Error('adb killed'));
        }),
      );
    const e = await new AndroidApps(adb(pending), 'phone', screen)
      .install(APK)
      .catch((x: unknown) => x);
    expect(stopped).toBe(true);
    expect((e as DeviceError).code).toBe('PERMISSION_REQUIRED');
    expect((e as DeviceError).hint).toContain('--accept-install-warnings');
  });
});

describe('install of several files', () => {
  const work = mkdtempSync(join(tmpdir(), 'appdyno-multi-'));
  const file = (name: string, from?: string) => {
    const f = join(work, name);
    if (from) copyFileSync(from, f);
    else writeFileSync(f, '');
    return f;
  };
  // a split is an APK of the same package; what a .dm holds is the device's to read
  const BASE = file('app.apk', APK);
  const SPLIT = file('split_config.arm64_v8a.apk', APK);
  const DM = file('app.dm');
  const OTHER = file('other.apk', join(dir, 'names.apk'));
  const LONE = file('other.dm');
  const NOTES = join(work, 'notes.txt');
  afterAll(() => rmSync(work, { recursive: true }));
  /** A real adb client, this script, that says `out` and exits with `code`, and keeps what it was asked. */
  const fakeAdb = (out: string, code = 0) => {
    const bin = join(work, `adb-${code}-${out.length}`);
    writeFileSync(
      bin,
      `#!/bin/sh\necho "$@" > "${bin}.args"\ncat <<'SAID'\n${out}\nSAID\nexit ${code}\n`,
    );
    chmodSync(bin, 0o755);
    const real = Object.assign(new Adb({ bin }), { exec: () => Promise.resolve('') });
    return { adb: real, args: () => readFileSync(`${bin}.args`, 'utf8').trim() };
  };
  const off = { prompts: false, warnings: false };

  it(
    "installs an APK with its split and .dm as one session, answering the phone's prompt as for one file",
    fakeTimed(async () => {
      const screen = phone([{ focus: CONSENT_WINDOW, tree: real('consent') }], {
        opensLater: true,
      });
      const ran: string[][] = [];
      // the session commits once the prompt is answered
      const run = async (a: string[]) => {
        ran.push(a);
        while (screen.presses.length === 0) await new Promise((r) => setTimeout(r, 100));
        return 'Success\n';
      };
      const adb = { exec: () => Promise.resolve(''), run } as unknown as Adb;
      const asked: string[] = [];
      const said = await new AndroidApps(adb, 'phone', screen).install([BASE, SPLIT, DM], (id) =>
        asked.push(id),
      );
      expect(ran).toEqual([['-s', 'phone', 'install-multiple', '-r', BASE, SPLIT, DM]]);
      expect(asked).toEqual([FIXTURE]);
      expect(screen.presses).toHaveLength(1);
      expect(said).toEqual([`tapped "Yükle" on the phone's USB install prompt for ${FIXTURE}`]);
    }),
  );

  it('installs one file by itself as before', async () => {
    const { adb, args } = fakeAdb('Performing Streamed Install\nSuccess');
    expect(await new AndroidApps(adb, 'phone', phone([]), off).install([BASE])).toEqual([]);
    expect(args()).toBe(`-s phone install -r ${BASE}`);
  });

  it('takes an install the device made with a warning, which adb 37 exits 1 for, and says the warning', async () => {
    // as an API 36 emulator said it for a .dm made for another range of API, with the app installed
    const { adb } = fakeAdb(
      [
        'adb: failed to finalize session',
        'Warning: Error occurred during dexopt when processing external profiles:',
        "  Failed to load profile '/data/app/~~a==/dev.appdyno.fixture-b==/base.dm': The profile is in the wrong format or an I/O error has occurred",
        'Completed with warning(s)',
      ].join('\n'),
      1,
    );
    expect(await new AndroidApps(adb, 'phone', phone([]), off).install([BASE, DM])).toEqual([
      "the device installed it and warned: Error occurred during dexopt when processing external profiles: Failed to load profile '/data/app/~~a==/dev.appdyno.fixture-b==/base.dm': The profile is in the wrong format or an I/O error has occurred",
    ]);
  });

  it("refuses with the device's reason a .dm it cannot load, however far into what adb said", async () => {
    // hand-written: Android 17's refusal with the words its suite saw, behind a long path
    const deep = `/data/app/${'x'.repeat(300)}/base.dm`;
    const { adb } = fakeAdb(
      `adb: failed to finalize session\nFailure [INSTALL_FAILED_INTERNAL_ERROR: Failed to load profile '${deep}': The profile is in the wrong format]`,
      1,
    );
    const e = (await new AndroidApps(adb, 'phone', phone([]), off)
      .install([BASE, DM])
      .catch((x: unknown) => x)) as DeviceError;
    expect(e.code).toBe('INVALID_ARGUMENT');
    expect(e.message).toBe(
      `${BASE} with ${DM} was not installed: the device cannot load the profile its .dm holds ("The profile is in the wrong format"), as one made for another range of API`,
    );
    expect(e.hint).toContain('baselineProfiles');
  });

  it.each([
    [
      [BASE, OTHER],
      `the files are of different apps: ${BASE} is ${FIXTURE}, ${OTHER} is dev.appdyno.names`,
    ],
    [[BASE, LONE], `${LONE} has no APK of its name among the files`],
    [[DM, LONE], `${DM} has no APK of its name among the files`],
    [[BASE, NOTES], `not a local .apk or .dm file: ${NOTES}`],
  ])('refuses %j before anything is asked or reaches the phone', async (files, words) => {
    const run = vi.fn(() => Promise.resolve('Success'));
    const allowed = vi.fn();
    const screen = phone([{ focus: CONSENT_WINDOW, tree: real('consent') }]);
    const apps = new AndroidApps(
      { exec: () => Promise.resolve(''), run } as unknown as Adb,
      'phone',
      screen,
    );
    const e = (await apps.install(files, allowed).catch((x: unknown) => x)) as DeviceError;
    expect(e.code).toBe('INVALID_ARGUMENT');
    expect(e.message).toContain(words);
    expect([run, allowed].map((f) => f.mock.calls.length)).toEqual([0, 0]);
    expect(screen.presses).toEqual([]);
  });
});
