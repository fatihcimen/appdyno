import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { liveMirror } from '@appdyno/ops';
import { runMirrors } from '../packages/hub/src/index.js';
import {
  Adb,
  androidProvider,
  must,
  simulatorProvider,
  Simctl,
  viewerBinary,
  ViewerProcess,
} from './workspace.js';
import { ok, type Call, IPHONE, onIphone, opsOn, SIM_FIXTURE } from './helpers.js';

/**
 * A prompt only a person can answer, said by the call that met it with nothing asked: on the simulator APPDYNO_IOS_UDID
 * names and the emulator APPDYNO_ANDROID_SERIAL names, which is given a PIN and a fingerprint for it if it has none,
 * and keeps none it was given.
 */
const APP = 'dev.appdyno.fixture';
const ANDROID = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const EMULATOR = ANDROID.startsWith('emulator-');
const SIMULATOR = process.env.APPDYNO_IOS_UDID ?? '';
const PIN = '1234';

/** Each notification the person got, and when: none reaches this Mac's screen. */
type Told = [number, string][];

/**
 * The person was told once that the device waits for `what`, within 2 s of `shown`, the answer that first said so: the
 * notification goes beside the answers, which do not wait for it.
 */
const toldOnce = async (told: Told, what: string, shown: number) => {
  await vi.waitFor(() => expect(told.length).toBeGreaterThan(0), { timeout: 2_000, interval: 100 });
  expect(told.map(([, line]) => line)).toEqual([expect.stringMatching(` waits for ${what}`)]);
  expect(must(told[0], 'the notification')[0] - shown).toBeLessThan(2_000);
};

const asks = async (call: Call) => {
  await call('manage_app', { action: 'stop' });
  ok(await call('open_link', { url: 'appdyno-fixture://open/biometric' }));
  // the iOS fixture's first screen names the link while the new one slides over it: a tap then would change the screen
  ok(
    await call('check_element', {
      check: 'absent',
      selector: { id: 'last_link' },
      timeoutMs: 5_000,
    }),
  );
  return ok(await call('tap_screen', { selector: { id: 'authenticate' } }));
};

describe.skipIf(!SIMULATOR)('a prompt on a simulator', () => {
  let o: ReturnType<typeof opsOn>;
  const told: Told = [];
  const began = mkdtempSync(join(tmpdir(), 'appdyno-person-'));
  beforeAll(async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', began);
    await new Simctl().install(SIMULATOR, SIM_FIXTURE);
    o = opsOn(simulatorProvider(), SIMULATOR, APP, {
      alertPerson: (line) => told.push([Date.now(), line]),
      // a window kept behind sounds nothing on a Mac others use
      silent: true,
    });
    ok(await o.call('set_device', { name: 'biometric', value: 'enroll' }));
  }, 300_000);
  afterAll(async () => {
    // the face enrolled for the cases is written down in the first folder of state, and goes as the session ends there
    vi.stubEnv('APPDYNO_STATE_DIR', began);
    await o.ctx.end();
    o.ctx.close();
  });

  const passes = async () => {
    ok(await o.call('set_device', { name: 'biometric', value: 'match' }));
    ok(
      await o.call('check_element', {
        selector: { id: 'result', text: 'Authenticated' },
        timeoutMs: 8_000,
      }),
    );
  };

  // a run's first sheet took 3 to 5 s, after the tap's answer: the next read has it
  it('Face ID: a read and a picture say so, as does a tap once a sheet has been up', async () => {
    await asks(o.call);
    let shown = 0;
    await vi.waitFor(
      async () => {
        expect(ok(await o.call('read_screen')).text).toContain('needs a person: Face ID');
        shown = Date.now();
      },
      { timeout: 10_000, interval: 1_000 },
    );
    // the person is told once, within 2 s of the answer that showed it, and by none of the next three reads
    for (let i = 0; i < 3; i++)
      expect(ok(await o.call('read_screen')).text).toContain('needs a person: Face ID');
    await toldOnce(told, 'Face ID', shown);
    // a simulator's picture takes the look past the app, which is quick there: a phone's does not
    expect(ok(await o.call('take_screenshot')).text).toContain('needs a person: Face ID');
    await passes();
    const r = await asks(o.call);
    expect(r.text).toContain('needs a person: Face ID');
    await passes();
    expect(ok(await o.call('read_screen')).text).not.toContain('needs a person');
    expect(told).toHaveLength(1);
  });

  it('the Apple Account sign-in in Settings: the person is told once, by its ids', async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-person-')));
    told.length = 0;
    const settings = 'com.apple.Preferences';
    await o.call('manage_app', { action: 'stop', app: settings });
    ok(await o.call('launch_app', { app: settings }));
    // the row that opens it is no sign-in: what wants the person is the page it opens
    const said = 'needs a person: an Apple Account';
    const tap = ok(await o.call('tap_screen', { selector: { text: 'Apple Account' } }));
    let shown = tap.text.includes(said) ? Date.now() : 0;
    await vi.waitFor(
      async () => {
        expect(ok(await o.call('read_screen')).text).toContain(said);
        shown ||= Date.now();
      },
      { timeout: 10_000, interval: 1_000 },
    );
    for (let i = 0; i < 3; i++) expect(ok(await o.call('read_screen')).text).toContain(said);
    await toldOnce(told, 'an Apple Account', shown);
    await o.call('manage_app', { action: 'stop', app: settings });
  });

  it('Face ID with its window kept behind: the window says the device waits, once, and nothing is posted', async () => {
    // a state folder of its own: what the test before saw is no sight of this one's prompt
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-person-')));
    told.length = 0;
    const binary = await viewerBinary();
    const sent: Record<string, unknown>[] = [];
    let viewer: ViewerProcess | undefined;
    let end: (v?: unknown) => void = () => undefined;
    const windows = runMirrors(o.ctx, {
      serials: [SIMULATOR],
      max: 1,
      options: { quality: 'auto' },
      headless: false,
      behind: true,
      noInput: true,
      focus: false,
      inputOnClick: true,
      log: () => undefined,
      ends: new Promise((r) => (end = r)),
      viewer: () => () => {
        const v = new ViewerProcess(binary, ['--behind']);
        const send = v.send.bind(v);
        v.send = (m) => {
          sent.push(m);
          send(m);
        };
        viewer = v;
        return Promise.resolve(v);
      },
    });
    const banners = () => sent.filter((m) => m.op === 'banner' && m.id);
    try {
      await vi.waitFor(() => expect(liveMirror(SIMULATOR)?.status.state).toBe('live'), {
        timeout: 120_000,
        interval: 500,
      });
      await asks(o.call);
      await vi.waitFor(
        async () =>
          expect(ok(await o.call('read_screen')).text).toContain('needs a person: Face ID'),
        { timeout: 10_000, interval: 1_000 },
      );
      await vi.waitFor(
        () =>
          expect(banners()).toEqual([
            expect.objectContaining({ text: 'Waits for Face ID', sound: false }),
          ]),
        { timeout: 2_000, interval: 100 },
      );
      for (let i = 0; i < 3; i++) ok(await o.call('read_screen'));
      await new Promise((r) => setTimeout(r, 500));
      expect(banners()).toHaveLength(1);
      expect(told).toEqual([]);
      const shots = process.env.APPDYNO_SHOTS;
      if (shots && viewer) {
        viewer.send({ op: 'snapshot', file: join(shots, 'notice-face-id.png') });
        await new Promise((r) => setTimeout(r, 1_000));
      }
      await passes();
    } finally {
      end();
      await windows;
    }
  }, 300_000);
});

describe.skipIf(!IPHONE)('a prompt on an iPhone', () => {
  // a phone with no face enrolled raises no prompt, and enrolling one is its owner's
  it('Face ID: the tap that raised it says so', async (t) => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-person-')));
    const o = await onIphone(APP);
    const r = await asks(o.call);
    if (r.text.includes('not enrolled')) return t.skip();
    expect(r.text).toContain('needs a person');
    await o.call('manage_app', { action: 'stop' });
    await o.ctx.end();
    o.ctx.close();
  }, 300_000);
});

describe.skipIf(!EMULATOR)('a prompt on an emulator', () => {
  const adb = (...words: string[]) =>
    execFileSync('adb', ['-s', ANDROID, 'shell', ...words], { encoding: 'utf8' });
  const enrolled = () => !adb('dumpsys', 'fingerprint').includes('"count":0');
  let o: ReturnType<typeof opsOn>;
  let ours = false;
  const told: Told = [];
  beforeAll(async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-person-')));
    o = opsOn(androidProvider(new Adb()), ANDROID, APP, {
      alertPerson: (line) => told.push([Date.now(), line]),
      silent: true,
    });
    ok(await o.call('launch_app'));
    if (!enrolled()) adb('locksettings', 'set-pin', PIN);
    ours = !enrolled();
  }, 120_000);
  afterAll(() => {
    if (ours) adb('locksettings', 'clear', '--old', PIN);
    // the pages the last cases open
    adb('am', 'force-stop', 'com.android.settings');
    o.ctx.close();
  });

  // with a fingerprint the system asks for that instead
  it('a credential: a read says the system is asking for it', async (t) => {
    if (enrolled()) return t.skip();
    // Android 17 asks inside the biometric prompt
    const field =
      Number(adb('getprop', 'ro.build.version.sdk')) >= 37
        ? 'compose_credential_view'
        : 'lockPassword';
    // a PIN just set takes a moment to count as one
    for (let i = 0; i < 5; i++) {
      adb('am', 'start', '-a', 'android.app.action.CONFIRM_DEVICE_CREDENTIAL');
      if ((await o.call('check_element', { selector: { id: field }, timeoutMs: 2_000 })).data.met)
        break;
    }
    expect(ok(await o.call('read_screen')).text).toContain('needs a person: a passcode');
    ok(await o.call('press_key', { key: 'back' }));
  });

  // settings.test.ts leaves none enrolled, so this enrols its own as that does, on the PIN set above, and takes it off
  it('a fingerprint: the tap that raised it says so', async () => {
    const own = !enrolled();
    if (own) ok(await o.call('set_device', { name: 'biometric', value: 'enroll' }));
    try {
      expect(enrolled()).toBe(true);
      const r = await asks(o.call);
      expect(r.text).toContain('needs a person: a fingerprint or a face');
      expect(ok(await o.call('take_screenshot')).text).toContain('needs a person');
      ok(await o.call('set_device', { name: 'biometric', value: 'match' }));
      ok(
        await o.call('check_element', {
          selector: { id: 'result', text: 'Authenticated' },
          timeoutMs: 8_000,
        }),
      );
    } finally {
      // a fingerprint goes with the lock it stands on: the PIN off, then on again as the cases after found it
      if (own) {
        adb('locksettings', 'clear', '--old', PIN);
        adb('locksettings', 'set-pin', PIN);
      }
    }
    // none is left for settings.test.ts, which starts from none
    if (own) await vi.waitFor(() => expect(enrolled()).toBe(false), { timeout: 10_000 });
  }, 180_000);

  // Google's sign-in, which an image with Google Play services opens to add an account: nothing is typed in it
  it("Google's sign-in: the person is told once, within 2 s of the answer that showed it", async (t) => {
    if (!adb('pm', 'path', 'com.google.android.gms').includes('package:')) return t.skip();
    told.length = 0;
    adb(
      'am',
      'start',
      '-a',
      'android.settings.ADD_ACCOUNT_SETTINGS',
      '--esa',
      'account_types',
      'com.google',
    );
    let shown = 0;
    await vi.waitFor(
      async () => {
        expect(ok(await o.call('read_screen')).text).toContain('needs a person: a Google Account');
        shown = Date.now();
      },
      { timeout: 20_000, interval: 1_000 },
    );
    for (let i = 0; i < 3; i++)
      expect(ok(await o.call('read_screen')).text).toContain('needs a person: a Google Account');
    await toldOnce(told, 'a Google Account', shown);
    ok(await o.call('press_key', { key: 'back' }));
    ok(await o.call('launch_app'));
  });

  it('a page of the permission controller wants no person for its words', async () => {
    const r = ok(await o.call('open_link', { settings: 'privacy', read: 'full' }));
    expect(r.text).not.toContain('needs a person');
  });

  // last: the lock stays until the PIN this suite gave goes with it
  it('a lock behind the PIN: each read is refused, and the person is told once', async (t) => {
    if (!ours) return t.skip();
    told.length = 0;
    adb('input', 'keyevent', 'KEYCODE_SLEEP');
    // the lock comes a moment after the key
    await vi.waitFor(() => expect(adb('dumpsys', 'window')).toContain('isKeyguardShowing=true'), {
      timeout: 5_000,
      interval: 200,
    });
    // the first read wakes the screen before it finds the lock
    expect((await o.call('read_screen')).text).toContain('DEVICE_LOCKED');
    const shown = Date.now();
    for (let i = 0; i < 3; i++)
      expect((await o.call('read_screen')).text).toContain('DEVICE_LOCKED');
    await toldOnce(told, 'a passcode', shown);
  });
});
