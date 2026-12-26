import { describe, expect, it } from 'vitest';
import { CODE_MS, Pairing } from '../../src/proxy/pairing.js';

/** A pairing on a clock the test moves. */
function clocked(client?: string) {
  const clock = { now: 1_000_000 };
  return { clock, pairing: new Pairing(client, () => clock.now) };
}

describe("the pairing of an iPhone with appdyno's proxy by a QR's code", () => {
  it('makes a code of 128 random bits, as a URL carries it, good for 10 minutes', () => {
    const { pairing, clock } = clocked();
    const a = pairing.fresh();
    expect(a.value).toMatch(/^[\w-]{22}$/);
    expect(Buffer.from(a.value, 'base64url')).toHaveLength(16);
    expect(a.until - clock.now).toBe(CODE_MS);
    expect(CODE_MS).toBe(600_000);
    expect(pairing.fresh().value).not.toBe(a.value);
  });

  it('pairs the address of the first request that brings it, and is good once', () => {
    const { pairing } = clocked();
    const { value } = pairing.fresh();
    expect(pairing.allows('192.0.2.30')).toBe(false);
    expect(pairing.take(value, '::ffff:192.0.2.30')).toBe(true);
    // IPv4 as IPv6 writes it mapped is the same phone
    expect(pairing.client).toBe('192.0.2.30');
    expect(pairing.allows('192.0.2.30')).toBe(true);
    expect(pairing.allows('::ffff:192.0.2.30')).toBe(true);
    expect(pairing.until).toBeUndefined();
    // used: no second request pairs by it, the paired one's nor another's
    expect(pairing.take(value, '192.0.2.30')).toBe(false);
    expect(pairing.take(value, '192.0.2.31')).toBe(false);
    expect(pairing.client).toBe('192.0.2.30');
  });

  it('takes a code to the end of its 10 minutes, and none past them', () => {
    const { pairing, clock } = clocked();
    const { value } = pairing.fresh();
    clock.now += CODE_MS;
    expect(pairing.take(value, '192.0.2.30')).toBe(true);
    const late = clocked();
    const code = late.pairing.fresh().value;
    late.clock.now += CODE_MS + 1;
    expect(late.pairing.take(code, '192.0.2.30')).toBe(false);
    expect(late.pairing.client).toBeUndefined();
  });

  it('takes no wrong code, no code of another length, none at all, and none from no address', () => {
    const { pairing } = clocked();
    const { value } = pairing.fresh();
    const wrong = `${value.slice(0, -1)}${value.endsWith('A') ? 'B' : 'A'}`;
    for (const code of [wrong, value.slice(1), `${value}A`, '', null, undefined])
      expect(pairing.take(code, '192.0.2.30'), String(code)).toBe(false);
    expect(pairing.take(value, undefined)).toBe(false);
    expect(pairing.take(value, 'phone.test')).toBe(false);
    expect(pairing.client).toBeUndefined();
    // and none is good before one is made
    expect(new Pairing().take(value, '192.0.2.30')).toBe(false);
  });

  it('takes only the newest code', () => {
    const { pairing } = clocked();
    const old = pairing.fresh().value;
    const now = pairing.fresh().value;
    expect(pairing.take(old, '192.0.2.30')).toBe(false);
    expect(pairing.take(now, '192.0.2.30')).toBe(true);
  });

  it('refuses every address but the paired one, pairs a new one by a new scan, and pairs none once unpaired', () => {
    const { pairing } = clocked('192.0.2.30');
    expect(pairing.allows('192.0.2.30')).toBe(true);
    for (const other of ['192.0.2.31', '127.0.0.1', '::1', '', undefined])
      expect(pairing.allows(other), String(other)).toBe(false);
    // the phone's address changed: its next scan pairs that one, in place of the last
    expect(pairing.take(pairing.fresh().value, '192.0.2.44')).toBe(true);
    expect(pairing.allows('192.0.2.44')).toBe(true);
    expect(pairing.allows('192.0.2.30')).toBe(false);
    pairing.unpair();
    expect(pairing.client).toBeUndefined();
    expect(pairing.allows('192.0.2.44')).toBe(false);
  });
});
