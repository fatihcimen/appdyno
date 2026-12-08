import { startOf, type DeviceProvider } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_POLICY,
  deviceNotice,
  removeMirrorFile,
  ServerContext,
  setNotices,
  writeMirrorFile,
} from '../src/index.js';
import type { Person } from '../src/context-options.js';
import { ONCE_MS } from '../src/mirror/notice.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { linkedClient } from '@appdyno/testing/calls.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';

type Result = { content: { text?: string }[] };

/** A device whose system words no read of the app has, and a person this server reaches as `person` says. */
async function connect(serial: string, words: string[], person: Person = {}) {
  const device = Object.assign(new FakeDevice(serial), {
    systemWords: () => Promise.resolve(words),
  });
  const provider: DeviceProvider = {
    list: () => Promise.resolve([{ serial, state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  };
  const alert = vi.fn();
  const ctx = new ServerContext(DEFAULT_POLICY, [provider], {
    app: 'dev.app',
    person: { alertPerson: alert, ...person },
  });
  const client = await linkedClient(ctx, () => undefined);
  const read = async () => {
    const r = (await client.callTool({ name: 'read_screen', arguments: {} })) as Result;
    return r.content.map((c) => c.text ?? '').join('\n');
  };
  // a notification names the device as a person does, which takes a call of its own
  const said = async () => {
    await new Promise((r) => setTimeout(r, 50));
    return alert.mock.calls.map(([line]) => String(line));
  };
  return { read, said, alert, device };
}

afterEach(() => {
  setNotices(true);
  vi.useRealTimers();
});

describe('a device that waits for a person', () => {
  it('tells them once a prompt: one notification naming the device, none on the next three reads', async () => {
    const { read, said } = await connect('face', ['Face ID']);
    for (let i = 0; i < 4; i++) expect(await read()).toContain('needs a person: Face ID');
    expect(await said()).toEqual(['Fake Phone waits for Face ID']);
  });

  it('tells them again of another prompt, and of the same once it was unseen past a minute', async () => {
    const words = ['Face ID'];
    const { read, said } = await connect('again', words);
    await read();
    words.splice(0, 1, 'Enter iPhone Passcode');
    await read();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + ONCE_MS + 1);
    await read();
    expect(await said()).toEqual([
      'Fake Phone waits for Face ID',
      'Fake Phone waits for a passcode',
      'Fake Phone waits for a passcode',
    ]);
  });

  it("posts nothing where a window on the device shows it, which reads it from the hand-off's file", async () => {
    const { read, said } = await connect('shown', ['Face ID'], { silent: true });
    writeMirrorFile({
      pid: process.pid,
      started: startOf(process.pid),
      session: 's',
      serial: 'shown',
      status: { state: 'live', since: 1, inputDropped: 0, inputFailed: 0 },
    });
    try {
      await read();
      expect(await said()).toEqual([]);
      expect(deviceNotice('shown')).toMatchObject({ what: 'Face ID', silent: true });
    } finally {
      removeMirrorFile('shown');
    }
  });

  it('tells nobody on a server run --quiet, nor with the switch in the app off, and the answer says the same', async () => {
    const quiet = await connect('quiet', ['Face ID'], { quiet: true });
    expect(await quiet.read()).toContain(
      'needs a person: Face ID. ask_person asks yours, and waits',
    );
    expect(await quiet.said()).toEqual([]);
    expect(deviceNotice('quiet')).toBeUndefined();
    setNotices(false);
    const off = await connect('off', ['Face ID']);
    expect(await off.read()).toContain('needs a person: Face ID. ask_person asks yours, and waits');
    expect(await off.said()).toEqual([]);
    expect(deviceNotice('off')).toBeUndefined();
  });

  it('tells them of a device locked behind its passcode, once, as the read refuses', async () => {
    const { read, said, device } = await connect('locked', []);
    device.tree = () => Promise.reject(new DeviceError('DEVICE_LOCKED', 'locked is locked'));
    for (let i = 0; i < 3; i++) expect(await read()).toContain('DEVICE_LOCKED');
    expect(await said()).toEqual(['Fake Phone waits for a passcode']);
  });

  it(
    'is told within 2 s of the answer where the device cannot say its name soon',
    // on a fake clock, the name's wait among them: a slow host adds nothing to the time it takes
    fakeTimed(async () => {
      const { read, alert, device } = await connect('slow', ['Face ID']);
      device.hardware = () => new Promise(() => undefined);
      const told = new Promise<number>((r) => alert.mockImplementation(() => r(Date.now())));
      await read();
      const answered = Date.now();
      expect((await told) - answered).toBeLessThan(2_000);
      expect(alert).toHaveBeenCalledWith('Fake Phone waits for Face ID');
    }),
  );

  it('says nothing of ordinary words', async () => {
    const { read, said } = await connect('plain', ['9:41', 'Wi-Fi']);
    await read();
    expect(await said()).toEqual([]);
  });
});
