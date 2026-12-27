import { PasscodeWanted } from '@appdyno/core';
import { describe, expect, it, vi } from 'vitest';
import { installProfile, setTrust, trustOf } from '../src/settings-profile.js';
import { FakeNetworkSettings } from './fake-network-settings.js';

vi.mock('@appdyno/core', async (actual) => ({
  ...(await actual<typeof import('@appdyno/core')>()),
  sleep: () => Promise.resolve(),
}));

const OURS = { id: 'dev.appdyno.ca.0123456789abcdef', name: 'appdyno – Örnek’s Mac' };
const has = (h: FakeNetworkSettings) => () =>
  Promise.resolve(h.profiles.some((p) => p.id === OURS.id));

describe("a CA's profile and its trust in an iPhone's Settings app", () => {
  it('installs the profile the phone was handed, by its identifier, through each question', async () => {
    const h = new FakeNetworkSettings();
    h.queue(OURS);
    await installProfile(h, OURS.id, has(h));
    expect(h.touched).toEqual(['Kapat', OURS.id, 'Yükle', 'Yükle', 'Yükle', 'Bitti']);
    expect(h.profiles.map((p) => p.id)).toEqual(['com.example.other', OURS.id]);
  });

  it("goes on where the phone's word that the profile came is late, over the row it touched", async () => {
    const h = new FakeNetworkSettings();
    h.queue(OURS);
    const late = h.alert;
    h.alert = undefined;
    const tap = h.tap.bind(h);
    h.tap = (at) => {
      h.tap = tap;
      h.alert = late;
      return tap(at);
    };
    await installProfile(h, OURS.id, has(h));
    expect(await has(h)()).toBe(true);
  });

  it("turns the CA's switch on by its name, past the warning, and off, and no other's", async () => {
    const h = new FakeNetworkSettings();
    h.profiles.push({ ...OURS, trusted: false });
    expect(await trustOf(h, OURS.name)).toBe(false);
    await setTrust(h, OURS.name, true);
    expect(await trustOf(h, OURS.name)).toBe(true);
    h.touched = [];
    await setTrust(h, OURS.name, true);
    expect(h.touched).toEqual([]);
    await setTrust(h, OURS.name, false);
    expect(h.profiles.map((p) => p.trusted)).toEqual([true, false]);
    // one that is not there is trusted by nobody
    expect(await trustOf(h, 'appdyno – Another Mac')).toBe(false);
  });

  it('refuses two of one name, which it could not tell apart, with neither touched', async () => {
    const h = new FakeNetworkSettings();
    h.profiles.push({ ...OURS, trusted: false }, { ...OURS, id: 'their.own', trusted: false });
    await expect(setTrust(h, OURS.name, true)).rejects.toThrow(
      /lists 2 certificates named appdyno/,
    );
    expect(h.touched).toEqual([]);
  });

  it('answers no alert of the system but the one that says the profile came, whatever stands over Settings', async () => {
    const h = new FakeNetworkSettings();
    h.queue(OURS);
    let answered = false;
    const update = {
      ...{ title: 'Yazılım Güncellemesi', words: ['Sonra', 'Şimdi Yükle'] },
      then: () => (answered = true),
    };
    h.alert = update;
    const refused = /^an alert of the system is over Settings: "Yazılım Güncellemesi"/;
    await expect(installProfile(h, OURS.id, has(h))).rejects.toThrow(refused);
    h.profiles.push({ ...OURS, trusted: false });
    h.alert = update;
    await expect(setTrust(h, OURS.name, true)).rejects.toThrow(refused);
    expect(answered).toBe(false);
    expect(h.touched).toEqual([]);
  });

  it('waits for a person to type the passcode, types none, and goes on from there', async () => {
    const h = new FakeNetworkSettings();
    h.queue(OURS);
    h.passcodeAfter = 5;
    await installProfile(h, OURS.id, has(h));
    expect(await has(h)()).toBe(true);
  });

  it('stops where nobody types it, and a later call goes on from the page it left', async () => {
    const h = new FakeNetworkSettings();
    h.queue(OURS);
    h.passcodeAfter = 10_000;
    const e = await installProfile(h, OURS.id, has(h)).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(PasscodeWanted);
    expect(e).toMatchObject({ code: 'PERMISSION_REQUIRED' });
    expect((e as PasscodeWanted).hint).toMatch(/the same call again goes on from there/);
    expect(h.page).toBe('passcode');
    h.passcodeAfter = 0;
    h.opened = [];
    await installProfile(h, OURS.id, has(h), true);
    // the page it stopped on was not left: opened anew, the profile's sheet and its passcode would be asked again
    expect(h.opened).toEqual([]);
    expect(await has(h)()).toBe(true);
  });
});
