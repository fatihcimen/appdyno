import { execFile } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SimulatorMirror } from '../packages/driver-apple/src/mirror-sim.js';
import { macSyncsPasteboard } from '../packages/driver-apple/src/sim-clipboard.js';
import { KEYBOARD_MS } from '../packages/driver-apple/src/sim-keyboard.js';
import { HID_FIRST_ANSWER_MS, startSimHid } from '../packages/driver-apple/src/simhelper.js';
import { usageOf } from '../packages/driver-apple/src/simtouch.js';
import { clipboardShared } from '../packages/driver-android/src/clipboard.js';
import { Adb, androidProvider, IosDevice, simulatorProvider, Simctl } from './workspace.js';
import {
  endSession,
  ok,
  type Call,
  IPHONE,
  NO_DIRECT,
  onIphone,
  opsOn,
  SIM_FIXTURE,
} from './helpers.js';

/**
 * What a keyboard does in a real field, read back from it, on the emulator APPDYNO_ANDROID_SERIAL names and the
 * simulator APPDYNO_IOS_UDID names; with APPDYNO_SIM_DIRECT=off, by the runner's own keys.
 */
const APP = 'dev.appdyno.fixture';
const ANDROID = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const SIMULATOR = process.env.APPDYNO_IOS_UDID ?? '';
const FIELD = 'name_input';
// a keyboard's left shift, as a person holds it for @
const SHIFT = 0xe1;

/** How long each virtual touch screen XCTest made on a simulator since `from` was there (ms), by the simulator's log. */
async function touchScreens(udid: string, from: number) {
  const start = new Date(from - new Date().getTimezoneOffset() * 60_000).toISOString();
  const { stdout } = await promisify(execFile)(
    'xcrun',
    [
      ...['simctl', 'spawn', udid, 'log', 'show', '--style', 'compact'],
      ...['--start', start.slice(0, 19).replace('T', ' ')],
      ...['--predicate', 'process == "backboardd" AND eventMessage BEGINSWITH "Service "'],
    ],
    { maxBuffer: 1 << 26 },
  );
  const line =
    /^\S+ (\S+) .*Service (added|removed): .* id:(\S+) primaryUsagePage:0xd primaryUsage:0x4 transport:Recap/gm;
  const seen = [...stdout.matchAll(line)].map(([, at = '', what, id]) => ({
    at: Date.parse(`1970-01-01T${at}Z`),
    what,
    id,
  }));
  return seen
    .filter((x) => x.what === 'added')
    .map((x) => (seen.find((y) => y.what === 'removed' && y.id === x.id)?.at ?? NaN) - x.at);
}

/** `synced`: whether a copy there would reach this Mac's clipboard, a person's, as a simulator's or an emulator's may. */
function keysOf(get: () => Call, synced = () => Promise.resolve(false)) {
  const call: Call = (n, a) => get()(n, a);
  const form = async () => {
    await call('manage_app', { action: 'stop' });
    ok(await call('launch_app'));
    ok(await call('open_link', { url: 'appdyno-fixture://open/form' }));
  };
  const reads = (equals: string) =>
    call('check_element', { selector: { id: FIELD }, check: 'text', equals, timeoutMs: 3_000 });

  it('moves the cursor with the arrows', async () => {
    await form();
    ok(await call('type_text', { selector: { id: FIELD }, text: 'ac' }));
    ok(await call('press_key', { key: 'arrow_left' }));
    ok(await call('press_key', { key: 'b' }));
    ok(await reads('abc'));
    ok(await call('press_key', { key: 'arrow_right' }));
    ok(await call('press_key', { key: 'd' }));
    ok(await reads('abcd'));
  });

  it('selects all and deletes by a shortcut, and presses count times', async () => {
    await form();
    ok(await call('type_text', { selector: { id: FIELD }, text: 'hello' }));
    const r = ok(await call('press_key', { key: 'delete', count: 3 }));
    expect(r.text).toMatch(/^pressed delete 3 times/);
    ok(await reads('he'));
    ok(await call('press_key', { key: 'command+a' }));
    ok(await call('press_key', { key: 'delete' }));
    // an empty field reads its placeholder on Android: a key shows it was emptied
    ok(await call('press_key', { key: '5' }));
    ok(await reads('5'));
  });

  it('copies and pastes by shortcuts, and types a letter and a digit as keys', async (ctx) => {
    if (await synced()) return ctx.skip();
    await form();
    ok(await call('type_text', { selector: { id: FIELD }, text: 'ab' }));
    ok(await call('press_key', { key: 'command+a' }));
    ok(await call('press_key', { key: 'command+c' }));
    ok(await call('press_key', { key: 'delete' }));
    ok(await call('press_key', { key: 'command+v' }));
    ok(await reads('ab'));
    ok(await call('press_key', { key: 'z' }));
    ok(await call('press_key', { key: '7' }));
    ok(await reads('abz7'));
  });

  it('takes escape and a held arrow on a field, and leaves the app on the screen', async () => {
    await form();
    ok(await call('type_text', { selector: { id: FIELD }, text: 'xy' }));
    ok(await call('press_key', { key: 'shift+arrow_left' }));
    ok(await call('press_key', { key: 'delete' }));
    ok(await reads('x'));
    ok(await call('press_key', { key: 'escape' }));
    expect(ok(await call('list_devices', { selected: true })).data.foreground).toBe(APP);
  });
}

/** What each view shows, by words a fresh device has, or by the id of a view the read leaves out as it says nothing. */
function viewsOf(
  get: () => Call,
  shows: Record<'control' | 'notifications' | 'search', RegExp | { id: string }>,
) {
  const call: Call = (n, a) => get()(n, a);
  const opens = async (key: string, shown: RegExp | { id: string }) => {
    await call('manage_app', { action: 'stop' });
    ok(await call('launch_app'));
    try {
      const r = ok(await call('press_key', { key, read: 'full' }));
      expect(r.text).toMatch(new RegExp(`^opened ${key}`));
      if (shown instanceof RegExp) expect(r.text).toMatch(shown);
      else ok(await call('check_element', { selector: shown }));
      expect(r.text).not.toContain('no change seen');
    } finally {
      await call('press_key', { key: 'home' });
    }
  };

  it('opens Control Center by name, and reads what it shows', () =>
    opens('control_center', shows.control));

  it('opens Notification Center by name', () => opens('notification_center', shows.notifications));

  it('opens Spotlight by name', () => opens('spotlight', shows.search));

  it('reads the app again once home has closed a view over it', async () => {
    await call('manage_app', { action: 'stop' });
    ok(await call('launch_app'));
    ok(await call('press_key', { key: 'control_center' }));
    await call('press_key', { key: 'home' });
    ok(await call('launch_app'));
    expect(
      ok(await call('check_element', { selector: { text: 'Form' }, timeoutMs: 5_000 })).error,
    ).toBe(false);
  });
}

describe.skipIf(!ANDROID)('keys on Android', () => {
  let o: ReturnType<typeof opsOn>;
  beforeAll(() => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-keys-')));
    o = opsOn(androidProvider(new Adb()), ANDROID, APP);
  });
  afterAll(() => endSession(o.ctx), 60_000);
  keysOf(
    () => o.call,
    () => clipboardShared(ANDROID),
  );
  it('leaves a field by an arrow, and the next key lands in the next field', async () => {
    await o.call('manage_app', { action: 'stop' });
    ok(await o.call('launch_app'));
    ok(await o.call('open_link', { url: 'appdyno-fixture://open/form' }));
    ok(await o.call('type_text', { selector: { id: FIELD }, text: 'a' }));
    ok(await o.call('press_key', { key: 'arrow_down' }));
    ok(await o.call('press_key', { key: '5' }));
    ok(
      await o.call('check_element', {
        selector: { id: 'phone_input' },
        check: 'text',
        equals: '5',
        timeoutMs: 3_000,
      }),
    );
  });
  viewsOf(() => o.call, {
    control: /elements/,
    notifications: /elements/,
    search: /foreground: com\.google\.android\.googlequicksearchbox/,
  });
});

describe.skipIf(!SIMULATOR)('keys on a simulator', () => {
  let o: ReturnType<typeof opsOn>;
  beforeAll(async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-keys-')));
    await new Simctl().install(SIMULATOR, SIM_FIXTURE);
    o = opsOn(simulatorProvider(), SIMULATOR, APP);
    // the runner's start here, in this budget: a hosted Mac took over 100 s for it, which the first case's 120 s ran out under
    ok(await o.call('launch_app'));
  }, 300_000);
  afterAll(() => endSession(o.ctx), 60_000);
  keysOf(() => o.call, macSyncsPasteboard);
  /**
   * The simulator's keyboard given Turkish as a window's helper on a Turkish Mac gives it: a helper of another process
   * than the agent's, whose give an agent's keys come after.
   */
  const leftTurkish = async () => {
    const window = await startSimHid(SIMULATOR);
    try {
      expect((await window.call({ op: 'ping' }, HID_FIRST_ANSWER_MS + 2_000)).ok).toBeTruthy();
      const given = await window.call({ op: 'keyboardLanguage', language: 'tr_TR' }, KEYBOARD_MS);
      expect(given.error).toBeUndefined();
      expect(given.ok).toBeTruthy();
    } finally {
      window.close();
    }
  };
  it("types an agent's text as US keys where a window left the keyboard Turkish, and the runner types none of it again", async (ctx) => {
    if (NO_DIRECT) return ctx.skip(NO_DIRECT);
    // a field that neither capitalizes nor corrects what comes: in the form's, the first letter keys typed into it empty
    // came as a capital, which the runner typed again
    ok(await o.call('open_link', { url: 'appdyno-fixture://open/turkish' }));
    const typed = { id: 'tr_input' };
    await leftTurkish();
    // the runner's own typing, which a simulator calls only for what its helper's keys did not type: Turkish keys type
    // this @ as ', its i as ı and its . as ç, which the field read back shows
    const byRunner = vi.spyOn(IosDevice.prototype, 'typeText');
    try {
      ok(await o.call('type_text', { selector: typed, text: 'a@i.;', replace: true }));
      expect(byRunner).not.toHaveBeenCalled();
    } finally {
      byRunner.mockRestore();
    }
    ok(
      await o.call('check_element', {
        selector: typed,
        check: 'text',
        equals: 'a@i.;',
        timeoutMs: 3_000,
      }),
    );
  });
  it('types again into a field that let go of the focus with its first text, and the runner lives on', async () => {
    await o.call('manage_app', { action: 'stop' });
    ok(await o.call('launch_app'));
    ok(await o.call('open_link', { url: 'appdyno-fixture://open/focus_drop' }));
    // no US keyboard's text, so the runner types it with the helpers or without them; XCUI's delete into the field
    // without the focus ended the runner
    const drop = { id: 'drop_input' };
    const r = ok(await o.call('type_text', { selector: drop, text: 'Ayşe', replace: true }));
    expect(r.text).not.toMatch(/holds other text/);
    ok(
      await o.call('check_element', {
        selector: drop,
        check: 'text',
        equals: 'Ayşe',
        timeoutMs: 3_000,
      }),
    );
  });
  it('taps a field again whose first touch was lost, and a button once', async () => {
    await o.call('manage_app', { action: 'stop' });
    ok(await o.call('launch_app'));
    ok(await o.call('open_link', { url: 'appdyno-fixture://open/touch_lost' }));
    // no US keyboard's text, so the runner types it. What a touch does is done once: only a field is touched again
    await o.call('type_text', { selector: { id: 'press_button' }, text: 'Ayşe' });
    ok(
      await o.call('check_element', {
        selector: { id: 'pressed' },
        check: 'text',
        equals: 'Pressed 1',
      }),
    );
    const field = { id: 'lost_input' };
    ok(await o.call('type_text', { selector: field, text: 'Ayşe' }));
    ok(await o.call('check_element', { selector: field, check: 'text', equals: 'Ayşe' }));
  });
  it("sends a harmless touch before a runner's first, and none before its next", async () => {
    // XCTest makes each touch on a virtual screen of its own: on a hosted Mac a runner's first touch came before the
    // system had taken its screen in, and was cancelled. A touch no window has goes first and takes that on itself
    vi.stubEnv('APPDYNO_SIM_DIRECT', 'off');
    const first = opsOn(simulatorProvider(), SIMULATOR, APP);
    try {
      const d = (await first.ctx.session()).device as IosDevice;
      await d.stopAgent();
      const env = { APPDYNO_FIXTURE_SCREEN: 'touch_lost' };
      ok(await first.call('launch_app', { restart: true, env }));
      const from = Date.now();
      for (let i = 0; i < 2; i++)
        ok(await first.call('tap_screen', { selector: { id: 'press_button' } }));
      const pressed = { selector: { id: 'pressed' }, check: 'text', equals: 'Pressed 2' };
      ok(await first.call('check_element', pressed));
      const screens = await touchScreens(SIMULATOR, from);
      console.log(`the touches' screens: ${screens.join(', ')} ms`);
      // the harmless one's, and those of the two taps, each of which pressed once
      expect(screens).toHaveLength(3);
    } finally {
      vi.stubEnv('APPDYNO_SIM_DIRECT', undefined);
      await endSession(first.ctx);
    }
  });
  it("types a window's keys as the Mac reads them, where the simulator's keyboard was left in Turkish", async () => {
    ok(await o.call('open_link', { url: 'appdyno-fixture://open/form' }));
    const field = { id: FIELD };
    // the field focused, by a tool that reads back what it typed and types it again where it differs
    ok(await o.call('type_text', { selector: field, text: 'x', replace: true }));
    const helper = startSimHid(SIMULATOR);
    const mirror = new SimulatorMirror(SIMULATOR, undefined, () => helper);
    await mirror.open(undefined, undefined, () => undefined);
    // a person's first key comes a while after the window shows: keys at once after it opened went nowhere
    await new Promise((r) => setTimeout(r, 1_500));
    try {
      // as a simulator switched to Turkish and started again has it, or one Simulator.app gave a Mac's Turkish: a
      // window's @ went in as ', its i as ı and its . as ç. Given by the window's own helper: a different language given
      // from another process 1.5 s before the window's was lost in 19 of 42 tries
      const given = await (
        await helper
      ).call({ op: 'keyboardLanguage', language: 'tr_TR' }, KEYBOARD_MS);
      expect(given.error).toBeUndefined();
      // the helper says ok as 1
      expect(given.ok).toBeTruthy();
      // the keys a US keyboard sends, as a person types them: this Mac types English, whose every source names "en",
      // which a simulator reads as US
      const press = (usage: number, state: 1 | 2) =>
        mirror.input({ kind: 'key', page: 7, usage, state });
      for (const c of 'a@i.;') {
        const key = usageOf(c);
        expect(key).toBeDefined();
        if (!key) continue;
        if (key.shift) await press(SHIFT, 1);
        await press(key.usage, 1);
        await press(key.usage, 2);
        if (key.shift) await press(SHIFT, 2);
      }
    } finally {
      await mirror.close();
    }
    ok(
      await o.call('check_element', {
        selector: field,
        check: 'text',
        equals: 'xa@i.;',
        timeoutMs: 3_000,
      }),
    );
  });
  it('types into a search field that has moved away from where the tap found it, as it took the focus', async () => {
    // the bottom bar's field rises with the keyboard, which the focus check before the clear took for a field let go of
    ok(await o.call('open_link', { url: 'appdyno-fixture://open/search' }));
    const search = { text: 'Search rows' };
    ok(await o.call('type_text', { selector: search, text: 'Kapı', replace: true }));
    ok(
      await o.call('check_element', {
        selector: search,
        check: 'text',
        equals: 'Kapı',
        timeoutMs: 3_000,
      }),
    );
  });
  viewsOf(() => o.call, {
    control: /"Add Controls"/,
    // the date view holds only the date and time it lists, so a read leaves it out and a selector reaches it
    notifications: { id: 'lockscreen-date-view' },
    // its own field: inputView is the keyboard's, which the runner's keys bring a second later
    search: /foreground: com\.apple\.Spotlight[\s\S]*textField "Search/,
  });
});

describe.skipIf(!IPHONE)('keys on an iPhone', () => {
  let o: Awaited<ReturnType<typeof onIphone>>;
  beforeAll(async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-keys-')));
    o = await onIphone(APP);
  }, 300_000);
  afterAll(async () => {
    await o.call('manage_app', { action: 'stop' });
    await o.ctx.end();
    o.ctx.close();
  }, 60_000);
  keysOf(() => o.call);
  viewsOf(() => o.call, {
    control: /elements/,
    notifications: /elements/,
    search: /elements/,
  });
});
