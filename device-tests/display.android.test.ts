import { execFileSync } from 'node:child_process';
import { beforeAll, describe, expect, it } from 'vitest';
import { Adb, androidProvider } from './workspace.js';
import { opsOn, type Call } from './helpers.js';
import { untilWithin } from './until.js';

/**
 * Android 16's target-36 behaviours held for the fixture, the display made a tablet's, and a still status bar: each
 * set, read back by the tool and by adb on its own, and put back, three times over, and all of them at the session's
 * end. APPDYNO_ANDROID_SERIAL names the emulator or the phone.
 */
const APP = 'dev.appdyno.fixture';
const SERIAL = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const TIMES = 3;

const adb = (command: string) =>
  execFileSync('adb', ['-s', SERIAL, 'shell', command], { encoding: 'utf8' }).trim();
const until = untilWithin(15_000);
// the query makes each link a new intent: one equal to the task's root only brings the task to front
const front = () =>
  adb(
    `am start -W -a android.intent.action.VIEW -d 'appdyno-fixture://open/form?n=${Date.now()}' ${APP}`,
  );

const READS: Record<string, () => string> = {
  compat: () => adb('dumpsys platform_compat | grep -E "name=UNIVERSAL_RESIZABLE_BY_DEFAULT;"'),
  display: () => adb('wm size; wm density'),
  status_bar: () =>
    `${adb('dumpsys activity service com.android.systemui | grep -m1 isInDemoMode=')} ${adb('settings get global sysui_demo_allowed')}`,
};

describe.skipIf(!SERIAL)('compat, the display and the status bar on Android', () => {
  let call: Call;
  let ctx: ReturnType<typeof opsOn>['ctx'];
  beforeAll(() => {
    const o = opsOn(androidProvider(new Adb()), SERIAL, APP);
    call = o.call;
    ctx = o.ctx;
    return () => call('set_device', { name: 'restore' });
  });

  it('sets each, reads it back, and puts it back, three times over', async () => {
    const asked: [string, string, RegExp][] = [
      [
        'compat',
        'UNIVERSAL_RESIZABLE_BY_DEFAULT off',
        /packageOverrides=\{dev\.appdyno\.fixture=false\}/,
      ],
      ['display', 'tablet', /Override density: \d+/],
      ['status_bar', 'on', /isInDemoMode=true 1$/],
    ];
    const counts: Record<string, number> = {};
    for (let i = 0; i < TIMES; i++)
      for (const [name, value, reads] of asked) {
        front();
        const pid = adb(`pidof ${APP} || true`);
        const was = READS[name]?.() ?? '';
        const r = await call('set_device', { name, value });
        expect(r.error ? r.text : '', name).toBe('');
        expect(r.data.changed, name).toEqual({ [name]: value });
        expect(READS[name]?.(), name).toMatch(reads);
        // a compat change ends the app's process, as the answer says: the system may start it again, in front
        if (name === 'compat') {
          expect(r.text).toMatch(/ends the app's process/);
          await until('the process ended', () => adb(`pidof ${APP} || true`) !== pid);
        }
        const back = await call('set_device', { name: 'restore' });
        expect(back.data.notRestored, name).toBeUndefined();
        expect(READS[name]?.(), name).toBe(was);
        counts[name] = (counts[name] ?? 0) + 1;
      }
    console.log(`compat, display and status bar set, read and put back: ${JSON.stringify(counts)}`);
    expect(Object.values(counts)).toEqual([TIMES, TIMES, TIMES]);
  });

  // a density alone and a size of its own, where every coordinate moves
  it.each(['tablet', '1600x2560, 320 dpi'])(
    'types and taps where it means to on a display of %s, the status bar still',
    async (display) => {
      // each set as asked: a refused one would leave the taps on the display the device had
      for (const [name, value] of [
        ['display', display],
        ['status_bar', 'on'],
      ]) {
        const r = await call('set_device', { name, value });
        expect(r.error ? r.text : '', name).toBe('');
      }
      front();
      await call('type_text', { selector: { id: 'name_input' }, text: 'resized' });
      await call('tap_screen', { selector: { id: 'submit' }, read: 'none' });
      const sent = await call('check_element', {
        selector: { id: 'result', text: 'Sent: resized' },
        timeoutMs: 8_000,
      });
      expect(sent.data.met).toBe(true);
      await call('set_device', { name: 'restore' });
    },
  );

  it('refuses a toggle that needs a reboot, and one outside the set, and changes nothing', async () => {
    const was = adb('dumpsys platform_compat | grep -c packageOverrides || true');
    const reboot = await call('set_device', { name: 'compat', value: 'RESTRICT_LOCAL_NETWORK on' });
    expect([reboot.error, reboot.text]).toEqual([
      true,
      expect.stringContaining('only after the device restarts'),
    ]);
    const other = await call('set_device', {
      name: 'compat',
      value: 'OVERRIDE_ENABLE_COMPAT_FAKE_FOCUS on',
    });
    expect(other.error).toBe(true);
    expect(adb('dumpsys platform_compat | grep -c packageOverrides || true')).toBe(was);
  });

  it('puts them all back at the session end', async () => {
    const was = Object.values(READS).map((read) => read());
    await call('set_device', { name: 'compat', value: 'UNIVERSAL_RESIZABLE_BY_DEFAULT off' });
    await call('set_device', { name: 'display', value: '1600x2560, 320 dpi' });
    await call('set_device', { name: 'status_bar', value: '12:00' });
    expect(await ctx.end()).toEqual([]);
    expect(Object.values(READS).map((read) => read())).toEqual(was);
  });
});
