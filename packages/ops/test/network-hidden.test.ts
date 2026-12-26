import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { valueLine } from '../src/network-body.js';
import { diffLines, whatDiffers } from '../src/network-diff.js';
import { hasOf } from '../src/network-has.js';
import { namedHidden } from '../src/hidden-values.js';
import { DEFAULT_POLICY, redactNetwork } from '../src/policy.js';

const policy = { ...DEFAULT_POLICY, named: namedHidden(['devices']) };
const clean = (text: string) => redactNetwork(policy, text);

/** What a body hides under a credential's key, an object or a list, is hidden wherever a part of it is told. */
describe('a value under a key that hides', () => {
  const body = (secret: string) =>
    JSON.stringify({
      user: 'Ada',
      token: { value: secret, kind: `of-${secret}` },
      devices: [`one-${secret}`, { id: `two-${secret}` }],
    });
  const of = (secret: string): { e: NetworkEntry; d: NetworkDetail } => ({
    e: { id: secret === 'abc' ? 1 : 2, method: 'POST', url: 'https://api.test/pay', status: 200 },
    d: { requestHeaders: {}, responseHeaders: {}, requestBody: body(secret) },
  });
  const [was, now] = [of('abc'), of('xyz')];

  it('is hidden in the body itself', () => {
    expect(clean(JSON.stringify({ token: { value: 'abc' } }))).toBe('{"token":"•••"}');
    expect(clean(JSON.stringify({ devices: ['abc'] }))).toBe('{"devices":"•••"}');
  });

  it.each(['token', 'token.value', 'devices', 'devices[0]', 'devices[1].id'])(
    'is hidden where it is asked for by its path: %s',
    (path) => {
      expect(valueLine(was.d, `request:${path}`, clean)).toBe(`request ${path}: •••`);
    },
  );

  it('is hidden in what differs, as an answer and as a window has it', () => {
    const lines = diffLines(was, now, clean).join('\n');
    expect(lines).toContain('request.token.value: ••• → •••');
    const told = JSON.stringify(whatDiffers(was, now, clean));
    for (const text of [lines, told]) expect(text).not.toMatch(/abc|xyz/);
  });

  it('is hidden in what a check says a request has in place of what was asked', () => {
    for (const path of ['token.value', 'token', 'devices[0]']) {
      const said = hasOf(`${path}=nope`, clean, false).instead(was.e, was.d);
      expect(said, path).toMatch(/^its request body has /);
      expect(said, path).not.toContain('abc');
    }
  });

  it('is shown where its key hides nothing', () => {
    expect(valueLine(was.d, 'request:user', clean)).toBe('request user: "Ada"');
    const said = hasOf('user=Grace', clean, false).instead(was.e, was.d);
    expect(said).toBe('its request body has {"user":"Ada"}');
  });
});
