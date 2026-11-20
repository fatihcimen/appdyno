import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { simulatorProvider, Simctl } from './workspace.js';
import { type Answer, type Call, opsOn } from './helpers.js';
import { WatchSimulatorDevice, xcodeEnv } from '../packages/driver-apple/src/index.js';

/**
 * The watch contract on the Apple Watch simulator APPDYNO_WATCH_UDID names (never a default): a read, a tap, a scroll by
 * the crown, typing, the app's alert and the system's, a screenshot and a video, and what a watch refuses by name. The
 * fixture's watch app is built here, from `ios/FixtureWatch`.
 */
const WATCH = process.env.APPDYNO_WATCH_UDID ?? '';
const APP = 'dev.appdyno.fixture.watch';
const SOURCES = join(import.meta.dirname, '../ios/FixtureWatch');

const ok = <A extends Answer>(r: A) => {
  expect(r.error ? r.text : '').toBe('');
  return r;
};

/** The fixture's watch app, compiled for the watch simulator and signed to run there. */
function watchFixture() {
  const app = join(mkdtempSync(join(tmpdir(), 'appdyno-watch-fixture-')), 'WatchFixture.app');
  mkdirSync(app);
  const env = xcodeEnv();
  const swift = join(SOURCES, 'WatchFixtureApp.swift');
  const target = ['-target', 'arm64-apple-watchos10.0-simulator', '-parse-as-library'];
  const binary = join(app, 'WatchFixture');
  execFileSync('xcrun', ['--sdk', 'watchsimulator', 'swiftc', ...target, swift, '-o', binary], {
    env,
  });
  copyFileSync(join(SOURCES, 'Info.plist'), join(app, 'Info.plist'));
  execFileSync('codesign', ['-s', '-', '--force', app], { env });
  return app;
}

describe.skipIf(!WATCH)('an Apple Watch simulator', () => {
  let o: ReturnType<typeof opsOn>;
  let fixture: string;
  const call: Call = (n, a) => o.call(n, a);
  const fresh = async () => {
    await call('manage_app', { action: 'stop' });
    ok(await call('launch_app'));
  };
  const shows = async (id: string, equals: string) =>
    ok(await call('check_element', { selector: { id }, check: 'text', equals, timeoutMs: 5_000 }));

  beforeAll(async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-watch-')));
    fixture = watchFixture();
    await new Simctl().install(WATCH, fixture);
    o = opsOn(simulatorProvider(), WATCH, APP);
    // a system alert a run before left up would stand over every case of this one
    const left = await call('answer_alert', { answer: 'deny' });
    if (left.error) expect(left.text).toMatch(/^NOT_FOUND: no system alert is open/);
  }, 300_000);
  afterAll(() => o.ctx.close());

  it('lists itself as a watch, with its crown in the window', async () => {
    const r = ok(await call('list_devices'));
    expect(r.text).toContain('watchOS simulator');
  });

  it('reads the app with frames, and taps it', async () => {
    await fresh();
    const r = ok(await call('read_screen'));
    expect(r.text).toMatch(/"Tap"/);
    expect(r.text).toMatch(/"Taps: 0"/);
    ok(await call('tap_screen', { selector: { id: 'tap' } }));
    await shows('taps', 'Taps: 1');
  });

  it('scrolls by the crown and back', async () => {
    await fresh();
    const down = ok(await call('press_key', { key: 'crown_down', count: 2, read: 'full' }));
    expect(down.text).toMatch(/^turned the crown down 2 times/);
    expect(down.text).toMatch(/"Row \d+"/);
    expect(down.text).not.toMatch(/"Taps: 0"/);
    const up = ok(await call('press_key', { key: 'crown_up', count: 3, read: 'full' }));
    expect(up.text).toMatch(/"Taps: 0"/);
  });

  it('goes to the watch face by the crown, and back to the app', async () => {
    await fresh();
    for (const key of ['crown', 'home']) {
      expect(ok(await call('press_key', { key })).text).toMatch(
        /foreground: com\.apple\.clockface/,
      );
      expect(ok(await call('launch_app')).text).toMatch(/foreground: dev\.appdyno\.fixture\.watch/);
    }
  });

  it("turns the crown by the live window's buttons", async () => {
    await fresh();
    const mirror = new WatchSimulatorDevice(WATCH).mirror;
    try {
      await mirror.input({ kind: 'button', name: 'crownDown' });
      await mirror.input({ kind: 'button', name: 'crownDown' });
      await expect
        .poll(async () => (await call('read_screen')).text, { timeout: 5_000 })
        .not.toMatch(/"Taps: 0"/);
    } finally {
      await mirror.close();
    }
  });

  it('types into a field on the watch keyboard, read back', async () => {
    await fresh();
    const r = ok(await call('type_text', { selector: { id: 'name' }, text: 'Ada 7' }));
    expect(r.text).not.toMatch(/holds other text/);
    await shows('name', 'Ada 7');
    // what it held taken away first, and a letter after a digit, from the digits' own keys
    ok(await call('type_text', { selector: { id: 'name' }, text: 'a7b', replace: true }));
    await shows('name', 'a7b');
  });

  it("answers the app's own alert by its button", async () => {
    await fresh();
    ok(await call('swipe_screen', { until: { id: 'ask' } }));
    ok(await call('tap_screen', { selector: { id: 'ask' } }));
    ok(await call('tap_screen', { selector: { text: 'Delete' } }));
    await shows('answer', 'Answer: Delete');
  });

  it("reads and answers the system's alert", async () => {
    // asked once per install: the app comes again
    await new Simctl().exec(['uninstall', WATCH, APP]);
    await new Simctl().install(WATCH, fixture);
    await fresh();
    ok(await call('swipe_screen', { until: { id: 'notify' } }));
    ok(await call('tap_screen', { selector: { id: 'notify' } }));
    const alert = ok(await call('answer_alert'));
    expect(alert.text).toMatch(/Would Like to Send You Notifications/);
    ok(await call('answer_alert', { answer: 'deny' }));
    await shows('notifications', 'Notifications: off');
  });

  it('takes a screenshot and records a video', async () => {
    await fresh();
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-watch-evidence-'));
    const shot = join(dir, 'watch.png');
    expect(ok(await call('take_screenshot', { file: shot, inline: false })).text).toMatch(
      /^saved .* \(416x496 px/,
    );
    expect(statSync(shot).size).toBeGreaterThan(1_000);
    const video = join(dir, 'watch.mov');
    ok(await call('record_session', { kind: 'video', action: 'start', file: video }));
    ok(await call('press_key', { key: 'crown_down' }));
    const stopped = ok(await call('record_session', { kind: 'video', action: 'stop' }));
    expect(stopped.data.files).toEqual([video]);
    expect(statSync(video).size).toBeGreaterThan(1_000);
  });

  it('refuses by name what a watch has no meaning for', async () => {
    await fresh();
    const refused = async (n: Parameters<Call>[0], a: Record<string, unknown>, said: RegExp) => {
      const r = await call(n, a);
      expect(r.error).toBe(true);
      expect(r.text).toMatch(said);
    };
    await refused('open_link', { url: 'https://example.com' }, /^UNSUPPORTED: .*no link/);
    await refused('press_key', { key: 'volume_up' }, /^UNSUPPORTED: .*no volumeUp key/);
    await refused('set_device', { name: 'orientation', value: 'landscape_left' }, /not turn/);
    await refused('capture_network', { action: 'start', via: 'probe' }, /takes no probe/);
    await refused('launch_app', { probe: true }, /^UNSUPPORTED: .*takes no probe/);
    await refused('read_screen', { views: true }, /^UNSUPPORTED: .*view probe is built for iOS/);
    await refused('inspect_app', { action: 'web_pages' }, /^UNSUPPORTED: .*web views/);
    await refused('set_device', { name: 'fold', value: 'closed' }, /^UNSUPPORTED/);
    await refused('type_text', { selector: { id: 'name' }, text: 'a!' }, /no key for "!"/);
    // the app no probe went into starts afresh as it did
    expect(ok(await call('launch_app', { restart: true })).text).toMatch(/^restarted dev\.appdyno/);
  });
});
