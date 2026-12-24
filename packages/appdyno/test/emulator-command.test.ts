import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emulatorCommand } from '../src/emulator-command.js';

let avds = '';

/** An AVD as Android Studio writes one, of this image and RAM. */
const avd = (name: string, api = '36', ram = 2048) => {
  mkdirSync(join(avds, `${name}.avd`));
  writeFileSync(
    join(avds, `${name}.avd/config.ini`),
    `image.sysdir.1=system-images/android-${api}/google_apis/arm64-v8a/\nhw.ramSize=${String(ram)}\n`,
  );
};
const run = (args: string[]) => {
  const out: string[] = [];
  const err: string[] = [];
  const code = emulatorCommand(
    args,
    (l) => out.push(l),
    (l) => err.push(l),
  );
  return { code, out, err };
};

beforeEach(() => {
  avds = mkdtempSync(join(tmpdir(), 'appdyno-avd-'));
  vi.stubEnv('ANDROID_AVD_HOME', avds);
});
afterEach(() => vi.unstubAllEnvs());

describe('appdyno emulator lean', () => {
  it("marks a person's AVD lean from its next start, saying with what and of its snapshot, and --undo takes it off", () => {
    avd('Pixel_9');
    expect(run(['lean', 'Pixel_9'])).toEqual({
      code: 0,
      out: [
        'Pixel_9 starts lean from its next start by appdyno, with -lowram -no-audio -no-window',
        expect.stringMatching(/^a Quick Boot snapshot saved at another RAM size /) as unknown,
      ],
      err: [],
    });
    expect(existsSync(join(avds, 'Pixel_9.avd/appdyno-lean'))).toBe(true);
    expect(run(['lean', 'Pixel_9']).out).toEqual(['Pixel_9 is lean already, so nothing changed']);
    expect(run(['lean', 'Pixel_9', '--undo']).out).toEqual([
      'Pixel_9 starts as before from its next start by appdyno: with its window, its sound and the RAM the emulator gives it',
    ]);
    expect(existsSync(join(avds, 'Pixel_9.avd/appdyno-lean'))).toBe(false);
    expect(run(['lean', 'Pixel_9', '--undo']).out).toEqual([
      'Pixel_9 was not lean, so nothing changed',
    ]);
  });

  it('says that an API 37 AVD of 2048 MB, as Android Studio makes one, starts at the RAM measured', () => {
    avd('Next', '37.0');
    expect(run(['lean', 'Next']).out[0]).toBe(
      'Next starts lean from its next start by appdyno, with -memory 3072 -lowram -no-audio -no-window',
    );
  });

  it('changes nothing where the AVD has no profile, or the words are wrong', () => {
    avd('Prior', '35');
    expect(run(['lean', 'Prior'])).toEqual({
      code: 1,
      out: [],
      err: ['Prior: API 35 has no lean profile yet, so nothing changed'],
    });
    avd('Next', '37.0', 4096);
    expect(run(['lean', 'Next']).err).toEqual([
      'Next: its RAM is 4096 MB, and API 37 was measured lean at 3072 MB, so nothing changed',
    ]);
    expect(existsSync(join(avds, 'Next.avd/appdyno-lean'))).toBe(false);
    expect(() => run(['lean', 'Gone'])).toThrow('no AVD Gone');
    expect(run(['fat', 'Prior']).code).toBe(2);
    expect(run(['lean']).code).toBe(2);
  });
});
