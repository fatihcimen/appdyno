import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, assert, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { Adb, androidProvider, imageSize, simulatorProvider, Simctl } from './workspace.js';
import { ok, type Call, IPHONE, onIphone, opsOn, SIM_FIXTURE } from './helpers.js';

/**
 * The small arguments, each against what the device says, on the devices the variables name. On a phone what was set
 * goes back in a `finally`, an iPhone's accessibility is only read, and the assistant is left to emulators and simulators.
 */
const APP = 'dev.appdyno.fixture';
const ANDROID = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const EMULATOR = ANDROID.startsWith('emulator-');
/** How long an emulator's assistant listens once called, past which a key it was given takes. */
const LISTENS_MS = 12_000;
const SIMULATOR = process.env.APPDYNO_IOS_UDID ?? '';
/** One for the file: a describe in a folder of its own finds no agent there, and the one it starts ends the last. */
const STATE = mkdtempSync(join(tmpdir(), 'appdyno-small-'));

describe.skipIf(!ANDROID)('small tools on Android', () => {
  const shell = (...words: string[]) =>
    execFileSync('adb', ['-s', ANDROID, 'shell', ...words], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    }).trim();
  let o: ReturnType<typeof opsOn>;
  let call: Call;
  beforeAll(async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', STATE);
    o = opsOn(androidProvider(new Adb()), ANDROID, APP);
    call = o.call;
    // Android gives an app that a link started no equal link again, as one an earlier suite left may be
    ok(await call('launch_app', { restart: true }));
  });
  afterAll(async () => {
    await call('set_device', { name: 'orientation', value: 'portrait' });
    await call('set_device', { name: 'restore' });
    await o.ctx.end();
    o.ctx.close();
  });

  it('mutes the media stream and turns it back', async () => {
    const muted = () => /- STREAM_MUSIC:\s+Muted: (\w+)/.exec(shell('dumpsys', 'audio'))?.[1];
    expect(muted()).toBe('false');
    try {
      ok(await call('press_key', { key: 'mute' }));
      expect(muted()).toBe('true');
    } finally {
      await call('press_key', { key: 'mute' });
    }
    expect(muted()).toBe('false');
  });

  it.skipIf(!EMULATOR)('calls the assistant', async () => {
    expect(ok(await call('press_key', { key: 'siri' })).text).toContain('not read');
    const pressed = Date.now();
    // while the assistant listens, some 10 s, it may take no key, and then opens a screen of its own: an app that read
    // at 3 s was under the sheet again by the next case. Home and the app again until it is past and no sheet is in front
    await vi.waitFor(
      async () => {
        ok(await call('press_key', { key: 'home', read: 'none' }));
        ok(await call('launch_app'));
        expect(Date.now() - pressed).toBeGreaterThan(LISTENS_MS);
        // the sheet's window stays listed, hidden, once it is closed: what counts is whether it has the focus
        expect(shell('dumpsys', 'window')).not.toMatch(/mCurrentFocus=.*VoiceInteractionSession/);
      },
      { timeout: 40_000, interval: 1_000 },
    );
  });

  it('types into a search field that says it has no focus, as one with a tap of its own does', async () => {
    ok(await call('open_link', { url: 'appdyno-fixture://open/tap_field', read: 'none' }));
    const field = { selector: { role: 'textField' } };
    ok(await call('tap_screen', { ...field, read: 'none' }));
    // with no field named it may be an editor the app draws: refused at once, saying what to name
    const refused = await call('type_text', { text: 'İzmir', replace: true, read: 'none' });
    expect(refused.text).toMatch(/^UNSUPPORTED: .*\nhint: give type_text the field's ref, or /);
    // one after the other, as a run before may have left either there
    for (const text of ['Iğdır', 'İzmir']) {
      const typed = ok(await call('type_text', { ...field, text, replace: true, read: 'none' }));
      expect(typed.text).toBe('typed (5 characters)');
      expect((await call('read_screen')).text).toContain(`"Typed: ${text}"`);
    }
  });

  it('types into that field again after Enter, which leaves the focus with a button of the keyboard', async () => {
    const field = { selector: { role: 'textField' }, replace: true, read: 'none' };
    // an app stopped has a keyboard with no focus of its own again
    ok(await call('launch_app', { restart: true, read: 'none' }));
    ok(await call('open_link', { url: 'appdyno-fixture://open/tap_field', read: 'none' }));
    ok(await call('type_text', { ...field, text: 'Bolu', submit: true }));
    ok(await call('type_text', { ...field, text: 'Muğla' }));
    expect((await call('read_screen')).text).toContain('"Typed: Muğla"');
  });

  it('fixes a position and ends it, with no test provider left', async () => {
    try {
      ok(await call('set_device', { name: 'location', value: '41.01,28.97' }));
      expect(shell('dumpsys', 'location')).toContain('[mock]');
    } finally {
      ok(await call('set_device', { name: 'location', value: 'none' }));
    }
    expect(shell('dumpsys', 'location')).not.toContain('[mock]');
  });

  it('takes a picture of a width, and no wider than the screen', () => atWidth(call));

  it('launches an app by its name', () => byName(call));

  it('reads the home screen just after home, and touches it', () => readsHome(call));

  it('saves a picture at the size of the screen', async () => {
    // a phone's screen is a person's: no picture of it stays
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-shot-'));
    const saved = await savedWidth(call, dir);
    rmSync(dir, { recursive: true });
    expect(saved).toBe(ok(await call('list_devices', { selected: true })).data.screen.w);
  });

  it('turns to each of the four rotations, as the device says', async () => {
    for (const [i, orientation] of ['landscape_left', 'upside_down', 'landscape_right'].entries()) {
      ok(await call('set_device', { name: 'orientation', value: orientation, read: 'none' }));
      expect(shell('settings', 'get', 'system', 'user_rotation')).toBe(String(i + 1));
    }
    ok(await call('set_device', { name: 'orientation', value: 'portrait', read: 'none' }));
    expect(shell('settings', 'get', 'system', 'user_rotation')).toBe('0');
  });
});

/** The width of the picture saved in `dir`: the answer's own image is the one shown, at most 800 px. */
const savedWidth = async (call: Call, dir: string) => {
  const file = join(dir, 'screen.png');
  ok(await call('take_screenshot', { file }));
  return imageSize(readFileSync(file))?.w;
};

/** The language the fixture says it was launched in. */
const language = async (call: Call) => {
  ok(await call('open_link', { url: 'appdyno-fixture://open/locale' }));
  const [seen] = ok(await call('read_screen', { selector: { id: 'result' } })).data.matches;
  assert(seen);
  return seen.label;
};

const inPoints = async (call: Call) => {
  const r = ok(await call('take_screenshot', { points: true }));
  const { w, h } = ok(await call('list_devices', { selected: true })).data.screen;
  expect([r.data.width, r.data.height]).toEqual([w, h]);
  expect(r.data.scale).toBe(1);
};

const atWidth = async (call: Call) => {
  expect(Math.abs(ok(await call('take_screenshot', { width: 200 })).data.width - 200)).toBeLessThan(
    2,
  );
  const { w, density } = ok(await call('list_devices', { selected: true })).data.screen;
  // Android's units are pixels already, and its density is in dpi
  const full = density < 10 ? Math.round(w * density) : w;
  expect(ok(await call('take_screenshot', { width: 8_000 })).data.width).toBe(full);
};

/** A landscape and back, seen in where the app puts a row. */
const turns = async (call: Call) => {
  await call('manage_app', { action: 'stop' });
  ok(await call('launch_app'));
  const y = async () => {
    const [row] = ok(await call('read_screen', { selector: { text: 'Permission' } })).data.matches;
    assert(row);
    return row.y;
  };
  const upright = await y();
  try {
    ok(await call('set_device', { name: 'orientation', value: 'landscape_right', read: 'none' }));
    await vi.waitFor(async () => expect(await y()).not.toBe(upright), { timeout: 8_000 });
  } finally {
    ok(await call('set_device', { name: 'orientation', value: 'portrait', read: 'none' }));
  }
  await vi.waitFor(async () => expect(await y()).toBe(upright), { timeout: 8_000 });
};

/** By what a launcher shows: the fixture's name is the same on every device. */
/** Home that read nothing answered before the app had left: the read after it was still the app's, for up to 1.5 s. */
async function readsHome(call: Call) {
  for (let i = 0; i < 3; i++) {
    ok(await call('launch_app', { read: 'none' }));
    expect(ok(await call('read_screen')).data.foreground).toBe(APP);
    ok(await call('press_key', { key: 'home', read: 'none' }));
    const home = ok(await call('read_screen'));
    expect(home.data.foreground).toMatch(/launcher|home|springboard/i);
    expect(home.data.elements).toBeGreaterThan(3);
  }
  // a touch between two pages of icons: it lands on the home screen, and nothing there stops it
  ok(await call('swipe_screen', { direction: 'left', read: 'none' }));
  ok(await call('press_key', { key: 'home', read: 'none' }));
  ok(await call('launch_app', { read: 'none' }));
}

const byName = async (call: Call) => {
  await call('manage_app', { action: 'stop' });
  expect(ok(await call('launch_app', { app: 'appdyno fixture' })).text).toContain(`started ${APP}`);
  expect(ok(await call('list_devices', { selected: true })).data.foreground).toBe(APP);
  expect((await call('launch_app', { app: 'no such app' })).data.code).toBe('NOT_FOUND');
};

describe.skipIf(!ANDROID)('a language on Android', () => {
  let call: Call;
  beforeAll(() => {
    const o = opsOn(androidProvider(new Adb()), ANDROID, APP);
    call = o.call;
    return async () => {
      await o.ctx.end();
      o.ctx.close();
    };
  });

  it('stays with the app until it is put back', async () => {
    ok(await call('launch_app', { language: 'de-DE' }));
    expect(await language(call)).toContain('de-DE');
    ok(await call('set_device', { name: 'restore' }));
    await call('manage_app', { action: 'stop' });
    ok(await call('launch_app'));
    expect(await language(call)).not.toContain('de-DE');
  });
});

describe.skipIf(!ANDROID)('accessibility on Android', () => {
  let call: Call;
  const shell = (...words: string[]) =>
    execFileSync('adb', ['-s', ANDROID, 'shell', ...words], { encoding: 'utf8' }).trim();
  beforeAll(() => {
    vi.stubEnv('APPDYNO_STATE_DIR', STATE);
    const o = opsOn(androidProvider(new Adb()), ANDROID, APP);
    call = o.call;
    return async () => {
      await o.ctx.end();
      o.ctx.close();
    };
  });

  it('turns on high contrast text, and it goes back', async () => {
    const contrast = () => shell('settings', 'get', 'secure', 'high_text_contrast_enabled');
    const was = contrast();
    expect(was).not.toBe('1');
    try {
      ok(await call('set_device', { name: 'increase_contrast', value: 'on' }));
      expect(contrast()).toBe('1');
      expect((await call('set_device', { name: 'increase_contrast' })).data.value).toBe('on');
    } finally {
      await call('set_device', { name: 'restore' });
    }
    expect(contrast()).not.toBe('1');
  });

  it('says Android has no reduce_transparency', async () => {
    const r = await call('set_device', { name: 'reduce_transparency', value: 'on' });
    expect(r.data.code).toBe('UNSUPPORTED');
    expect(r.text).toContain('no reduce_transparency switch');
  });
});

describe.skipIf(!SIMULATOR)('small tools on a simulator', () => {
  let o: ReturnType<typeof opsOn>;
  let call: Call;
  beforeAll(async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', STATE);
    await new Simctl().install(SIMULATOR, SIM_FIXTURE);
    o = opsOn(simulatorProvider(), SIMULATOR, APP);
    call = o.call;
    ok(await call('launch_app'));
  }, 300_000);
  afterAll(async () => {
    await call('set_device', { name: 'orientation', value: 'portrait' });
    await call('set_device', { name: 'restore' });
    await o.ctx.end();
    o.ctx.close();
  });

  it('turns on contrast and transparency, reads them back, and they go back', async () => {
    for (const name of ['increase_contrast', 'reduce_transparency']) {
      expect((await call('set_device', { name })).data.value).toBe('off');
      ok(await call('set_device', { name, value: 'on' }));
      expect((await call('set_device', { name })).data.value).toBe('on');
    }
    ok(await call('set_device', { name: 'restore' }));
    for (const name of ['increase_contrast', 'reduce_transparency'])
      expect((await call('set_device', { name })).data.value).toBe('off');
  });

  // a simulator's position has no reading back, so what stands here is that it is taken
  it('takes a position and its end with no refusal', async () => {
    ok(await call('set_device', { name: 'location', value: '41.01,28.97' }));
    ok(await call('set_device', { name: 'location', value: 'none' }));
  });

  it('mutes by the Action button, where the simulated phone has one', async () => {
    const ring = () =>
      execFileSync(
        'xcrun',
        ['simctl', 'spawn', SIMULATOR, 'notifyutil', '-g', 'com.apple.springboard.ringerstate'],
        {
          encoding: 'utf8',
        },
      ).trim();
    const was = ring();
    ok(await call('press_key', { key: 'mute' }));
    await vi.waitFor(() => expect(ring()).not.toBe(was), { timeout: 5_000 });
    ok(await call('press_key', { key: 'mute' }));
    await vi.waitFor(() => expect(ring()).toBe(was), { timeout: 5_000 });
  });

  it('holds the side button for Siri, as a window does', async () => {
    ok(await call('press_key', { key: 'siri', read: 'none' }));
    ok(await call('press_key', { key: 'home', read: 'none' }));
    ok(await call('launch_app'));
  });

  it('launches in a language for that launch alone', async () => {
    ok(await call('launch_app', { language: 'tr' }));
    expect(await language(call)).toContain('tr');
    await call('manage_app', { action: 'stop' });
    ok(await call('launch_app'));
    expect(await language(call)).not.toContain('tr');
    ok(await call('launch_app'));
  });

  it("saves a picture at the screen's own size, and refuses to replace one", async () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-shot-'));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    const saved = await savedWidth(call, dir);
    const { w, density } = ok(await call('list_devices', { selected: true })).data.screen;
    expect(saved).toBe(Math.round(w * density));
    const again = await call('take_screenshot', { file: join(dir, 'screen.png') });
    expect(again.text).toContain('is there already');
  });

  it('takes a picture whose pixels are points', () => inPoints(call));

  it('takes a picture of a width, and no wider than the screen', () => atWidth(call));

  it('launches an app by its name', () => byName(call));

  it('reads the home screen just after home, and touches it', () => readsHome(call));

  it('holds a drag before it moves: the pad sees the same travel, later', async () => {
    ok(await call('open_link', { url: 'appdyno-fixture://open/gestures' }));
    const at = Date.now();
    ok(
      await call('swipe_screen', {
        selector: { text: 'Gesture pad' },
        to: { x: 200, y: 700 },
        holdMs: 1_500,
      }),
    );
    expect(Date.now() - at).toBeGreaterThan(1_500);
    const [travel] = ok(await call('read_screen', { selector: { id: 'travel' } })).data.matches;
    assert(travel);
    expect(travel.label).not.toBe('travel: 0');
    ok(await call('launch_app'));
  });

  it('turns to a landscape and back, and the app lays out for it', () => turns(call));
});

describe.skipIf(!IPHONE)('small tools on an iPhone', () => {
  let o: Awaited<ReturnType<typeof onIphone>>;
  let call: Call;
  beforeAll(async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', STATE);
    o = await onIphone(APP);
    call = o.call;
    ok(await call('launch_app'));
  }, 300_000);
  afterAll(async () => {
    await call('set_device', { name: 'orientation', value: 'portrait' });
    await call('manage_app', { action: 'stop' });
    await o.ctx.end();
    o.ctx.close();
  }, 60_000);

  it('reads contrast and transparency', async () => {
    for (const name of ['increase_contrast', 'reduce_transparency'])
      expect(ok(await call('set_device', { name })).data.value).toMatch(/^(on|off)$/);
  });

  // an iPhone's position has no reading back that needs no app of its own: what stands here is that it is taken
  it('takes a position and its end with no refusal', async () => {
    try {
      ok(await call('set_device', { name: 'location', value: '41.01,28.97' }));
    } finally {
      ok(await call('set_device', { name: 'location', value: 'none' }));
    }
  });

  it('says what mute needs, and that siri is for a window', async () => {
    const mute = await call('press_key', { key: 'mute' });
    if (!mute.error) await call('press_key', { key: 'mute' });
    else expect(mute.text).toContain('Action button');
    const siri = await call('press_key', { key: 'siri' });
    expect(siri.data.code).toBe('UNSUPPORTED');
    expect(siri.text).toContain('appdyno mirror');
  });

  it('launches in a language for that launch alone', async () => {
    ok(await call('launch_app', { language: 'de' }));
    expect(await language(call)).toContain(': de');
    await call('manage_app', { action: 'stop' });
    ok(await call('launch_app'));
    expect(await language(call)).not.toContain(': de');
    ok(await call('launch_app'));
  });

  it("saves a picture at the screen's own size", async () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-shot-'));
    const saved = await savedWidth(call, dir);
    rmSync(dir, { recursive: true });
    const { w, density } = ok(await call('list_devices', { selected: true })).data.screen;
    expect(saved).toBe(Math.round(w * density));
  });

  it('takes a picture whose pixels are points', () => inPoints(call));

  it('takes a picture of a width, and no wider than the screen', () => atWidth(call));

  it('launches an app by its name', () => byName(call));

  it('reads the home screen just after home, and touches it', () => readsHome(call));

  it('holds a drag before it moves: the pad sees the same travel, later', async () => {
    ok(await call('open_link', { url: 'appdyno-fixture://open/gestures' }));
    const at = Date.now();
    ok(
      await call('swipe_screen', {
        selector: { text: 'Gesture pad' },
        to: { x: 200, y: 700 },
        holdMs: 1_500,
      }),
    );
    expect(Date.now() - at).toBeGreaterThan(1_500);
    const [travel] = ok(await call('read_screen', { selector: { id: 'travel' } })).data.matches;
    assert(travel);
    expect(travel.label).not.toBe('travel: 0');
    ok(await call('launch_app'));
  });

  it('turns to a landscape and back, and the app lays out for it', () => turns(call));
});
