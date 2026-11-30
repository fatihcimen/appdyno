import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOCK_OPENED } from '../packages/driver-apple/src/phone-lock.js';
import { OPENED } from '../packages/ops/src/passcode.js';
import { Devicectl, sleep } from './workspace.js';
import { IPHONE_FIXTURE, opsOn, runnerPhones, type Call } from './helpers.js';

/**
 * An iPhone that wants no passcode, locked by its side button as the runner presses it, or by its own Auto-Lock where
 * that press locks nothing, as on iPhone Duo, and opened again: by `set_device unlock`, and by the next read itself, each
 * answer saying so, with the fixture in front after. Our own test phone, by its own gate (APPDYNO_LOCK_IPHONE), its
 * Auto-Lock a few minutes at most, with the fixture as the iPhone suites take it; a phone with a passcode is refused
 * before anything is pressed. No sweep runs it.
 */
const PHONE = process.env.APPDYNO_LOCK_IPHONE ?? '';
const APP = 'dev.appdyno.fixture';
const LOCKED = 'lock: on its lock screen, which no passcode guards';
/** How long the phone is looked at until it locks: Auto-Lock's longest time short of Never, and its dimming. */
const LOCKS_MS = 330_000;
const LOOK_MS = 10_000;

describe.runIf(PHONE && IPHONE_FIXTURE)('an iPhone with no passcode, locked', () => {
  let call: Call;
  let ops: ReturnType<typeof opsOn>;
  const front = async () => (await ops.ctx.session()).device.foreground();
  const lock = async () => {
    // read: none, as a read would open it again at once; list_devices reads the lock screen without opening it
    const r = await call('press_key', { key: 'lock', read: 'none' });
    expect(r.error, r.text).toBe(false);
    for (let waited = 0; waited < LOCKS_MS; waited += LOOK_MS) {
      if ((await call('list_devices', { selected: true })).text.includes(LOCKED)) return;
      await sleep(LOOK_MS);
    }
    throw new Error(`${PHONE} did not lock within ${LOCKS_MS / 1000} s`);
  };

  beforeAll(async () => {
    expect(await new Devicectl(PHONE).passcodeWanted(), 'a phone with no passcode').toBe(false);
    await new Devicectl(PHONE).install(IPHONE_FIXTURE);
    ops = opsOn(runnerPhones(), PHONE, APP);
    call = ops.call;
    await call('launch_app', { app: APP });
  }, 300_000);

  afterAll(async () => {
    await call('manage_app', { action: 'uninstall', app: APP }).catch(() => undefined);
    ops.ctx.close();
  }, 120_000);

  it('is seen on its lock screen by list_devices, and opened by set_device unlock', async () => {
    await lock();
    const r = await call('set_device', { name: 'unlock' });
    expect(r.error, r.text).toBe(false);
    expect(r.text).toBe(OPENED);
    expect(await front()).toBe(APP);
    expect((await call('list_devices', { selected: true })).text).toContain('lock: unlocked');
    expect((await call('set_device', { name: 'unlock' })).text).toBe('not locked');
  }, 420_000);

  it('is opened by the next read by itself, whose answer says so', async () => {
    await lock();
    const r = await call('read_screen');
    expect(r.error, r.text).toBe(false);
    expect(r.text).toContain(LOCK_OPENED);
    expect(await front()).toBe(APP);
  }, 420_000);
});
