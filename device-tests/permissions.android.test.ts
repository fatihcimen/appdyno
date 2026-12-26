import { execFileSync } from 'node:child_process';
import { beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import { Adb, androidProvider } from './workspace.js';
import { grantAsInstalled, opsOn, type Call } from './helpers.js';

/**
 * A permission back to never asked, on the fixture: its prompt seen again after a person turned it down for good, and
 * the person's answers back as they were at `restore` and at the session's end, three times over; and the App Link
 * doctor, which asks the verifier again and puts back a state a shell forced. APPDYNO_ANDROID_SERIAL names the device.
 */
const APP = 'dev.appdyno.fixture';
const SERIAL = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const TIMES = 3;
const LOCATION = ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION'].map(
  (p) => `android.permission.${p}`,
);

const adb = (command: string) =>
  execFileSync('adb', ['-s', SERIAL, 'shell', command], { encoding: 'utf8' }).trim();
/** The fixture's location permissions as dumpsys lists them, without the flags the system keeps of its own. */
const location = () =>
  adb(`dumpsys package ${APP} | sed -n '/runtime permissions:/,/^$/p' | grep _LOCATION`)
    .replace(/\|?USER_SENSITIVE_WHEN_(GRANTED|DENIED)/g, '')
    .split('\n')
    .map((l) => l.trim())
    .join('\n');
/** As a person who turned the prompt down twice leaves it: asked no more, for either of its two. */
const turnDown = () => {
  for (const p of LOCATION)
    adb(`pm revoke ${APP} ${p}; pm set-permission-flags ${APP} ${p} user-set user-fixed`);
};

describe.skipIf(!SERIAL)('permissions and App Links on Android', () => {
  let call: Call;
  let ctx: ReturnType<typeof opsOn>['ctx'];
  beforeAll(() => {
    // a page of Settings on the app comes in front as a revoke ends it, and has the system read its permissions between
    // the revokes of its two locations: once, the prompt after showed that state, with only the precise one taken back
    adb('am force-stop com.android.settings');
    const o = opsOn(androidProvider(new Adb()), SERIAL, APP);
    call = o.call;
    ctx = o.ctx;
    return async () => {
      await call('set_device', { name: 'restore' });
      // the cases leave location as never asked: granted again, as the sweep's install left it for the suites after
      grantAsInstalled(SERIAL);
    };
  });

  /** The fixture asks for its location: whether the system's prompt came, turned down here if it did. */
  const asks = async () => {
    adb(
      `am start -S -W -a android.intent.action.VIEW -d 'appdyno-fixture://open/permission' ${APP}`,
    );
    await call('check_element', { selector: { id: 'ask_permission' }, timeoutMs: 8_000 });
    await call('tap_screen', { selector: { id: 'ask_permission' }, read: 'none' });
    await new Promise((r) => setTimeout(r, 1_500));
    return !(await call('answer_alert', { answer: 'deny' })).error;
  };

  it("verifies the App Links again, and puts back a state a shell forced and the person's choice", async () => {
    const read = () =>
      adb(`pm get-app-links --user cur ${APP} | sed -n '/Domain verification state:/,$p'`);
    onTestFinished(() => void adb(`pm set-app-links --package ${APP} 0 all`));
    let times = 0;
    for (let i = 0; i < TIMES; i++) {
      adb(`pm set-app-links --package ${APP} 2 example.com`);
      const was = read();
      expect(was).toContain('example.com: approved');
      const r = await call('open_link', { links: APP, verify: true });
      expect(r.error ? r.text : '').toBe('');
      expect(r.text).toMatch(/^verified again: example\.com: \w+ \(/);
      expect(read()).not.toContain('example.com: approved');
      const back = await call('set_device', { name: 'restore' });
      expect(back.data.notRestored).toBeUndefined();
      expect(read()).toBe(was);
      times++;
    }
    console.log(`App Links verified again and put back: ${String(times)} of ${String(TIMES)}`);
  });

  it('puts back an answer that granted it while the app is in use, and the prompt stays away', async () => {
    onTestFinished(() => {
      for (const p of LOCATION)
        adb(`pm revoke ${APP} ${p}; pm clear-permission-flags ${APP} ${p} user-set user-fixed`);
    });
    for (const p of LOCATION)
      adb(`pm revoke ${APP} ${p}; pm clear-permission-flags ${APP} ${p} user-set user-fixed`);
    expect(location()).not.toContain('granted=true');
    // the person's own answer, by the prompt's button for it
    adb(
      `am start -S -W -a android.intent.action.VIEW -d 'appdyno-fixture://open/permission' ${APP}`,
    );
    await call('check_element', { selector: { id: 'ask_permission' }, timeoutMs: 8_000 });
    await call('tap_screen', { selector: { id: 'ask_permission' }, read: 'none' });
    await new Promise((r) => setTimeout(r, 1_500));
    const answered = await call('tap_screen', {
      selector: { text: 'While using the app' },
      read: 'none',
    });
    expect(answered.error ? answered.text : '').toBe('');
    const granted = location();
    expect(granted).toMatch(/ACCESS_FINE_LOCATION: granted=true/);
    const r = await call('manage_app', { action: 'reset_permission', service: 'location' });
    expect(r.error ? r.text : '').toBe('');
    expect(location()).not.toContain('granted=true');
    await call('set_device', { name: 'restore' });
    expect(location()).toBe(granted);
    expect(await asks()).toBe(false);
  });

  it('shows the prompt again after each reset, and puts the answers given before back, three times over', async () => {
    onTestFinished(() => {
      for (const p of LOCATION) adb(`pm clear-permission-flags ${APP} ${p} user-set user-fixed`);
    });
    let shown = 0;
    for (let i = 0; i < TIMES; i++) {
      turnDown();
      const before = location();
      expect(before).toContain('USER_SET|USER_FIXED');
      expect(await asks()).toBe(false);
      const r = await call('manage_app', { action: 'reset_permission', service: 'location' });
      expect(r.text).toMatch(/^location of dev\.appdyno\.fixture is as never asked: /);
      expect(location()).not.toContain('USER_');
      expect(await asks()).toBe(true);
      shown++;
      const back = await call('set_device', { name: 'restore' });
      expect(back.data.notRestored).toBeUndefined();
      // among the app's others, in the order the system lists them: Android 17 asks for its local network as well
      expect(back.text).toMatch(
        /permissions: .*\bACCESS_FINE_LOCATION: denied user-set user-fixed/,
      );
      expect(location()).toBe(before);
      expect(await asks()).toBe(false);
    }
    console.log(
      `the location prompt shown again after a reset, and the answers put back: ${String(shown)} of ${String(TIMES)}`,
    );
    // and the session's end puts them back too
    await call('manage_app', { action: 'reset_permission', service: 'location' });
    const before = location();
    expect(before).not.toContain('USER_');
    expect(await ctx.end()).toEqual([]);
    expect(location()).toContain('USER_SET|USER_FIXED');
  });
});
