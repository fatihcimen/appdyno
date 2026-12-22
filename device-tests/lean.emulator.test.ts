import { mkdtempSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { opsOn, type Answer } from './helpers.js';
import {
  Adb,
  AndroidEmulators,
  androidProvider,
  avdDir,
  inCall,
  LEAN_PROFILES,
  run,
} from './workspace.js';

/**
 * An emulator appdyno makes is lean, and drives as any other. One is made here of the newest Android image installed
 * that has a lean profile, named appdyno-leanavd-<pid>: its mark is read in its folder, then it boots, and its own
 * process is read for the lean flags, list_devices for the word, and the guest for its RAM and that it still takes
 * itself for a device of normal RAM; then it is launched into, read and shot over the tools, shut down and deleted. A
 * full one is made beside it and deleted unbooted, as it would open a window and sound on this Mac. Runs with
 * APPDYNO_ANDROID_SERIAL naming an emulator, for a Mac with emulators; that one is not touched.
 */
const RUN = (process.env.APPDYNO_ANDROID_SERIAL ?? '').startsWith('emulator-');
const LONG_MS = 600_000;
const adb = new Adb();
const emulators = new AndroidEmulators(adb);
const apiOf = (id: string) => Number(/;android-(\d+)/.exec(id)?.[1]);
const system = RUN
  ? (await emulators.catalog())?.systems
      .filter((s) => s.lean && !s.fetch)
      .sort((a, b) => apiOf(b.id) - apiOf(a.id))[0]
  : undefined;
if (RUN && !system) console.log('lean.emulator skips: no Android image here has a lean profile');
/** The RAM its profile keeps, in MB, which the emulator raises otherwise. */
const RAM = LEAN_PROFILES[apiOf(system?.id ?? '')]?.ram ?? 0;

const ok = <A extends Answer>(r: A) => {
  expect(r.error ? r.text : '').toBe('');
  return r;
};

describe.skipIf(!system)('a lean emulator', () => {
  const shots = mkdtempSync(join(tmpdir(), 'appdyno-lean-'));
  const name = (kind: string) => `appdyno-leanavd-${kind}-${String(process.pid)}`;
  const made: string[] = [];
  let serial = '';
  const gone = (avd: string) => {
    rmSync(join(avdDir(), `${avd}.avd`), { recursive: true, force: true });
    rmSync(join(avdDir(), `${avd}.ini`), { force: true });
  };
  afterAll(async () => {
    // by the AVD's name where its boot never answered: the emulator it started runs on, detached, with no serial here
    await emulators.shutdown(serial || name('lean')).catch(() => undefined);
    for (const avd of made) gone(avd);
  }, 120_000);
  const make = async (kind: 'lean' | 'full') => {
    const notes: string[] = [];
    const avd = await inCall({ notes }, () =>
      emulators.create({
        name: name(kind),
        model: 'pixel_7',
        system: system?.id ?? '',
        full: kind === 'full',
      }),
    );
    made.push(avd);
    return { avd, notes, marked: existsSync(join(avdDir(), `${avd}.avd/appdyno-lean`)) };
  };

  it('is made marked lean, as its answer says, and a full one beside it is not', async () => {
    const full = await make('full');
    expect([full.marked, full.notes]).toEqual([false, []]);
    gone(full.avd);
    const lean = await make('lean');
    expect(lean.marked).toBe(true);
    expect(lean.notes).toEqual([expect.stringMatching(/^made lean: it starts with -lowram /)]);
  });

  it(
    'boots with the lean flags, which list_devices reads, to a guest of its own RAM that is no low-RAM device',
    async () => {
      const avd = name('lean');
      serial = await emulators.boot(avd);
      const { stdout } = await run('ps', ['-axww', '-o', 'args=']);
      const qemu = stdout.split('\n').find((l) => l.includes(`-avd ${avd} `));
      for (const flag of ['-lowram', '-no-audio', '-no-window']) expect(qemu).toContain(` ${flag}`);
      const listed = (await androidProvider(adb).list()).find((d) => d.serial === serial);
      expect(listed?.model).toMatch(/^lean /);
      const kb = Number(/MemTotal:\s+(\d+)/.exec(await adb.exec(serial, 'cat /proc/meminfo'))?.[1]);
      // the AVD's own RAM, less what the kernel keeps for itself, 3.3% to 3.6% of it here: more were it raised
      expect(kb).toBeGreaterThan(RAM * 1024 * 0.95);
      expect(kb).toBeLessThan(RAM * 1024);
      expect((await adb.exec(serial, 'pm has-feature android.hardware.ram.normal')).trim()).toBe(
        'true',
      );
    },
    LONG_MS,
  );

  it(
    'is launched into, read and shot over the tools, its picture by the emulator with no window',
    async () => {
      expect(serial).not.toBe('');
      const { call, ctx } = opsOn(androidProvider(adb), serial, 'com.android.settings');
      try {
        ok(await call('launch_app'));
        const screen = ok(await call('read_screen'));
        expect(screen.text).toMatch(/Network|Display|Battery/);
        ok(await call('take_screenshot', { file: join(shots, 'lean.png') }));
        expect(existsSync(join(shots, 'lean.png'))).toBe(true);
      } finally {
        await ctx.end().catch(() => []);
        ctx.close();
      }
    },
    LONG_MS,
  );
});
