import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Adb } from '@appdyno/driver-android';
import { emulatorCommand } from '../src/emulator-command.js';

let avds = '';

/** An AVD as Android Studio writes one, of this image and RAM. */
const avd = (name: string, api = '36', ram = 2048) => {
  mkdirSync(join(avds, `${name}.avd`), { recursive: true });
  writeFileSync(
    join(avds, `${name}.avd/config.ini`),
    `image.sysdir.1=system-images/android-${api}/google_apis/arm64-v8a/\nhw.ramSize=${String(ram)}\n`,
  );
};
/** An adb with no emulator running. */
const none = { devices: () => Promise.resolve([]) } as unknown as Adb;
const run = async (args: string[]) => {
  const out: string[] = [];
  const err: string[] = [];
  const code = await emulatorCommand(
    args,
    (l) => out.push(l),
    (l) => err.push(l),
    none,
  );
  return { code, out, err };
};

beforeEach(() => {
  avds = mkdtempSync(join(tmpdir(), 'appdyno-avd-'));
  vi.stubEnv('ANDROID_AVD_HOME', avds);
});
afterEach(() => vi.unstubAllEnvs());

describe('appdyno emulator lean', () => {
  it("marks a person's AVD lean from its next start, saying with what and of its snapshot, and --undo takes it off", async () => {
    avd('Pixel_9');
    expect(await run(['lean', 'Pixel_9'])).toEqual({
      code: 0,
      out: [
        'Pixel_9 starts lean from its next start by appdyno, with -lowram -no-audio -no-window',
        expect.stringMatching(/^a Quick Boot snapshot saved at another RAM size /) as unknown,
      ],
      err: [],
    });
    expect(existsSync(join(avds, 'Pixel_9.avd/appdyno-lean'))).toBe(true);
    expect((await run(['lean', 'Pixel_9'])).out).toEqual([
      'Pixel_9 is lean already, so nothing changed',
    ]);
    expect((await run(['lean', 'Pixel_9', '--undo'])).out).toEqual([
      'Pixel_9 starts as before from its next start by appdyno: with its window, its sound and the RAM the emulator gives it',
    ]);
    expect(existsSync(join(avds, 'Pixel_9.avd/appdyno-lean'))).toBe(false);
    expect((await run(['lean', 'Pixel_9', '--undo'])).out).toEqual([
      'Pixel_9 was not lean, so nothing changed',
    ]);
  });

  it('says that an API 37 AVD of 2048 MB, as Android Studio makes one, starts at the RAM measured', async () => {
    avd('Next', '37.0');
    expect((await run(['lean', 'Next'])).out[0]).toBe(
      'Next starts lean from its next start by appdyno, with -memory 3072 -lowram -no-audio -no-window',
    );
  });

  it('changes nothing where the AVD has no profile, or the words are wrong', async () => {
    avd('Prior', '35');
    expect(await run(['lean', 'Prior'])).toEqual({
      code: 1,
      out: [],
      err: ['Prior: API 35 has no lean profile yet, so nothing changed'],
    });
    avd('Next', '37.0', 4096);
    expect((await run(['lean', 'Next'])).err).toEqual([
      'Next: its RAM is 4096 MB, and API 37 was measured lean at 3072 MB, so nothing changed',
      'with memory kept on it is started with the RAM it has: --keep memory',
    ]);
    expect(existsSync(join(avds, 'Next.avd/appdyno-lean'))).toBe(false);
    await expect(run(['lean', 'Gone'])).rejects.toThrow('no AVD Gone');
    expect((await run(['fat', 'Prior'])).code).toBe(2);
    expect((await run(['lean'])).code).toBe(2);
  });

  it('starts it with what --keep names, and says which those are', async () => {
    avd('Pixel_9');
    expect((await run(['lean', 'Pixel_9', '--keep', 'sound'])).out[0]).toBe(
      'Pixel_9 starts lean but for sound from its next start by appdyno, with -lowram -no-window',
    );
    expect((await run(['lean', 'Pixel_9', '--keep', 'sound'])).out).toEqual([
      'Pixel_9 is as asked already, so nothing changed',
    ]);
    // with the RAM it had, no snapshot is in question
    expect((await run(['lean', 'Pixel_9', '--keep', 'memory'])).out).toEqual([
      'Pixel_9 starts lean but for memory from its next start by appdyno, with -no-audio -no-window',
    ]);
    expect((await run(['lean', 'Pixel_9', '--keep', 'memory,sound,window'])).out[0]).toBe(
      'Pixel_9 starts as before from its next start by appdyno: with its window, its sound and the RAM the emulator gives it',
    );
    await expect(run(['lean', 'Pixel_9', '--keep', 'siri'])).rejects.toThrow('no feature siri');
    expect((await run(['lean', 'Pixel_9', '--keep', 'sound', '--undo'])).code).toBe(2);
  });
});

describe('appdyno emulator features', () => {
  it('lists what a lean one does without, by the names --keep takes', async () => {
    const { out } = await run(['features']);
    expect(out.map((l) => l.trim().split(' ')[0])).toEqual(['memory', 'sound', 'window']);
    expect(out[0]).toMatch(/; saves memory: 512 MB on API 36, /);
    expect(out[1]).toMatch(/; what it saves was not measured by itself$/);
    expect(JSON.parse((await run(['features', '--json'])).out.join(''))).toMatchObject({
      features: [{ id: 'memory', saves: 'memory' }, { id: 'sound' }, { id: 'window' }],
    });
  });

  it('says how each stands on the AVD named, and changes those asked alone', async () => {
    avd('Pixel_9');
    const { code, out } = await run(['features', 'Pixel_9', '--off', 'memory,sound']);
    expect(code).toBe(0);
    expect(out.map((l) => l.trim().split(/\s+/).slice(0, 2).join(' '))).toEqual([
      'Pixel_9 (API',
      'memory off',
      'sound off',
      'window on',
    ]);
    expect(out[0]).toBe('Pixel_9 (API 36), shut down:');
    expect(
      JSON.parse((await run(['features', 'Pixel_9', '--on', 'memory', '--json'])).out.join('')),
    ).toMatchObject({
      name: 'Pixel_9',
      running: false,
      features: [{ state: 'on' }, { state: 'off' }, { state: 'on' }],
    });
  });

  it('says why the memory stays on, though turned off, where the RAM was changed since', async () => {
    avd('Pixel_9');
    await run(['lean', 'Pixel_9']);
    avd('Pixel_9', '36', 4096);
    const { out } = await run(['features', 'Pixel_9']);
    expect(out[1]).toMatch(
      /^ {2}memory +on +Full memory\. .*\. It was turned off, and stays on as its RAM is 4096 MB, and API 36 was measured lean at 2048 MB$/,
    );
    expect(out.slice(2).map((l) => l.trim().split(/\s+/)[1])).toEqual(['off', 'off']);
  });

  it('refuses one it cannot change, saying why, and says none of it can be off', async () => {
    avd('Prior', '35');
    expect(await run(['features', 'Prior'])).toEqual({
      code: 1,
      out: [],
      err: ['Prior: API 35 has no lean profile yet, so nothing of it can be off'],
    });
    await expect(run(['features', 'Prior', '--off', 'sound'])).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: 'Prior: API 35 has no lean profile yet',
    });
    expect((await run(['features', '--off', 'sound'])).code).toBe(2);
  });
});
