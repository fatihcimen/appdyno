import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fakeSecretTool } from '@appdyno/testing/fake-secrets.js';
import { opCaller, checkedOps } from '@appdyno/testing/calls.js';
import { passcodeTool, ServerContext, UNLOCKED } from '@appdyno/ops';
import { passcodeCommand } from '../packages/appdyno/src/passcode-command.js';
import { Adb, androidProvider, PASSCODE_CAPPED, PASSCODE_WRONG, stateDir } from './workspace.js';
import { SUITE_POLICY, type Call } from './helpers.js';
import { untilWithin } from './until.js';

/**
 * The saved passcode typed on an emulator's own lock screen, by its own gate: APPDYNO_PASSCODE_EMULATOR names an
 * emulator made for the run and deleted after it, never one other runs share, and APPDYNO_PASSCODE_PIN the PIN the
 * script around the run gives it, which that script can take off whatever happens here. No sweep runs it, as it sets
 * a PIN and makes the lock screen wait. The store is one in memory: no keychain hears of it. Saved by
 * `set_device passcode` and by the command line's standard input; `set_device unlock` and a read open the device; a
 * recording across it keeps no frame of it; the PIN is in no log of the device or this Mac and no file the run made; a
 * wrong one is tried once, three cap it, and a wait on the lock screen is refused with no key; nothing is typed on a
 * device that is open, nor on a server with it off.
 */
const SERIAL = process.env.APPDYNO_PASSCODE_EMULATOR ?? '';
const PIN = process.env.APPDYNO_PASSCODE_PIN ?? '';
const APP = 'dev.appdyno.fixture';
// the device's whole log is searched, which is more than the default buffer holds
const adb = (command: string) =>
  execFileSync('adb', ['-s', SERIAL, 'shell', command], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  }).trim();
const until = untilWithin(15_000);
const showing = () => /isKeyguardShowing=true|mShowingLockscreen=true/.test(adb('dumpsys window'));
/** The system's own count of wrong entries since the last right one (API 37's rate limiter): a key typed shows here. */
const failed = () => Number(/numFailures=(\d+)/.exec(adb('dumpsys lock_settings'))?.[1] ?? -1);
const lock = async () => {
  adb('input keyevent KEYCODE_SLEEP');
  await until('the keyguard', () => showing());
};
/** The PIN typed by the test's own path, as a person would: the feature has no part in it. */
const byHand = async (pin: string) => {
  adb('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard');
  await new Promise((r) => setTimeout(r, 1_500));
  adb(`input text ${pin}; input keyevent 66`);
};
// each digit one on: of its length, and never the right one
const wrong = () => PIN.replace(/\d/g, (d) => String((Number(d) + 1) % 10));

/** Every file under `dir` written since `since`, as one text. */
const everythingIn = (dir: string, since = 0): string =>
  existsSync(dir)
    ? readdirSync(dir)
        .map((f) => {
          const p = join(dir, f);
          const s = statSync(p);
          if (s.isDirectory()) return everythingIn(p, since);
          return s.mtimeMs >= since ? readFileSync(p).toString('latin1') : '';
        })
        .join('\n')
    : '';
/** The PIN's digits in order, as a run of digits of its own. */
const holds = (text: string) => new RegExp(`(^|\\D)${PIN}(\\D|$)`).test(text);

describe.runIf(SERIAL.startsWith('emulator-') && /^\d{4,16}$/.test(PIN))(
  'the saved passcode on an emulator',
  () => {
    const counted = mkdtempSync(join(tmpdir(), 'appdyno-passcode-count-'));
    const began = Date.now();
    const artifacts = mkdtempSync(join(tmpdir(), 'appdyno-passcode-files-'));
    const provider = androidProvider(new Adb());
    let ctx: ServerContext;
    let call: Call;
    const serverOf = (policy = SUITE_POLICY) => {
      const c = new ServerContext({ ...policy, writeDirs: [tmpdir(), artifacts] }, [provider], {
        device: SERIAL,
        app: APP,
      });
      return { c, call: opCaller(checkedOps(c)) };
    };
    const text = async (name: Parameters<Call>[0], args: Record<string, unknown> = {}) =>
      (await call(name, args)).text;

    beforeAll(() => {
      passcodeTool(fakeSecretTool(), counted);
      // a refusal would quote the PIN, and is said in words of its own
      expect(
        /Pin set/i.test(adb(`cmd lock_settings set-pin ${PIN} 2>&1 || true`)),
        'the PIN set',
      ).toBe(true);
      // the setup's command line held the PIN: what is searched below begins after it
      adb('logcat -c');
      ({ c: ctx, call } = serverOf());
      adb('input keyevent KEYCODE_WAKEUP');
      adb(`am start -W -n ${APP}/.MainActivity`);
    }, 120_000);

    afterAll(async () => {
      ctx.close();
      if (showing()) await byHand(PIN);
      const cleared = adb(`cmd lock_settings clear --old ${PIN} 2>&1 || true`).includes('cleared');
      passcodeTool(() => Promise.reject(new Error('no store outside a test')));
      expect(cleared, 'the PIN cleared').toBe(true);
      expect(adb('dumpsys lock_settings')).not.toMatch(/CredentialType: (PIN|Password)/i);
    }, 120_000);

    it('opens it by set_device unlock, then by a read, once saved by the tool', async () => {
      expect(await text('set_device', { name: 'passcode', value: PIN })).toMatch(
        /^a passcode is saved/,
      );
      await lock();
      expect(await text('set_device', { name: 'unlock' })).toBe(UNLOCKED);
      expect(showing()).toBe(false);
      await lock();
      const read = await text('read_screen');
      expect(read.split(UNLOCKED)).toHaveLength(2);
      expect(showing()).toBe(false);
    }, 120_000);

    it('opens it once saved by the command line from its standard input', async () => {
      const said: string[] = [];
      const use = { line: () => Promise.resolve(PIN), say: (l: string) => void said.push(l) };
      expect(await passcodeCommand(['set', '--device', SERIAL], use, [provider])).toBe(0);
      expect(said.join('\n')).not.toContain(PIN);
      await lock();
      expect(await text('set_device', { name: 'unlock' })).toBe(UNLOCKED);
    }, 120_000);

    it('keeps no frame of the unlock in a recording across it, and the PIN in no log and no file', async () => {
      const video = join(artifacts, 'across.mp4');
      expect(
        (await call('record_session', { kind: 'video', action: 'start', file: video })).error,
      ).toBe(false);
      await new Promise((r) => setTimeout(r, 1_500));
      await lock();
      expect(await text('set_device', { name: 'unlock' })).toBe(UNLOCKED);
      await new Promise((r) => setTimeout(r, 1_500));
      const stopped = await text('record_session', { kind: 'video', action: 'stop' });
      expect(stopped).toMatch(/no frame of [\d.]+ s in which the saved passcode was typed/);
      // the hold ended a segment, not the recording
      expect(stopped).toMatch(/2 segments joined/);
      expect(stopped).not.toMatch(/exited with/);
      expect(existsSync(video)).toBe(true);
      const searched = {
        'the device log': adb('logcat -d -v raw'),
        "this Mac's state folder, since the run began": everythingIn(stateDir(), began),
        'the folder of the count': everythingIn(counted),
        'the files of the run': everythingIn(artifacts),
        'the traces of the run': everythingIn(process.env.APPDYNO_TRACES_DIR ?? artifacts),
      };
      // nothing found in nothing would say nothing
      expect(searched['the device log'].length).toBeGreaterThan(1_000);
      for (const [where, said] of Object.entries(searched)) expect(holds(said), where).toBe(false);
    }, 120_000);

    it('tries a wrong one once, caps at three, refuses a save, and a hand that opens it lifts that', async () => {
      const before = failed();
      expect(await text('set_device', { name: 'passcode', value: wrong() })).toMatch(/replaced/);
      await lock();
      expect(await text('set_device', { name: 'unlock' })).toContain(PASSCODE_WRONG);
      expect(failed()).toBe(before + 1);
      // the same one is not tried again
      expect(await text('set_device', { name: 'unlock' })).toContain(PASSCODE_WRONG);
      expect(failed()).toBe(before + 1);
      // the third wrong one in a row is refused in the cap's words
      for (const [n, said] of [
        [2, PASSCODE_WRONG],
        [3, PASSCODE_CAPPED],
      ] as const) {
        await call('set_device', { name: 'passcode', value: `${wrong()}${String(n)}` });
        expect(await text('set_device', { name: 'unlock' })).toContain(said);
      }
      expect(failed()).toBe(before + 3);
      expect(await text('set_device', { name: 'passcode', value: PIN })).toContain(PASSCODE_CAPPED);
      await byHand(PIN);
      await until('the device open', () => !showing());
      expect(await text('set_device', { name: 'unlock' })).toBe('not locked');
      expect(await text('set_device', { name: 'passcode', value: PIN })).toMatch(/replaced/);
    }, 120_000);

    it('refuses a lock screen that says to wait, with no key, and opens it once the wait is over', async () => {
      await lock();
      adb('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard');
      await new Promise((r) => setTimeout(r, 1_500));
      // the system's own wait comes at five wrong entries in a row, each another, as a guess said again may not count
      for (let i = 0; i < 5; i++) {
        adb(`input text ${wrong()}${String(i)}; input keyevent 66`);
        await new Promise((r) => setTimeout(r, 1_500));
      }
      const before = failed();
      expect(before).toBeGreaterThanOrEqual(5);
      expect(await text('set_device', { name: 'unlock' })).toMatch(/wait/);
      expect(failed()).toBe(before);
      expect(await text('set_device', { name: 'passcode' })).toBe('saved');
      // a minute on API 37: until it is over, each unlock is refused alike, with no key
      let said = '';
      await until(
        'the end of the wait',
        async () => !(said = await text('set_device', { name: 'unlock' })).includes('wait'),
        120_000,
      );
      expect(said).toBe(UNLOCKED);
      expect(failed()).toBe(0);
    }, 180_000);

    it('types nothing on a device that is open', async () => {
      const before = failed();
      adb(`am start -W -n ${APP}/.MainActivity`);
      expect(showing()).toBe(false);
      expect(await text('set_device', { name: 'unlock' })).toBe('not locked');
      expect(failed()).toBe(before);
    }, 60_000);

    it('saves and unlocks nothing on a server with it off', async () => {
      const off = serverOf({ ...SUITE_POLICY, passcode: false });
      try {
        expect(await off.call('set_device', { name: 'passcode', value: PIN })).toMatchObject({
          error: true,
        });
        await lock();
        expect(await off.call('set_device', { name: 'unlock' })).toMatchObject({ error: true });
        const read = await off.call('read_screen');
        expect(read.error).toBe(true);
        expect(read.text).toMatch(/DEVICE_LOCKED|locked/);
        expect(showing()).toBe(true);
      } finally {
        off.c.close();
      }
      expect(await text('set_device', { name: 'unlock' })).toBe(UNLOCKED);
    }, 120_000);
  },
);
