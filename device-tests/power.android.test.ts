import { execFileSync } from 'node:child_process';
import { beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import { Adb, androidProvider } from './workspace.js';
import { opsOn, type Call } from './helpers.js';
import { untilWithin } from './until.js';

/**
 * Android's power states on the fixture, each set, read back by the tool and by adb on its own, and put back, three
 * times over; a job an hour away run now and seen in the app's log; Doze held while the screen is on. On the emulator or
 * the phone APPDYNO_ANDROID_SERIAL names: each goes back as it was, and a phone is left on its charger.
 */
const APP = 'dev.appdyno.fixture';
const SERIAL = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const TIMES = 3;

const adb = (command: string) =>
  execFileSync('adb', ['-s', SERIAL, 'shell', command], { encoding: 'utf8' }).trim();
const until = untilWithin(15_000);

/** What each state reads as, on the device itself, with the battery it rests on. */
const STATES: Record<string, () => string> = {
  doze: () => adb('dumpsys deviceidle get deep; dumpsys deviceidle get force'),
  battery_saver: () => adb('settings get global low_power; settings get global low_power_sticky'),
  standby_bucket: () => adb(`am get-standby-bucket ${APP}`),
  // an op never set and one set back to its default are one mode: the system lists the second by name
  background: () =>
    adb(`cmd appops get ${APP} RUN_ANY_IN_BACKGROUND`).replace(
      /^No operations\.\nDefault mode: allow$/,
      'RUN_ANY_IN_BACKGROUND: default',
    ),
};
const battery = () => adb('dumpsys battery | head -3');

describe.skipIf(!SERIAL)('power states on Android', () => {
  let call: Call;
  let ctx: ReturnType<typeof opsOn>['ctx'];
  beforeAll(() => {
    const o = opsOn(androidProvider(new Adb()), SERIAL, APP);
    call = o.call;
    ctx = o.ctx;
    return () => call('set_device', { name: 'restore' });
  });

  // one case a state, so that a state one device ignores says so alone
  it.each([
    ['doze', 'on', /^IDLE\ntrue$/],
    ['battery_saver', 'on', /^1\n1$/],
    ['standby_bucket', 'rare', /^40$/],
    ['background', 'restricted', /RUN_ANY_IN_BACKGROUND: ignore/],
  ] as const)(
    'sets %s, reads it back, and puts it back with the charger, three times over',
    async (name, value, reads) => {
      let times = 0;
      for (let i = 0; i < TIMES; i++) {
        const was = STATES[name]?.() ?? '';
        const plugged = battery();
        const r = await call('set_device', { name, value });
        expect(r.error ? r.text : '').toBe('');
        expect(r.data.changed).toEqual({ [name]: value });
        expect(STATES[name]?.()).toMatch(reads);
        expect((await call('set_device', { name })).data.value).toMatch(new RegExp(`^${value}`));
        const back = await call('set_device', { name: 'restore' });
        expect(back.data.notRestored).toBeUndefined();
        expect(STATES[name]?.()).toBe(was);
        expect(battery()).toBe(plugged);
        times++;
      }
      console.log(`${name} set, read and put back: ${String(times)} of ${String(TIMES)}`);
    },
  );

  it('runs a job that waits an hour now, and in Doze holds it, screen on, until Doze ends', async () => {
    onTestFinished(() => call('set_device', { name: 'restore' }).then(() => undefined));
    const log = () => adb('logcat -d -s appdyno-fixture:I');
    adb(`am start -S -W -a android.intent.action.VIEW -d 'appdyno-fixture://open/battery' ${APP}`);
    for (const inDoze of [false, true]) {
      if (inDoze) await call('set_device', { name: 'doze', value: 'on' });
      await call('check_element', { selector: { id: 'battery_job_later' }, timeoutMs: 8_000 });
      await call('tap_screen', { selector: { id: 'battery_job_later' }, read: 'none' });
      await until(
        'the job scheduled',
        () => adb(`cmd jobscheduler get-job-state ${APP} 2 || true`) === 'waiting',
      );
      adb('logcat -c');
      // every job the app has scheduled, as a call with no id runs them, and the one by its id in Doze
      const ran = await call('manage_app', { action: 'run_job', ...(inDoze && { service: '2' }) });
      if (!inDoze) {
        expect(ran.text).toBe(`job 2 of ${APP} ran`);
        await until('the job in the app', () => log().includes('job 2 ran'));
        continue;
      }
      expect(ran.text).toMatch(/^job 2 of \S+ waits: the device is in deep Doze \(IDLE\)/);
      expect(adb('dumpsys deviceidle get deep; dumpsys deviceidle get screen')).toBe('IDLE\ntrue');
      expect(log()).not.toContain('job 2 ran');
      await call('set_device', { name: 'restore' });
      await until('the job held, once Doze ended', () => log().includes('job 2 ran'));
    }
    expect(adb('dumpsys deviceidle get deep; dumpsys deviceidle get force')).toBe('ACTIVE\nfalse');
  });

  it('puts them all back at the session end, newest first, the charger last', async () => {
    const was = Object.values(STATES).map((read) => read());
    const plugged = battery();
    for (const [name, value] of [
      ['doze', 'on'],
      ['battery_saver', 'on'],
      ['standby_bucket', 'restricted'],
      ['background', 'restricted'],
    ] as const)
      expect((await call('set_device', { name, value })).error).toBeFalsy();
    // on battery: a phone's updates stopped, an emulator's charger off by its console
    expect(battery()).toMatch(/UPDATES STOPPED|AC powered: false/);
    expect(await ctx.end()).toEqual([]);
    expect(Object.values(STATES).map((read) => read())).toEqual(was);
    expect(battery()).toBe(plugged);
  });
});
