import { AlertOver, leavingAfter, PasscodeWanted } from '@appdyno/core';
import { describe, expect, it, vi } from 'vitest';
import { careful, type SettingsHands } from '../src/settings-app.js';
import { installProfile, setTrust } from '../src/settings-profile.js';
import { readWifi, setWifiProxy } from '../src/settings-wifi.js';
import { FakeNetworkSettings } from './fake-network-settings.js';

vi.mock('@appdyno/core', async (actual) => ({
  ...(await actual<typeof import('@appdyno/core')>()),
  sleep: () => Promise.resolve(),
}));

const OURS = { id: 'dev.appdyno.ca.00112233445566aa', name: 'appdyno – Örnek' };

/** Each walk through Settings this tool takes for the proxy, on a phone set for it. */
const WALKS: Record<string, (h: SettingsHands, phone: FakeNetworkSettings) => Promise<unknown>> = {
  'reading the Wi-Fi proxy': (h) => readWifi(h),
  'setting the Wi-Fi proxy': (h) => setWifiProxy(h, '192.0.2.10:51234', 'Ev'),
  'installing a profile': (h, phone) => {
    phone.queued = { ...OURS, trusted: false };
    return installProfile(h, OURS.id, () =>
      Promise.resolve(phone.profiles.some((p) => p.id === OURS.id)),
    );
  },
  'trusting a CA': (h, phone) => {
    phone.profiles.push({ ...OURS, trusted: false });
    return setTrust(h, OURS.name, true);
  },
};

describe('an alert no walk through Settings asked for', () => {
  for (const [name, walk] of Object.entries(WALKS))
    it(`stops ${name} before the next touch, whenever it comes, and is left for the person`, async () => {
      const whole = new FakeNetworkSettings();
      await walk(careful(whole), whole);
      expect(whole.reads).toBeGreaterThan(5);
      // as an account's sign-in request came over Settings in the middle of one, with Allow where a walk's button is
      for (let at = 1; at <= whole.reads; at++) {
        const phone = new FakeNetworkSettings();
        let answered = false;
        let touched = 0;
        let opened = 0;
        phone.comes = (read) => {
          if (read !== at) return phone.alert;
          [touched, opened] = [phone.touched.length, phone.opened.length];
          return {
            ...{ title: 'Hesaba Giriş', words: ['İzin Verme', 'İzin Ver'] },
            then: () => (answered = true),
          };
        };
        const e = await walk(careful(phone), phone).catch((x: unknown) => x);
        expect(e, `read ${String(at)}`).toBeInstanceOf(AlertOver);
        expect(e).toMatchObject({
          code: 'PERMISSION_REQUIRED',
          message:
            'an alert is over Settings that appdyno did not ask for, "Hesaba Giriş", with İzin Verme and İzin Ver: it was not touched',
          hint: expect.stringMatching(
            /^the person answers it, never an agent: tell them what it says, and make the same call again once it is gone/,
          ) as unknown,
        });
        expect(answered).toBe(false);
        expect(phone.touched.length, `touches after read ${String(at)}`).toBe(touched);
        expect(phone.opened.length).toBe(opened);
        expect(phone.alert?.title).toBe('Hesaba Giriş');
      }
    });

  it('is one of Settings’ own too, where no touch of the walk brought it', async () => {
    const phone = new FakeNetworkSettings();
    let answered = false;
    phone.alert = { words: ['Şimdi Değil', 'Güncelle'], then: () => (answered = true) };
    for (const walk of Object.values(WALKS))
      await expect(walk(careful(phone), phone)).rejects.toBeInstanceOf(AlertOver);
    expect([answered, phone.touched]).toEqual([false, []]);
  });

  it('says what its buttons are where its words are in no tree, as an account’s sign-in request’s', async () => {
    const phone = new FakeNetworkSettings();
    phone.alert = { title: '', words: ['İzin Verme', 'İzin Ver'], then: () => undefined };
    await expect(careful(phone).open('wifi')).rejects.toThrow(
      'an alert is over Settings that appdyno did not ask for, whose words only a screenshot shows, with İzin Verme and İzin Ver: it was not touched',
    );
    expect(phone.opened).toEqual([]);
  });

  it('answers a question it asked only while that one stands', async () => {
    const phone = new FakeNetworkSettings();
    const h = careful(phone);
    phone.alert = { words: ['Vazgeç', 'Sürdür'], then: () => undefined };
    const asked = await h.read();
    const button = { x: 300, y: 516 };
    // another took its place since it was read
    phone.alert = { words: ['Vazgeç', 'Sil'], then: () => undefined };
    await expect(h.tap(button, asked)).rejects.toBeInstanceOf(AlertOver);
    // and none is there: the touch would go to what is under it
    phone.alert = undefined;
    await expect(h.tap(button, asked)).rejects.toThrow('the question Settings asked is gone');
    expect(phone.touched).toEqual([]);
  });

  it('is left on the screen: no Home and no other app, as at a passcode', async () => {
    const left: string[] = [];
    const leave = (what: string) => () => Promise.resolve(left.push(what));
    const failed = (e: Error) => leavingAfter(() => Promise.reject(e), leave(e.message));
    const phone = new FakeNetworkSettings();
    phone.alert = { title: 'Hesaba Giriş', words: ['A', 'B'], then: () => undefined };
    const over = (await careful(phone)
      .read()
      .catch((x: unknown) => x)) as Error;
    await expect(failed(over)).rejects.toBe(over);
    await expect(failed(new PasscodeWanted('the iPhone', 'x'))).rejects.toThrow();
    await expect(failed(new Error('else'))).rejects.toThrow();
    expect(left).toEqual(['else']);
  });
});
