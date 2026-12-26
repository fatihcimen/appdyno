import { describe, expect, it } from 'vitest';
import { energy } from '../src/perf/app.js';
import type { PerfDevice } from '../src/perf/shared.js';

const UID = 10_192;
const usage = (row: string) =>
  `  Estimated power use (mAh):\n    Capacity: 3000, Computed drain: 0, actual drain: 0\n${row}\n\n`;
const row = (mah: number, cpu: number) =>
  `    UID u0a192: ${mah} ( cpu=${cpu} (1s) screen=0.1 (5s) ) `;

/** A device that answers what a read asks, in turn, and says which commands it was given. */
function device(
  reads: string[],
  guard = 'Enabled: no-auto-reset',
  battery = 'AC powered: true',
  virtual = false,
) {
  const sent: string[] = [];
  let tick = 0;
  const left = [...reads];
  const shell = (cmd: string) => {
    const c = cmd.replace(/^LC_ALL=C /, '');
    sent.push(c);
    if (c.startsWith('pm list packages')) return Promise.resolve(`package:dev.app uid:${UID}\n`);
    if (c.startsWith('pidof')) return Promise.resolve('4242\n');
    if (c.startsWith('cat /proc/4242/stat'))
      return Promise.resolve(`4242 (app) S 1 2 3 4 5 6 7 8 9 10 ${(tick += 200)} 0 0 0\n100\n`);
    if (c.includes('netstats')) return Promise.resolve('');
    if (c === 'dumpsys battery')
      return Promise.resolve(`Current Battery Service state:\n${battery}\n`);
    if (c.includes('enable no-auto-reset')) return Promise.resolve(guard);
    if (c.includes('batterystats --usage')) return Promise.resolve(left.shift() ?? '');
    return Promise.resolve('');
  };
  return { sent, d: { serial: 'x', virtual, shell } as unknown as PerfDevice };
}

describe('energy on Android', () => {
  it('is the count of the window, a model of Android, with the battery put back', async () => {
    const { d, sent } = device([usage(row(1, 0.5)), usage(row(1.5, 0.9))]);
    const { value } = await energy(d, 'dev.app', 10);
    expect(value).toMatchObject({ mah: 0.5, modelled: true });
    expect(value.note).toMatch(/batterystats/);
    expect(value.mj).toBeUndefined();
    expect(sent.indexOf('dumpsys batterystats enable no-auto-reset')).toBeLessThan(
      sent.indexOf('dumpsys battery unplug'),
    );
    expect(sent.at(-1)).toMatch(/battery reset; dumpsys batterystats disable no-auto-reset/);
  });

  it("is this tool's model where the power profile computes nothing", async () => {
    // no row at all, as an emulator's for an app that only used the CPU
    const none = await energy(device([usage(''), usage('')]).d, 'dev.app', 10);
    expect(none.value).toMatchObject({ modelled: true, breakdown: { network: 0 } });
    expect(none.value.mj).toBeGreaterThan(0);
    // a row that grew, with nothing for a core that was busy
    const flat = await energy(device([usage(row(1, 0)), usage(row(1.2, 0))]).d, 'dev.app', 10);
    expect(flat.value.note).toMatch(/A model, not a reading/);
    expect(flat.value.mah).toBeUndefined();
  });

  it("is this tool's model on an emulator whatever its profile counts, as an idle app's screen there", async () => {
    // API 37's emulator: an idle window grew a ten-thousandth of a mAh, a busy one next to nothing
    const { d } = device([usage(row(1, 0)), usage(row(1.0001, 0))], undefined, undefined, true);
    // an app at rest: its CPU time stays where it was
    const idle = {
      ...d,
      shell: (cmd: string) =>
        cmd.includes('/proc/4242/stat')
          ? Promise.resolve('4242 (app) S 1 2 3 4 5 6 7 8 9 10 0 0 0 0\n100\n')
          : d.shell(cmd),
    };
    const { value } = await energy(idle, 'dev.app', 10);
    expect(value.note).toMatch(/A model, not a reading/);
    expect(value.mah).toBeUndefined();
    expect(value.mj).toBe(0);
  });

  it('never unplugs a build that does not take the guard', async () => {
    const { d, sent } = device([usage(row(1, 0.5)), usage(row(1.5, 0.9))], 'unknown option');
    const { value } = await energy(d, 'dev.app', 10);
    expect(sent).not.toContain('dumpsys battery unplug');
    expect(value.note).toMatch(/A model, not a reading/);
    // nothing was changed, so nothing is put back: a reset would let go of a level someone holds
    expect(sent.filter((c) => c.includes('battery reset'))).toEqual([]);
  });

  it('leaves a battery held unplugged, as Doze holds it, as it is held', async () => {
    const stopped = "  (UPDATES STOPPED -- use 'reset' to restart)\n  AC powered: false";
    const { d, sent } = device([usage(row(1, 0.5)), usage(row(1.5, 0.9))], undefined, stopped);
    const { value } = await energy(d, 'dev.app', 10);
    expect(value).toMatchObject({ mah: 0.5, modelled: true });
    expect(sent.filter((c) => /battery (unplug|reset)|no-auto-reset/.test(c))).toEqual([]);
  });

  const level = "  (UPDATES STOPPED -- use 'reset' to restart)\n  AC powered: true\n  level: 50";

  it('unplugs for the reading a battery held at a level on its charger, and holds it at that level again', async () => {
    const { d, sent } = device([usage(row(1, 0.5)), usage(row(1.5, 0.9))], undefined, level);
    await energy(d, 'dev.app', 10);
    expect(sent).toContain('dumpsys battery unplug');
    expect(sent.at(-1)).toBe(
      'dumpsys battery reset; dumpsys batterystats disable no-auto-reset; dumpsys battery set level 50',
    );
  });

  it('leaves a level held on a charger alone on a build that does not take the guard', async () => {
    const { d, sent } = device([usage(row(1, 0.5)), usage(row(1.5, 0.9))], 'unknown option', level);
    await energy(d, 'dev.app', 10);
    expect(sent.filter((c) => /battery (unplug|reset|set)/.test(c))).toEqual([]);
  });

  it('puts the battery back when a read fails', async () => {
    const { d, sent } = device([]);
    const failing = {
      ...d,
      shell: async (cmd: string) => {
        if (cmd.includes('--usage')) throw new Error('adb went away');
        return d.shell(cmd);
      },
    };
    await expect(energy(failing, 'dev.app', 10)).rejects.toThrow('adb went away');
    expect(sent.at(-1)).toMatch(/battery reset/);
  });
});
