import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { handsOf, type SettingsHands } from '../packages/driver-apple/src/settings-app.js';
import { readWhole, setWhole } from '../packages/driver-apple/src/settings-language.js';
import { Simctl, simulatorProvider, type Device } from './workspace.js';
import { opsOn } from './helpers.js';
import { takeAgentsLost } from './one-agent.js';

/**
 * Our own simulator's Settings app (APPDYNO_IOS_UDID, never a default), driven by the runner as an iPhone's is: the three
 * switches only an iPhone's Settings has are refused saying so, and the whole language and region are read in Language &
 * Region as `simctl`'s defaults have them, then set there through each restart Settings makes, a region and a second
 * language, and put back exactly as read, with the keyboards read before: the one German brought, which its removal
 * leaves, is taken off. Every touch is the runner's, as on a phone. What a failed case left is put back by the
 * simulator's own way, and AuthKit's copy of the region, which a change of region writes, as it was, as are the
 * keyboards.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const SETTINGS = 'com.apple.Preferences';
const defaults = (...args: string[]) =>
  execFileSync('xcrun', ['simctl', 'spawn', udid, 'defaults', ...args], {
    encoding: 'utf8',
  }).trim();

describe.skipIf(!udid)("a simulator's Settings app, driven by the runner", () => {
  let o: ReturnType<typeof opsOn>;
  let h: SettingsHands;
  let was: string;
  let authKit: string | undefined;
  let keyboards = 'none';
  const simctl = new Simctl();
  let device: Device;
  /** The whole simulator's language as `simctl`'s defaults have it, read by the simulator's own way. */
  const whole = () => device.settings.get('locale', '');

  beforeAll(async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-settings-app-')));
    // every touch by the runner, as on a phone
    vi.stubEnv('APPDYNO_SIM_DIRECT', 'off');
    o = opsOn(simulatorProvider(), udid, SETTINGS);
    device = (await o.ctx.session()).device;
    h = handsOf(device, () => simctl.pid(udid, SETTINGS));
    was = await whole();
    keyboards = await device.settings.get('keyboards');
    try {
      authKit = defaults('read', '-g', 'AKLastLocale');
    } catch {
      authKit = undefined;
    }
  }, 300_000);

  afterAll(async () => {
    // by the simulator's own way, past the record of conditions, which would put back what a failed case left
    if ((await whole()) !== was) await device.settings.set('locale', was, '');
    if (authKit) defaults('write', '-g', 'AKLastLocale', authKit);
    if (keyboards !== 'none')
      defaults('write', '-g', 'AppleKeyboards', '-array', ...keyboards.split(', '));
    await simctl.terminate(udid, SETTINGS).catch(() => undefined);
    o.ctx.close();
  }, 300_000);

  it('refuses the switches only an iPhone has, saying its Settings has none', async () => {
    for (const name of ['web_inspector', 'auto_lock', 'assistive_touch']) {
      const r = await o.call('set_device', { name, value: name === 'auto_lock' ? 'never' : 'on' });
      expect(r, name).toMatchObject({ error: true, data: { code: 'UNSUPPORTED' } });
      expect(r.text, name).toMatch(/^UNSUPPORTED: a simulator has no /);
    }
  });

  it("reads the whole language in Language & Region as simctl's defaults have it", async () => {
    expect(await readWhole(h)).toBe(was);
  }, 120_000);

  it('sets a region and a second language there through each restart, and puts back exactly what it read', async () => {
    const language = /^([a-z]+)/.exec(was)?.[1] ?? 'en';
    const region = language === 'en' && !was.includes('_US') ? 'US' : 'GB';
    const there = `${language}-${region}`;
    await setWhole(h, there);
    expect(await readWhole(h)).toBe(`${language}_${region}`);
    expect(await whole()).toBe(`${language}_${region}`);
    const two = `${language}_${region} (languages ${there}, de-${region})`;
    await setWhole(h, two);
    expect(await readWhole(h)).toBe(two);
    await setWhole(h, was);
    expect(await readWhole(h)).toBe(was);
    expect(await whole()).toBe(was);
    // German brought its keyboard, which its removal left: taken off by the keyboards read before, and none of them
    const brought = (await device.settings.get('keyboards')).split(', ');
    expect(brought).toEqual(expect.arrayContaining(keyboards.split(', ')));
    expect(brought.length).toBeGreaterThan(keyboards.split(', ').length);
    await device.settings.set('keyboards', keyboards);
    expect(await device.settings.get('keyboards')).toBe(keyboards);
    // each change restarted Settings, and the runner with it, which a read past it started again
    expect(takeAgentsLost()).toBeGreaterThan(0);
  }, 600_000);
});
