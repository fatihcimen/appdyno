import { describe, expect, it } from 'vitest';
import { hasAddress, hostAt, mayHave, sameAddress } from '../src/network-address.js';

describe('words looked for in an address', () => {
  it.each([
    ['https://api.test/v1', 'API.test'],
    ['https://api.test/v1', 'https://API.te'],
    ['https://api.test:8443/v1', 'API.test:84'],
    ['https://api.test:8443/v1', 'API.test:8443/v1'],
    ['http://localhost/x', 'localhost:80/x'],
    ['http://[::1]/x', '[::1]:80/x'],
    ['https://xn--bcher-kva.test/v1', 'https://bü'],
    ['https://bücher.test/v1', 'xn--bcher-kva.test/v1'],
    ['https://a.test/x%20y', 'x y'],
  ])('are in %s as %s', (url, words) => {
    expect(hasAddress(url, words)).toBe(true);
  });

  it.each([
    ['https://api.test/v1/Pay', 'https://API.test/v1/pay'],
    ['https://api.test/v1', 'https://pi.test/v1'],
    ['https://api.test:8443/v1', 'api.test/v1'],
    ['https://api.test:8443/v1', 'https://API.test:84/v1'],
    ['http://localhost/x', 'localhost:443/x'],
    ['https://a.test/x', 'https://ada@a.test/x'],
    ['https://ada@a.test/x', 'https://bob@a.test/x'],
    ['https://a.test', 'https://a.test/v'],
    ['https://a.test/\ud800', 'ö'],
  ])('are not in %s as %s', (url, words) => {
    expect(hasAddress(url, words)).toBe(false);
  });

  it('are in the name alone of a host that a proxy was asked to connect to, which has no path', () => {
    expect(hasAddress('http://pay.test:443/', 'pay.test:443', true)).toBe(true);
    expect(hasAddress('http://pay.test:443/', 'pay.test:443/', true)).toBe(false);
    expect(hasAddress('pay.test:443', 'https://pay.test/', true)).toBe(false);
  });
});

describe('a host known by its name alone', () => {
  it('has its port, which is that of https where none is given', () => {
    expect(hostAt('http://pay.test:443', true)).toBe('pay.test:443');
    expect(hostAt('PAY.test.:8443', true)).toBe('pay.test:8443');
    expect(hostAt('pay.test', true)).toBe('pay.test:443');
    expect(hostAt('http://pay.test/x')).toBe('pay.test:80');
    expect(hostAt('/x')).toBe('');
  });

  it.each([
    ['https://pay.test:4', [], true],
    ['https://pay.test:', [], true],
    ['https://pay.test:8443/x', [], false],
    ['api.test/v1', [], true],
    ['api.test/v1', ['api.test:80'], false],
    ['api.test:8443/v1', ['api.test:443'], true],
  ])('may have had %s, where %j were read: %s', (words, read, may) => {
    expect(mayHave('pay.test:443', words, new Set(read))).toBe(may);
  });
});

it('takes two addresses for one by what they lead to', () => {
  expect(sameAddress('https://API.test:443', 'https://api.test/')).toBe(true);
  expect(sameAddress('/pay', '/pays')).toBe(false);
  expect(sameAddress('http://api.test', 'https://api.test')).toBe(false);
});
