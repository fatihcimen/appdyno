import { describe, expect, it, vi } from 'vitest';
import { PhoneWifi, readWifi, setWifiProxy } from '../src/settings-wifi.js';
import { FakeNetworkSettings, WIFI } from './fake-network-settings.js';

vi.mock('@appdyno/core', async (actual) => ({
  ...(await actual<typeof import('@appdyno/core')>()),
  sleep: () => Promise.resolve(),
}));

describe("an iPhone's Wi-Fi proxy in its Settings app", () => {
  it('reads the network, the address the phone has there and its proxy, by the ids iOS gives and by place', async () => {
    const h = new FakeNetworkSettings();
    expect(await readWifi(h)).toEqual({
      network: 'Ev',
      address: '192.0.2.30',
      mask: '255.255.255.0',
      proxy: 'off',
    });
    // neither Forget This Network nor its password is touched on the way, nor a neighbour's network
    expect(h.touched).toEqual(['info.circle', 'Proxy’yi Ayarla']);
    expect(h.wifi).toEqual(WIFI);
  });

  it('sets it to a server and a port and saves, and puts back Off and a proxy of a person’s own', async () => {
    const h = new FakeNetworkSettings();
    await setWifiProxy(h, '192.0.2.10:51234', 'Ev');
    expect(h.wifi).toMatchObject({ mode: 1, server: '192.0.2.10', port: '51234' });
    expect((await readWifi(h)).proxy).toBe('192.0.2.10:51234');
    // one that reads so already is not touched, whose Save stands grey
    h.touched = [];
    await setWifiProxy(h, '192.0.2.10:51234', 'Ev');
    expect(h.touched).not.toContain('Kaydet');
    await setWifiProxy(h, 'off', 'Ev');
    expect(h.wifi).toMatchObject({ mode: 0, server: '', port: '' });
    const own = new FakeNetworkSettings({
      ...WIFI,
      mode: 1,
      server: 'proxy.example',
      port: '3128',
    });
    const was = await readWifi(own);
    expect(was.proxy).toBe('proxy.example:3128');
    await setWifiProxy(own, '192.0.2.10:51234', 'Ev');
    await setWifiProxy(own, was.proxy, 'Ev');
    expect(own.wifi).toMatchObject({ mode: 1, server: 'proxy.example', port: '3128' });
  });

  it('refuses what it could not put back as it was, and another network than the one asked, with nothing changed', async () => {
    const script = new FakeNetworkSettings({ ...WIFI, mode: 2 });
    await expect(readWifi(script)).rejects.toThrow(/Automatic, by a script/);
    const named = { ...WIFI, mode: 1 as const, server: 'proxy.example', port: '3128', auth: true };
    const h = new FakeNetworkSettings(named);
    await expect(readWifi(h)).rejects.toThrow(/asks for a user and a password/);
    expect(h.wifi).toEqual(named);
    const away = new FakeNetworkSettings({ ...WIFI, network: 'İş' });
    await expect(setWifiProxy(away, 'off', 'Ev')).rejects.toThrow(
      'this iPhone is on the Wi-Fi İş, not Ev, whose proxy this is',
    );
    expect(away.touched).toEqual(['info.circle']);
    await expect(setWifiProxy(new FakeNetworkSettings(), 'none', 'Ev')).rejects.toThrow(
      /wifi_proxy: off or a server and a port/,
    );
  });

  it('waits for the button to the network’s page, which a phone just woken draws after its row', async () => {
    const h = new FakeNetworkSettings();
    h.settling = 3;
    expect((await readWifi(h)).network).toBe('Ev');
  });

  it('is walked to once for a change: what was just read there, or read back by a save, is not read again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const h = new FakeNetworkSettings();
      let walks = 0;
      const wifi = new PhoneWifi((run) => (walks++, run(h)));
      const now = await wifi.now();
      expect(await wifi.get(now.network)).toBe('off');
      expect(walks).toBe(1);
      await wifi.set('192.0.2.10:51234', 'Ev');
      expect(await wifi.get('Ev')).toBe('192.0.2.10:51234');
      expect(walks).toBe(2);
      // another network's is not this one's, and a person may change it a while after
      await expect(wifi.get('İş')).rejects.toThrow('not İş, whose proxy this is');
      Object.assign(h.wifi, { mode: 0, server: '', port: '' });
      vi.setSystemTime(Date.now() + 60_000);
      expect(await wifi.get('Ev')).toBe('off');
      // what a save did not keep is read as it is, and a walk that failed leaves nothing to go by
      h.keeps = false;
      await wifi.set('192.0.2.10:51234', 'Ev');
      expect(await wifi.get('Ev')).toBe('off');
      h.joined = false;
      await expect(wifi.set('off', 'Ev')).rejects.toThrow(/no Wi-Fi network/);
      h.joined = true;
      const before = walks;
      await wifi.get('Ev');
      expect(walks).toBe(before + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says so on no Wi-Fi, and names what a page of another iOS shows, with no neighbour’s network in it', async () => {
    const off = new FakeNetworkSettings();
    off.joined = false;
    await expect(readWifi(off)).rejects.toThrow('this iPhone is on no Wi-Fi network');
    const other = new FakeNetworkSettings();
    other.bare = true;
    const said = await readWifi(other).catch((e: unknown) => (e as Error).message);
    expect(said).toMatch(/^Settings shows no network this iPhone is on/);
    expect(said).not.toMatch(/Komşu/);
  });
});
