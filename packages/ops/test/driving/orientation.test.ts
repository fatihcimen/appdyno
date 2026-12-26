import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ORIENTATIONS, type DeviceSettings } from '@appdyno/core';
import { DeviceError, type Tree } from '@appdyno/protocol';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { SCREENS, tree } from '@appdyno/testing/fake-screens.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { conditions } from '../../src/conditions-kept.js';
import { connect } from './shared.js';

/** What a picture's own header says of its size, and nothing else of it. */
const pngOf = (w: number, h: number) => {
  const png = Buffer.alloc(24);
  png[0] = 0x89;
  png.writeUInt32BE(w, 16);
  png.writeUInt32BE(h, 20);
  return png;
};

/** Each node laid out across a screen turned wide, as a phone's at a quarter turn. */
const wide = (t: Tree) => {
  for (const n of [...t.windows, ...t.nodes])
    n.b = [n.b[0], n.b[1], n.b[2] + 1320, Math.min(n.b[3], 1080)];
  return t;
};

describe('a turn of the screen', () => {
  /** As a phone turns: the call returns at once, the old screen stays a moment, then a window with nothing on it. */
  class Turning extends FakeDevice {
    turnedAt = 0;
    rotation = 0;
    /** How much later than a phone's this one's screen turns, as a loaded tablet emulator's does. */
    lag = 0;
    override setOrientation(r: 0 | 1 | 2 | 3) {
      this.turnedAt = Date.now();
      this.rotation = r;
      return super.setOrientation(r);
    }
    override current(): Tree {
      const t = super.current();
      const since = Date.now() - this.turnedAt - this.lag;
      if (this.rotation === 0 || since < 500) return t;
      if (since < 900) {
        t.nodes = t.nodes.slice(0, 1);
        t.hash = `${t.hash}+turning`;
        return t;
      }
      // wide, and what was on it laid out across it
      wide(t);
      t.hash = `${t.hash}+turned`;
      return t;
    }
  }

  it(
    'answers with the screen turned and settled, as the call returns before the screen turns',
    fakeTimed(async () => {
      const d = new Turning();
      const { call } = await connect(d);
      const r = await call('set_device', {
        name: 'orientation',
        value: 'landscape_left',
        read: 'full',
      });
      expect(r.error).toBe(false);
      expect(r.text).toMatch(/"Ana sayfa" 1200,150/);
      expect(r.text).not.toContain('stayed');
    }),
  );

  it(
    'says so where the window kept its shape, as an app held to portrait does, with a read or none',
    fakeTimed(async () => {
      for (const read of ['full', 'none'] as const) {
        const { call } = await connect(new FakeDevice());
        const r = await call('set_device', { name: 'orientation', value: 'landscape_left', read });
        const kept = 'the window stayed tall: the app may keep to one orientation';
        expect(r.text, read).toContain(kept);
        expect(r.data.warnings, read).toBeUndefined();
      }
    }),
  );

  it(
    'says beside the app that a phone may keep it upright, where the window stayed tall',
    fakeTimed(async () => {
      // an iPhone19,4 on iOS 27.2.1, folded shut, took the turn with its lock off, and kept the fixture upright
      const phone = Object.assign(new FakeDevice(), { platform: 'ios' as const, virtual: false });
      const r = await (
        await connect(phone)
      ).call('set_device', {
        name: 'orientation',
        value: 'landscape_left',
        read: 'none',
      });
      expect(r.text).toContain(
        'the window stayed tall: the app may keep to one orientation, or the phone keeps it upright though it took the turn, as an iPhone folded shut did on its cover screen',
      );
      // a simulator turns what it is told
      const sim = Object.assign(new FakeDevice(), { platform: 'ios' as const });
      const s = await (
        await connect(sim)
      ).call('set_device', {
        name: 'orientation',
        value: 'landscape_left',
        read: 'none',
      });
      expect(s.text).not.toContain('the phone keeps it upright');
    }),
  );

  it('waits for no turn the window already has, and says nothing of one', async () => {
    const { call } = await connect(new FakeDevice());
    await call('read_screen');
    const at = Date.now();
    const r = await call('set_device', { name: 'orientation', value: 'upside_down', read: 'none' });
    expect(Date.now() - at).toBeLessThan(2_000);
    expect(r.text).toBe('orientation: upside_down');
  });

  it(
    'turns a tablet wide as it stands to the shape each name says, its two landscapes a half turn apart',
    fakeTimed(async () => {
      /** A Pixel Tablet: Android counts its rotations from its own wide shape, so a quarter turn stands it up. */
      class Tablet extends FakeDevice {
        turnedAt = 0;
        rotation = 0;
        was = 0;
        constructor() {
          super();
          this.hello = { ...this.hello, screen: { w: 2560, h: 1600, density: 320, rotation: 0 } };
        }
        override setOrientation(r: 0 | 1 | 2 | 3) {
          [this.was, this.rotation, this.turnedAt] = [this.rotation, r, Date.now()];
          return super.setOrientation(r);
        }
        override current(): Tree {
          const t = super.current();
          const across = (Date.now() - this.turnedAt < 500 ? this.was : this.rotation) % 2 === 0;
          if (across) wide(t);
          t.hash = `${t.hash}+${String(across)}`;
          return t;
        }
      }
      const turns = (d: FakeDevice) =>
        d.calls.filter((c) => c.name === 'setOrientation').map((c) => c.args[0]);
      const d = new Tablet();
      const { call } = await connect(d);
      await call('read_screen');
      const across = await call('set_device', {
        name: 'orientation',
        value: 'landscape_left',
        read: 'full',
      });
      expect(across.text).toMatch(/"Ana sayfa" 1200,150/);
      const up = await call('set_device', { name: 'orientation', value: 'portrait', read: 'full' });
      expect(up.text).toMatch(/"Ana sayfa" 540,150/);
      await call('set_device', { name: 'orientation', value: 'upside_down', read: 'none' });
      await call('set_device', { name: 'orientation', value: 'landscape_right', read: 'none' });
      for (const r of [across, up]) expect(r.text).not.toContain('stayed');
      expect(turns(d)).toEqual([0, 3, 1, 2]);
      // a phone, tall as it stands, takes the names in its own order
      const phone = new FakeDevice();
      const { call: onPhone } = await connect(phone);
      for (const orientation of ['portrait', 'landscape_left', 'upside_down', 'landscape_right'])
        await onPhone('set_device', { name: 'orientation', value: orientation, read: 'none' });
      expect(turns(phone)).toEqual([0, 1, 2, 3]);
    }),
  );

  it(
    'says the window kept its shape only where the screen it lists did, as a turn may come after the wait for it',
    fakeTimed(async () => {
      const d = new Turning();
      d.lag = 2_200;
      const { call } = await connect(d);
      const r = await call('set_device', {
        name: 'orientation',
        value: 'landscape_left',
        read: 'full',
      });
      expect(r.text).toMatch(/"Ana sayfa" 1200,150/);
      expect(r.text).not.toContain('stayed');
    }),
  );

  it('says that the turn was made with another app in front, which the app may not keep', async () => {
    const d = new FakeDevice();
    d.fixture = tree(SCREENS.home ?? [], 'com.google.android.apps.nexuslauncher');
    const { call } = await connect(d);
    const r = await call('set_device', { name: 'orientation', value: 'portrait', read: 'none' });
    expect(r.text).toBe(
      'orientation: portrait, while com.google.android.apps.nexuslauncher is in front: dev.app may come back turned its own way',
    );
  });

  it('scales a picture of a turned screen by the tap units it stands in now, as wide as asked', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-shot-'));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    /** A phone turned since its agent's hello, as adb has it after landscape_left: 2400x1080 at rotation 1. */
    class Landscape extends FakeDevice {
      asked: (number | undefined)[] = [];
      screenNow() {
        return Promise.resolve({ w: 2400, h: 1080, density: 420, rotation: 1 });
      }
      override current() {
        return wide(super.current());
      }
      override screenshot(o: { format?: 'png' | 'jpeg'; maxPx?: number } = {}) {
        this.asked.push(o.maxPx);
        const by = Math.min(1, (o.maxPx ?? 2400) / 2400);
        const [w, h] = [Math.round(2400 * by), Math.round(1080 * by)];
        const format = o.format ?? 'jpeg';
        return Promise.resolve({ meta: { w, h, format, bytes: 24 }, data: pngOf(w, h) });
      }
    }
    const d = new Landscape();
    Object.defineProperty(d, 'mirror', { value: {} });
    const { call } = await connect(d);
    expect((await call('take_screenshot')).text).toMatch(
      /^image 800x360 px; its pixel x,y is tapped at x × 3\.000, y × 3\.000/,
    );
    const asked = await call('take_screenshot', { width: 600 });
    expect([asked.text.split('\n')[0], asked.data.width, asked.data.scale]).toEqual([
      'image 600x270 px; its pixel x,y is tapped at x × 4.000, y × 4.000',
      600,
      4,
    ]);
    expect((await call('take_screenshot', { points: true })).text).toMatch(
      /^image 2400x1080 px; a pixel of it is a tap unit/,
    );
    expect(d.asked).toEqual([800, 600, 2400]);
    const file = join(dir, 'full.png');
    expect((await call('take_screenshot', { file, inline: false })).text).toBe(
      `saved ${file} (2400x1080 px; a pixel of it is a tap unit)`,
    );
    // a file as wide as asked too, not at full size
    const narrow = join(dir, 'narrow.png');
    expect((await call('take_screenshot', { file: narrow, width: 600, inline: false })).text).toBe(
      `saved ${narrow} (600x270 px; its pixel x,y is tapped at x × 4.000, y × 4.000)`,
    );
    const info = await call('list_devices', { selected: true });
    expect(info.text).toContain('\nscreen 2400x1080, density 420, rotation 1\n');
    expect(info.data.screen).toEqual({ w: 2400, h: 1080, density: 420, rotation: 1 });
    expect((await call('use_device', { device: d.serial })).text).toContain(', screen 2400x1080');
  });

  it('scales a tablet turned since its hello by the screen its read shows, where the device says nothing of it now', async () => {
    /** As an iPad's runner says hello portrait, 820x1180, and its app is read and pictured in landscape. */
    class Pad extends FakeDevice {
      override hello = {
        ...new FakeDevice().hello,
        screen: { w: 820, h: 1180, density: 2, rotation: 0 },
      };
      override current() {
        const t = super.current();
        for (const n of [...t.windows, ...t.nodes]) n.b = [n.b[0], n.b[1], 1180, 820];
        return t;
      }
      override screenshot() {
        return Promise.resolve({
          meta: { w: 1007, h: 700, format: 'jpeg' as const, bytes: 24 },
          data: pngOf(1007, 700),
        });
      }
    }
    const { call } = await connect(new Pad());
    const shot = await call('take_screenshot');
    expect(shot.text).toMatch(
      /^image 1007x700 px; its pixel x,y is tapped at x × 1\.172, y × 1\.172/,
    );
    expect(shot.data.scale).toBe(1.172);
  });

  it(
    'gives no scale for a picture that stands otherwise than the screen, nor a turn nothing read',
    fakeTimed(async () => {
      // a device that says nothing of its screen now: the picture is of the screen as it was built, tall
      const d = new Turning();
      const { call } = await connect(d);
      await call('set_device', { name: 'orientation', value: 'landscape_left', read: 'none' });
      const shot = await call('take_screenshot');
      expect(shot.text).toMatch(
        /^image 460x1024 px; the screen stands turned from it, 2400x1080 in tap units/,
      );
      expect(shot.data.scale).toBeUndefined();
      const info = await call('list_devices', { selected: true });
      expect(info.text).toContain('\nscreen 2400x1080, density 420\n');
      expect(info.data.screen).toEqual({ w: 2400, h: 1080, density: 420 });
    }),
  );

  it(
    'is turned for the next read where its own answer reads nothing',
    fakeTimed(async () => {
      const d = new Turning();
      const { call } = await connect(d);
      await call('set_device', { name: 'orientation', value: 'landscape_left', read: 'none' });
      expect((await call('read_screen')).text).toMatch(/"Ana sayfa" 1200,150/);
    }),
  );
});

describe("a simulator's turn", () => {
  /** As a simulator's runner reads and makes it: the turn itself is written down, with no lock, found turned. */
  class Simulator extends FakeDevice {
    turns: 0 | 1 | 2 | 3 = 1;
    up = false;
    override settings = {
      get: (name: string) =>
        name !== 'orientation'
          ? Promise.resolve('none')
          : this.up
            ? Promise.resolve(ORIENTATIONS[this.turns])
            : Promise.reject(new DeviceError('UNSUPPORTED', 'its runner is not up')),
      set: async (name: string, value: string) => {
        if (name === 'orientation')
          await this.setOrientation(
            ORIENTATIONS.indexOf(value as (typeof ORIENTATIONS)[number]) as 0 | 1 | 2 | 3,
          );
        return undefined;
      },
      willChange: (name: string) => {
        if (name === 'orientation') this.up = true;
        return Promise.resolve();
      },
    };
    override setOrientation(r: 0 | 1 | 2 | 3) {
      this.up = true;
      this.turns = r;
      return super.setOrientation(r);
    }
  }

  it('is put back as found, by restore and at the session’s end', async () => {
    const d = new Simulator('sim-turned');
    const { call, ctx } = await connect(d);
    await call('set_device', { name: 'orientation', value: 'portrait', read: 'none' });
    expect(d.turns).toBe(0);
    expect((await call('set_device', { name: 'restore' })).text).toContain(
      'orientation: landscape_left',
    );
    expect(d.turns).toBe(1);
    await call('set_device', { name: 'orientation', value: 'upside_down', read: 'none' });
    await call('set_device', { name: 'orientation', value: 'landscape_right', read: 'none' });
    expect(d.turns).toBe(3);
    expect(await ctx.end()).toEqual([]);
    expect(d.turns).toBe(1);
  });

  it('is not written down where the device stood so already: nothing turned, so nothing goes back', async () => {
    const d = new Simulator('sim-upright');
    d.turns = 0;
    const { call } = await connect(d);
    await call('set_device', { name: 'orientation', value: 'portrait', read: 'none' });
    expect([d.turns, conditions.read(d.serial)]).toEqual([0, undefined]);
    expect((await call('set_device', { name: 'restore' })).text).toBe('nothing was changed');
    // one that turns is, and stays so through a second turn back to where it stood, which restore makes sure of
    await call('set_device', { name: 'orientation', value: 'landscape_left', read: 'none' });
    expect(conditions.read(d.serial)?.orientation).toMatchObject({
      was: 'portrait',
      set: 'landscape_left',
    });
    await call('set_device', { name: 'orientation', value: 'portrait', read: 'none' });
    expect(conditions.read(d.serial)?.orientation).toMatchObject({ was: 'portrait' });
  });
});

describe("an Android rotation lock's put back", () => {
  // a state folder of its own: the cases above leave this serial's conditions written down
  beforeEach(() => vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-turn-'))));
  afterEach(() => vi.unstubAllEnvs());
  /**
   * The lock as Android keeps it: a turn locks the screen at its rotation, and auto-rotate's return writes the user
   * rotation the screen shows, whatever was put there before it, as an emulator on API 36 did.
   */
  class Locked extends FakeDevice {
    auto = '1';
    user = '0';
    shows = 0;
    override settings: DeviceSettings = {
      get: (name) =>
        name === 'orientation'
          ? Promise.resolve(`auto-rotate ${this.auto}, rotation ${this.user}`)
          : Promise.reject(new DeviceError('UNSUPPORTED', `no ${name} here`)),
      set: (name, value) => {
        const [, auto = '', user = ''] = /^auto-rotate (\d), rotation (\d)$/.exec(value) ?? [];
        if (name === 'orientation') {
          this.user = this.auto === '0' && auto === '1' ? String(this.shows) : user;
          this.auto = auto;
        }
        return Promise.resolve(undefined);
      },
    };
    override setOrientation(r: 0 | 1 | 2 | 3) {
      Object.assign(this, { auto: '0', user: String(r), shows: r });
      return super.setOrientation(r);
    }
  }

  it('writes down what a turn left the device reading, so a later session can tell another hand from it', async () => {
    const d = new Locked();
    const { call, ctx } = await connect(d);
    await call('set_device', { name: 'orientation', value: 'landscape_left', read: 'none' });
    expect(conditions.read(d.serial)?.orientation).toMatchObject({
      was: 'auto-rotate 1, rotation 0',
      set: `auto-rotate 0, rotation ${d.user}`,
    });
    expect(await ctx.end()).toEqual([]);
  });

  it('takes the sensor back as put back, whatever user rotation the system wrote beside it', async () => {
    const d = Object.assign(new Locked(), { user: '1' });
    const { call, ctx } = await connect(d);
    await call('set_device', { name: 'orientation', value: 'landscape_left', read: 'none' });
    await call('set_device', { name: 'orientation', value: 'portrait', read: 'none' });
    expect(await ctx.end()).toEqual([]);
    expect([d.auto, conditions.read(d.serial)]).toEqual(['1', undefined]);
  });
});
