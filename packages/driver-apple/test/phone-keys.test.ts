import { describe, expect, it } from 'vitest';
import type { DeviceError } from '@appdyno/protocol';
import { layoutOf, strokesFor } from '../src/phone-keys.js';

const TURKISH = 'tr_TR@sw=Turkish-Q;hw=Automatic';

describe('typing on a phone by its keyboard layout', () => {
  it('types Turkish letters where a Turkish Q keyboard has them, and an i by its own key', () => {
    expect(strokesFor('ıiğüşöç', TURKISH)).toEqual([
      { usage: 0x0c },
      { usage: 0x34 },
      { usage: 0x2f },
      { usage: 0x30 },
      { usage: 0x33 },
      { usage: 0x36 },
      { usage: 0x37 },
    ]);
    expect(strokesFor('Iİ', TURKISH)).toEqual([
      { usage: 0x0c, shift: true },
      { usage: 0x34, shift: true },
    ]);
  });

  it('knows a keyboard whatever else the phone says of it', () => {
    // as an iPhone Duo on iOS 27.3 named its own
    const said = 'tr_TR@sw=Turkish-Q;hw=Automatic;ml=2';
    expect(strokesFor('ıiğ', said)).toEqual(strokesFor('ıiğ', TURKISH));
    expect(layoutOf(said)).toBe(layoutOf(TURKISH));
    expect(() => strokesFor('a', 'tr_TR@sw=Turkish-F;hw=Automatic;ml=2')).toThrow('Turkish-F');
  });

  it('types what the phone typed back, each text measured on it', () => {
    for (const text of [
      'Iğdır ılık şiş öğütücü çiçek',
      'İstanbul Ölçü Çağrı Şükrü Ğ',
      'user.name@example.com',
      'a-b_c:d/e?f!g+h%i&j(k)l=m*n',
      '0123456789',
      'The quick brown fox jumps',
    ])
      expect(() => strokesFor(text, TURKISH)).not.toThrow();
    expect(strokesFor('@', TURKISH)).toEqual([{ usage: 0x14, option: true }]);
    expect(strokesFor('*-', TURKISH)).toEqual([{ usage: 0x2d }, { usage: 0x2e }]);
  });

  it('refuses by name what only a dead key types there, with nothing typed', () => {
    expect(() => strokesFor('a`b´', TURKISH)).toThrow(
      'no key of Turkish Q, the keyboard this phone\'s lockdown names, types "`" "´"',
    );
  });

  it('refuses a layout it was not measured on, naming it and the runner', () => {
    const refusal = (() => {
      try {
        strokesFor('a', 'de_DE@sw=QWERTZ;hw=Automatic');
      } catch (e) {
        return e as DeviceError;
      }
    })();
    expect(refusal?.code).toBe('UNSUPPORTED');
    expect(refusal?.message).toContain('de_DE@sw=QWERTZ;hw=Automatic');
    expect(refusal?.hint).toContain('runner');
    // a phone whose lockdown values name none: nothing pressed, rather than letters out of a layout guessed
    expect(() => strokesFor('a', undefined)).toThrow('name no keyboard');
  });

  it("types a US keyboard's letters by a US layout's keys", () => {
    expect(strokesFor('iI!', 'en_US@sw=QWERTY;hw=Automatic')).toEqual([
      { usage: 0x0c },
      { usage: 0x0c, shift: true },
      { usage: 0x1e, shift: true },
    ]);
  });
});
