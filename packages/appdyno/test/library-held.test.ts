import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { must } from '@appdyno/core';
import { connect, type Refusal } from '../src/index.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';

const devices = new Map(['A1', 'B2', 'C3'].map((serial) => [serial, new FakeDevice(serial)]));
const device = (serial: string) => must(devices.get(serial), serial);

vi.mock('../src/providers.js', () => ({
  deviceProviders: () => [
    {
      list: () =>
        Promise.resolve(
          [...devices.keys()].map((serial) => ({ serial, state: 'device', ready: true })),
        ),
      handles: () => true,
      open: (serial: string) => device(serial),
    },
  ],
}));

describe('a program on several devices', () => {
  it("drives the first of its devices as the default, another by other or a tool's device, and a flow on both at once", async () => {
    const both = connect({ devices: { ios: 'A1', android: 'B2' }, app: 'dev.app' });
    try {
      await both.tool('tap_screen', { selector: { text: 'Form' } });
      expect([device('A1').screen, device('B2').screen]).toEqual(['form', 'home']);
      const android = both.other('android');
      await android.tool('tap_screen', { selector: { text: 'Form' } });
      await both.tool('tap_screen', { selector: { text: 'Gönder' }, device: 'android' });
      expect([device('A1').screen, device('B2').screen]).toEqual(['form', 'sent']);
      const flow = join(mkdtempSync(join(tmpdir(), 'appdyno-held-')), 'a.flow');
      writeFileSync(flow, 'assert text="Gönder"\n');
      const each = await both.replay(flow, { devices: ['ios', 'android'] });
      expect([each.passed, Object.keys(each.devices ?? {})]).toEqual([true, ['ios', 'android']]);
      expect((await android.replay(flow)).passed).toBe(true);
      // what one device failed on is said under its name, and the other's run is its own
      writeFileSync(flow, 'assert text="Gönderildi" timeoutMs=100\n');
      const one = await both.replay(flow, { devices: ['ios', 'android'] });
      expect([one.passed, one.devices?.android?.passed, one.failure?.message]).toEqual([
        false,
        true,
        expect.stringMatching(/^ios: /),
      ]);
      const refused = (await both
        .other('web')
        .tool('read_screen', {})
        .catch((e: unknown) => e)) as Refusal;
      expect([refused.code, refused.message]).toEqual([
        'NOT_FOUND',
        'no device here is held as web; held: ios: A1 (default); android: B2',
      ]);
      // a connected device named by its serial is held at its first use, the default as it was
      await both.other('C3').tool('tap_screen', { selector: { text: 'Form' } });
      await both.tool('tap_screen', { selector: { text: 'Gönder' }, device: 'C3' });
      expect(device('C3').screen).toBe('sent');
      expect((await both.tool('list_devices', { selected: true })).text).toMatch(/^A1: /);
    } finally {
      await both.close();
    }
  });
});
