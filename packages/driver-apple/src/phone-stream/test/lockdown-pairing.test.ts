import { Socket } from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import { irkIn, opack } from '../pairing-wire.js';
import { PhoneRefusal } from '../tunnel.js';
import { cableChannel, pairAnew } from '../wifi.js';
import { fakePhones, type FakePhone } from './fake-phone.js';

const { aPhone } = fakePhones();

/** Lockdown's service, as a connection to a phone made up here. */
const lockdownTo = (phone: FakePhone) =>
  vi.fn(async (_udid: string, _name: string) => {
    const socket = new Socket();
    await new Promise<void>((r) => socket.connect(phone.port, '127.0.0.1', r));
    return socket;
  });

const inTunnel = () => vi.fn(() => Promise.reject(new Error('no tunnel was wanted')));

describe('a pairing by the cable', () => {
  it("goes over lockdown's pairing service, and a phone that trusts the cable asks no one", async () => {
    const phone = await aPhone();
    phone.asks = false;
    const lockdown = lockdownTo(phone);
    const tunnel = inTunnel();
    const cable = await cableChannel('THE-UDID', lockdown, tunnel);
    const asked = vi.fn();
    const made = await pairAnew(cable.channel, undefined, asked);
    cable.close();
    expect(lockdown).toHaveBeenCalledWith('THE-UDID', 'com.apple.dt.remotepairingdeviced.lockdown');
    expect(tunnel).not.toHaveBeenCalled();
    expect(asked).not.toHaveBeenCalled();
    expect(made?.phone).toBe('PHONE-IDENTIFIER');
    expect(phone.known.has(made?.host ?? '')).toBe(true);
  });

  it('a pairing it keeps is proved there again, with nothing made anew', async () => {
    const phone = await aPhone();
    phone.asks = false;
    const first = await cableChannel('THE-UDID', lockdownTo(phone), inTunnel());
    const made = await pairAnew(first.channel, undefined, () => undefined);
    first.close();
    const again = await cableChannel('THE-UDID', lockdownTo(phone), inTunnel());
    await expect(pairAnew(again.channel, made, () => undefined)).resolves.toBeUndefined();
    again.close();
    expect(phone.known.size).toBe(1);
  });

  it('a phone without that service is paired inside a tunnel, where it asks a person', async () => {
    const refused = new PhoneRefusal('not-trusted', 'the phone refused: InvalidService');
    const tunnel = vi.fn(() =>
      Promise.resolve({ channel: 'by the tunnel', close: () => undefined }),
    );
    const cable = await cableChannel('THE-UDID', () => Promise.reject(refused), tunnel as never);
    expect(tunnel).toHaveBeenCalledWith('THE-UDID');
    expect(cable.channel).toBe('by the tunnel');
  });

  it('any other refusal stops there, and no tunnel is opened', async () => {
    const locked = new PhoneRefusal('locked', 'the phone refused: PasswordProtected');
    const tunnel = inTunnel();
    await expect(cableChannel('THE-UDID', () => Promise.reject(locked), tunnel)).rejects.toBe(
      locked,
    );
    expect(tunnel).not.toHaveBeenCalled();
  });

  it('keeps the key a phone gives for its adverts, and a phone that gives none leaves none', async () => {
    const phone = await aPhone();
    phone.asks = false;
    phone.irk = Buffer.alloc(16, 7);
    const cable = await cableChannel('THE-UDID', lockdownTo(phone), inTunnel());
    const made = await pairAnew(cable.channel, undefined, () => undefined);
    cable.close();
    expect(made?.phoneIrk).toBe(Buffer.alloc(16, 7).toString('base64'));
    const plain = await aPhone();
    plain.asks = false;
    const other = await cableChannel('THE-UDID', lockdownTo(plain), inTunnel());
    const none = await pairAnew(other.channel, undefined, () => undefined);
    other.close();
    expect(none).not.toHaveProperty('phoneIrk');
  });
});

describe("a phone's words at pairing", () => {
  it('give the altIRK by its name, wherever it stands, and nothing cut short', () => {
    const irk = Buffer.alloc(16, 9);
    expect(irkIn(opack({ name: 'a phone', altIRK: irk, model: 'iPhone' }))).toEqual(irk);
    expect(irkIn(opack({ name: 'a phone' }))).toBeUndefined();
    expect(irkIn(opack({ altIRK: Buffer.alloc(15, 9) }))).toBeUndefined();
    expect(irkIn(opack({ altIRK: irk }).subarray(0, 20))).toBeUndefined();
    expect(irkIn(undefined)).toBeUndefined();
  });
});
