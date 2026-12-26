import { mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fakeSecretTool } from '@appdyno/testing/fake-secrets.js';
import { passcodeTool, UNLOCKED } from '@appdyno/ops';
import { Devicectl, PASSCODE_WRONG, stateDir, sleep as pause } from './workspace.js';
import { IPHONE_FIXTURE, opsOn, runnerPhones, type Call } from './helpers.js';
import { untilWithin } from './until.js';

/**
 * The saved passcode typed by the runner on our own iPhone's lock screen, by its own gate, on a day with its owner: he
 * sets a test passcode of 4 or 6 digits on the phone, with Require Passcode set to Immediately, and gives it in chat;
 * the run is given the phone as APPDYNO_PASSCODE_IPHONE and that passcode as APPDYNO_PASSCODE_PIN, the fixture as the
 * iPhone suites take it, and the store is one in memory, so no keychain hears of it. No sweep runs it. Saved
 * by `set_device passcode`; `set_device unlock` and a read open the phone; a recording of it refuses the unlock; the
 * passcode is in nothing `xcodebuild` keeps nor any file the run made; a wrong one is tried once, far from the cap. He
 * takes the passcode off the phone afterwards.
 */
const IPHONE = process.env.APPDYNO_PASSCODE_IPHONE ?? '';
const PASSCODE = process.env.APPDYNO_PASSCODE_PIN ?? '';
const APP = 'dev.appdyno.fixture';
const until = untilWithin(15_000);
const wanted = async () => (await new Devicectl(IPHONE).passcodeWanted()) === true;

/** Every file under `dir` written since `since`, as one text. */
const everythingIn = (dir: string, since: number): string =>
  readdirSync(dir, { recursive: true })
    .map((f) => join(dir, String(f)))
    .filter((f) => statSync(f).isFile() && statSync(f).mtimeMs >= since)
    .map((f) => readFileSync(f).toString('latin1'))
    .join('\n');

describe.runIf(IPHONE && IPHONE_FIXTURE && /^\d{4}(\d{2})?$/.test(PASSCODE))(
  'the saved passcode on an iPhone',
  () => {
    const began = Date.now();
    const artifacts = mkdtempSync(join(tmpdir(), 'appdyno-passcode-iphone-'));
    let call: Call;
    const text = async (name: Parameters<Call>[0], args: Record<string, unknown> = {}) =>
      (await call(name, args)).text;
    const lock = async () => {
      await call('press_key', { key: 'lock' });
      await until('the passcode wanted', wanted);
    };

    beforeAll(async () => {
      passcodeTool(fakeSecretTool(), mkdtempSync(join(tmpdir(), 'appdyno-passcode-count-')));
      await new Devicectl(IPHONE).install(IPHONE_FIXTURE);
      call = opsOn(runnerPhones(), IPHONE, APP).call;
    }, 300_000);

    afterAll(async () => {
      await call('set_device', { name: 'passcode', value: '' }).catch(() => undefined);
      passcodeTool(() => Promise.reject(new Error('no store outside a test')));
    });

    it('opens it by set_device unlock, then by a read, by the runner', async () => {
      expect(await text('set_device', { name: 'passcode', value: PASSCODE })).toMatch(
        /^a passcode is saved/,
      );
      await lock();
      expect(await text('set_device', { name: 'unlock' })).toBe(UNLOCKED);
      expect(await wanted()).toBe(false);
      await lock();
      expect((await text('read_screen')).split(UNLOCKED)).toHaveLength(2);
    }, 120_000);

    it('refuses to type it while a recording of the phone runs, and types nothing', async () => {
      const video = join(artifacts, 'across.mp4');
      expect(
        (await call('record_session', { kind: 'video', action: 'start', file: video })).error,
      ).toBe(false);
      try {
        await lock();
        expect(await text('set_device', { name: 'unlock' })).toMatch(/a recording of .* runs/);
        expect(await wanted()).toBe(true);
      } finally {
        await call('record_session', { kind: 'video', action: 'stop' });
      }
      expect(await text('set_device', { name: 'unlock' })).toBe(UNLOCKED);
    }, 180_000);

    it("leaves no word of it in what xcodebuild keeps, this Mac's state folder or the files of the run", () => {
      const kept = join(stateDir(), `ios-${IPHONE}.kept`);
      const keptFiles = (readdirSync(kept, { recursive: true }) as string[])
        .map((f) => join(kept, f))
        .filter((f) => statSync(f).isFile());
      // nothing found in nothing would say nothing: this is where XCTest's lines were
      expect(keptFiles.some((f) => /Session-.*\.log$/.test(f))).toBe(true);
      const digits = new RegExp(`(^|\\D)${PASSCODE}(\\D|$)`);
      for (const [where, said] of Object.entries({
        'what xcodebuild keeps': everythingIn(kept, 0),
        "the runner's log": readFileSync(join(stateDir(), `ios-${IPHONE}.log`)).toString('latin1'),
        "this Mac's state folder, since the run began": everythingIn(stateDir(), began),
        'the files of the run': everythingIn(artifacts, 0),
      })) {
        expect(digits.test(said), where).toBe(false);
        // no key pressed on the keypad by its label
        expect(said, where).not.toMatch(/Tap "\d" Button/);
      }
    }, 60_000);

    it('tries a wrong one once and stops there, far from the cap, then opens it with the right one', async () => {
      // each digit one on: of its length, and never the right one
      const wrong = PASSCODE.replace(/\d/g, (d) => String((Number(d) + 1) % 10));
      await call('set_device', { name: 'passcode', value: wrong });
      await lock();
      expect(await text('set_device', { name: 'unlock' })).toContain(PASSCODE_WRONG);
      // the same one is not tried again
      expect(await text('set_device', { name: 'unlock' })).toContain(PASSCODE_WRONG);
      await pause(1_000);
      await call('set_device', { name: 'passcode', value: PASSCODE });
      expect(await text('set_device', { name: 'unlock' })).toBe(UNLOCKED);
    }, 120_000);
  },
);
