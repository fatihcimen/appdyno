import { execFileSync } from 'node:child_process';
import { assert, describe, expect, it } from 'vitest';
import { decodePng, diffImages } from '../packages/core/src/index.js';
import { Devicectl } from '../packages/driver-apple/src/devicectl.js';
import { PhoneInspector } from '../packages/driver-apple/src/phone-inspector.js';
import { PhoneMirror } from '../packages/driver-apple/src/mirror-phone.js';

/**
 * Our own iPhone (APPDYNO_IPHONE_UDID) with no runner, from what is built. The phone must be awake and open: each press
 * here reads its screen first, and a phone found on its lock screen fails the first check, with nothing pressed.
 */
const udid = process.env.APPDYNO_IPHONE_UDID ?? '';
const FIXTURE = 'dev.appdyno.fixture';
/** The status bar at its tallest, 64 pt, at 3x: its clock moves, so a visual check leaves it out, as this does. */
const STATUS_BAND_PX = 64 * 3;

const launch = (more: string[] = []) =>
  execFileSync('xcrun', [
    'devicectl',
    'device',
    'process',
    'launch',
    '--device',
    udid,
    '--terminate-existing',
    ...more,
    FIXTURE,
  ]);

describe.runIf(udid)('an iPhone with no runner', () => {
  const inspector = () => new PhoneInspector(new Devicectl(udid));

  it('reads a screen, presses by id, and reads the next', async () => {
    launch();
    await new Promise((r) => setTimeout(r, 1_500));
    const first = await inspector().elements();
    expect(first.map((e) => e.identifier)).toContain('open_form');
    expect(new Set(first.map((e) => e.caption)).size).toBe(first.length);

    expect((await inspector().press('open_form')).identifier).toBe('open_form');
    await new Promise((r) => setTimeout(r, 1_000));
    const next = await inspector().elements();
    expect(next.map((e) => e.caption)).toContain('Enter your details');
    expect(next.map((e) => e.identifier)).not.toContain('open_form');
    launch();
  }, 60_000);

  it('leaves the screen as it found it', async () => {
    const shot = async () => (await new PhoneMirror(udid).screenshot('png'))?.data;
    launch(['--payload-url', 'appdyno-fixture://open/list']);
    await new Promise((r) => setTimeout(r, 2_500));
    const before = await shot();
    await inspector().elements();
    await new Promise((r) => setTimeout(r, 1_000));
    const after = await shot();
    const [was, now] = [before && decodePng(before), after && decodePng(after)];
    assert(was && now, 'two pictures');
    // the phone's capture service's own size: 3 pixels to a point on a phone 1,000 or more wide
    assert(was.width >= 1_000, `a picture at 3x, not ${was.width} wide`);
    // as check_screen's visual check compares: what a channel's noise moves by is no change
    const band = [{ x: 0, y: 0, w: was.width, h: STATUS_BAND_PX }];
    expect(diffImages(was, now, band).differing).toBe(0);
    launch();
  }, 60_000);

  it('presses nothing for a name the screen does not hold', async () => {
    await expect(inspector().press('no_such_thing')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  }, 30_000);
});
