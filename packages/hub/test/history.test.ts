import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { recordsOf, saveRun } from '@appdyno/perf';
import { spokenDone } from '../src/activity-words.js';
import { measureHistory } from '../src/history.js';

const phone = {
  serial: 'R58M' as string,
  platform: 'android' as const,
  model: 'SM',
  os: '16',
  virtual: false,
};
const dirs: string[] = [];

const dir = () => {
  const made = mkdtempSync(join(tmpdir(), 'appdyno-history-'));
  dirs.push(made);
  return made;
};

const run = (
  name: string,
  at: string,
  samples: number[],
  device = phone,
  context: Partial<Parameters<typeof recordsOf>[0]> = {},
) =>
  recordsOf(
    {
      run: name,
      app: 'dev.app',
      scenario: 'launch-cold',
      source: '',
      raw: '',
      device,
      build: 'release',
      load: { host: [1, 1, 1], hostCpus: 10 },
      tool: '',
      at,
      ...context,
    },
    [{ kind: 'launch.ttid_ms', unit: 'ms', samples }],
  );

const steady = [400, 402, 398, 401, 399];
const slow = [950, 955, 948, 952, 951];
const fourDays = async (d: string) => {
  for (const [i, day] of ['01', '02', '03', '04'].entries())
    await saveRun(d, run(`r${i}`, `2026-11-${day}T10:00:00Z`, steady));
};
const late = '2026-11-05T11:00:00Z';

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('what a window says of past measures', () => {
  it('has nothing to say of an app never measured', async () => {
    expect(await measureHistory(dir(), 'dev.app', phone.serial)).toEqual([]);
  });

  it('says a first number as a number, with when', async () => {
    const d = dir();
    await saveRun(d, run('a', '2026-11-05T10:00:00Z', steady));
    const [line] = await measureHistory(d, 'dev.app', phone.serial);
    // when, as the window says it while it draws: a line said once stood at "1 second ago" for minutes
    expect(line).toMatchObject({
      title: 'Cold launch',
      value: '400 ms',
      flagged: false,
      detail: 'median of 5',
    });
    expect(line?.at).toBe(Date.parse('2026-11-05T10:00:00Z'));
    // a phone's number needs no caution, and the time is no tooltip
    expect(line?.why).toBeUndefined();
  });

  it("keeps the caution of a number an emulator measured, as the measure's own line gave it", async () => {
    const d = dir();
    const emulator = { ...phone, serial: 'emulator-5554', virtual: true };
    await saveRun(d, run('a', '2026-11-05T10:00:00Z', steady, emulator));
    const [line] = await measureHistory(d, 'dev.app', emulator.serial);
    expect(line?.why).toBe('virtual device: compare only with its kind');
  });

  it('calls a regression what the gate would, newest first, in words', async () => {
    const d = dir();
    for (const [i, day] of ['01', '02', '03', '04'].entries())
      await saveRun(d, run(`r${i}`, `2026-11-${day}T10:00:00Z`, steady));
    await saveRun(d, run('late', '2026-11-05T11:00:00Z', [950, 955, 948, 952, 951]));
    const lines = await measureHistory(d, 'dev.app', phone.serial);
    expect(lines[0]).toMatchObject({ verdict: 'regression', flagged: true });
    expect(lines[0]?.title).toMatch(/^Regression \+55\d ms$/);
    expect(lines[0]?.detail).toBe('Cold launch 951 ms, median of 5');
    expect(lines[1]?.title).toBe('Cold launch');
  });

  it('will not call what has too few samples', async () => {
    const d = dir();
    for (const [i, day] of ['01', '02', '03', '04'].entries())
      await saveRun(d, run(`r${i}`, `2026-11-${day}T10:00:00Z`, steady));
    await saveRun(d, run('few', '2026-11-05T11:00:00Z', [950, 955, 948]));
    const [line] = await measureHistory(d, 'dev.app', phone.serial);
    expect(line).toMatchObject({
      title: 'Could not judge: 3 of 5 samples',
      flagged: true,
      verdict: 'inconclusive',
    });
  });

  it('leaves a run under load out of what later runs are judged by, as the gate does', async () => {
    const d = dir();
    await saveRun(
      d,
      run('hot', '2026-10-31T10:00:00Z', steady, phone, {
        load: { host: [1, 1, 1], hostCpus: 10 },
        thermal: 3,
      }),
    );
    await fourDays(d);
    await saveRun(d, run('late', late, slow));
    const [line] = await measureHistory(d, 'dev.app', phone.serial);
    expect(line).toMatchObject({ verdict: 'regression', flagged: true });
    expect(line?.title).toMatch(/^Regression \+55\d ms$/);
  });

  it('judges a run by the runs of its own build alone, an earlier debug build or not', async () => {
    const d = dir();
    await saveRun(d, run('debug', '2026-10-31T10:00:00Z', steady, phone, { build: 'debug' }));
    await fourDays(d);
    await saveRun(d, run('late', late, slow));
    const [line] = await measureHistory(d, 'dev.app', phone.serial);
    expect(line).toMatchObject({ verdict: 'regression', flagged: true });
  });

  it('holds a run of another compile state apart too', async () => {
    const d = dir();
    await fourDays(d);
    await saveRun(d, run('late', late, slow, phone, { compile: 'speed' }));
    const [line] = await measureHistory(d, 'dev.app', phone.serial);
    expect(line).toMatchObject({ title: 'Cold launch', value: '951 ms', flagged: false });
  });

  it('says how many samples a number is of and what stood behind it, though nothing is called of it', async () => {
    const d = dir();
    await fourDays(d);
    await saveRun(d, run('one', late, [404], phone, { thermal: 3 }));
    const scrolls = run('list', '2026-11-05T12:00:00Z', [4, 4, 5], phone, {
      scenario: 'scroll-list',
      load: { host: [1, 1, 1], hostCpus: 10, mirrored: true },
    }).map((r) => ({ ...r, kind: 'frames.jank_percent', unit: 'percent' as const }));
    await saveRun(d, scrolls);
    const [scrolled, launched] = await measureHistory(d, 'dev.app', phone.serial);
    expect(scrolled).toMatchObject({
      title: 'Scroll',
      value: '4% jank',
      flagged: false,
      detail: '3 rounds, stream running',
    });
    expect(launched).toMatchObject({
      title: 'Cold launch',
      value: '404 ms',
      flagged: false,
      detail: 'median of 1, hot device',
    });
  });

  it('calls a first number of a build a first number, with nothing of its kind to judge by', async () => {
    const d = dir();
    await fourDays(d);
    await saveRun(d, run('late', late, slow, phone, { build: 'debug' }));
    const [line] = await measureHistory(d, 'dev.app', phone.serial);
    expect(line).toMatchObject({ title: 'Cold launch', value: '951 ms', flagged: false });
  });

  it('says a worse run under load is one it could not judge', async () => {
    const d = dir();
    await fourDays(d);
    await saveRun(d, run('late', late, slow, phone, { thermal: 3 }));
    const [line] = await measureHistory(d, 'dev.app', phone.serial);
    expect(line).toMatchObject({
      title: 'Could not judge: measured under load',
      flagged: true,
      verdict: 'inconclusive',
    });
  });

  it('says a mirror where a mirror is why, as a window is no load', async () => {
    const d = dir();
    await fourDays(d);
    await saveRun(
      d,
      run('late', late, slow, phone, {
        load: { host: [1, 1, 1], hostCpus: 10, mirrored: true },
      }),
    );
    const [line] = await measureHistory(d, 'dev.app', phone.serial);
    expect(line).toMatchObject({
      title: 'Could not judge: measured with a mirror running',
      flagged: true,
      verdict: 'inconclusive',
    });
  });

  it('calls a faster run an improvement, by as much, and no alarm', async () => {
    const d = dir();
    await fourDays(d);
    await saveRun(d, run('late', late, [200, 202, 198, 201, 199]));
    const [line] = await measureHistory(d, 'dev.app', phone.serial);
    expect(line).toMatchObject({
      verdict: 'improvement',
      flagged: false,
      detail: 'Cold launch 200 ms, median of 5',
    });
    expect(line?.title).toMatch(/^Improvement -20\d ms$/);
  });

  it('keeps a run from a window out of what the next is judged by', async () => {
    const d = dir();
    await fourDays(d);
    await saveRun(
      d,
      run('mirrored', '2026-11-05T09:00:00Z', slow, phone, {
        load: { host: [1, 1, 1], hostCpus: 10, mirrored: true },
      }),
    );
    await saveRun(d, run('late', late, slow));
    const [line] = await measureHistory(d, 'dev.app', phone.serial);
    expect(line).toMatchObject({ verdict: 'regression' });
  });

  it('says too few runs when a whole run has nothing but two runs to go by', async () => {
    const d = dir();
    await saveRun(d, run('a', '2026-11-01T10:00:00Z', steady));
    await saveRun(d, run('b', '2026-11-02T10:00:00Z', steady));
    await saveRun(d, run('late', late, slow));
    const [line] = await measureHistory(d, 'dev.app', phone.serial);
    expect(line).toMatchObject({
      title: 'Could not judge: too few runs before it',
      flagged: true,
      verdict: 'inconclusive',
    });
  });

  it('shows only this device, while judging by its class', async () => {
    const d = dir();
    await saveRun(d, run('other', '2026-11-05T10:00:00Z', steady, { ...phone, serial: 'OTHER' }));
    expect(await measureHistory(d, 'dev.app', phone.serial)).toEqual([]);
  });
});

describe('what a tool did, as a person reads it', () => {
  it('drops the ref and the quotes', () => {
    expect(spokenDone('tapped e12 "Sign in"')).toBe('Tapped Sign in');
    expect(spokenDone('dragged e1 "A" to e2 "B"')).toBe('Dragged A to B');
    expect(spokenDone('swiped (up)')).toBe('Swiped up');
    // a ref as a screen gives it today, and what a typing or a key adds of how it was read back
    expect(spokenDone('tapped @m8r7 "List"')).toBe('Tapped List');
    expect(spokenDone('typed (5 characters, submitted, read back)')).toBe('Typed 5 characters');
    expect(spokenDone('pressed back (the screen was not read)')).toBe('Pressed back');
    expect(spokenDone('brought dev.app to the front, on the screen it was on')).toBe(
      'Brought dev.app to the front',
    );
    // which app an agent's next calls mean is nothing a person asked
    for (const later of ['later calls mean it', 'later calls still mean dev.app'])
      expect(spokenDone(`brought dev.shop to the front, on the screen it was on; ${later}`)).toBe(
        'Brought dev.shop to the front',
      );
    expect(spokenDone('tapped 100,200')).toBe('Tapped 100,200');
    expect(
      spokenDone(
        'sent appdyno-fixture://open/form, and the system asks: Open in "appdyno fixture"? (Cancel, Open): answer it with answer_alert',
      ),
    ).toBe(
      'Sent appdyno-fixture://open/form, and the system asks: Open in "appdyno fixture"? (Cancel, Open)',
    );
    // a restore says Restoring as it goes, and in-app capture and the Network pane's Stop for the probes it leaves
    expect(spokenDone('putting back dark_mode, 1 of 3')).toBe('Restoring dark_mode, 1 of 3');
    expect(spokenDone('liquid_glass: 0.30; put back when this session ends, or by restore')).toBe(
      'Liquid_glass: 0.30; restored when this session ends, or by Restore All',
    );
    expect(
      spokenDone(
        'restored dark_mode: on\nlet go of the view probe in dev.app; the frame probe in dev.app: a probe stays in its app until the app next starts\nkept the network probe in dev.app, whose capture still runs: capture_network stop ends it',
      ),
    ).toBe(
      'Restored dark_mode: on\nlater launches of dev.app go without in-app capture: it stays in an app until the app next starts\nkept in-app capture in dev.app while its network capture runs: Stop in the Network pane ends it',
    );
    expect(spokenDone(undefined)).toBeUndefined();
  });
});
