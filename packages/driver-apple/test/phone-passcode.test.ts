import { DeviceError } from '@appdyno/protocol';
import { describe, expect, it, vi } from 'vitest';
import { typeOnPhone, type PhoneLock } from '../src/phone-passcode.js';

// the waits for the keypad and for the phone to open are a real phone's: none here
vi.mock(import('@appdyno/core'), async (actual) => ({
  ...(await actual()),
  sleep: () => Promise.resolve(),
}));

/** A phone behind `right`, as its runner and `devicectl` answer; what was done to it, in order. */
function phone(
  right: string,
  over: Partial<PhoneLock> & { pad?: 'up' | 'by home' | 'never' } = {},
) {
  const done: string[] = [];
  let wanted: boolean | undefined = true;
  let pad = over.pad === 'up';
  const lock: PhoneLock = {
    wanted: () => Promise.resolve(wanted),
    recorded: () => Promise.resolve(false),
    entry: () => Promise.resolve(pad),
    home: () => {
      done.push('home');
      pad = over.pad !== 'never';
      return Promise.resolve();
    },
    type: (keys) => {
      done.push(`keys ${String(keys.length)}`);
      if (keys === right) wanted = false;
      return Promise.resolve(true);
    },
    ...over,
  };
  return { lock, done, set: (w: boolean | undefined) => (wanted = w) };
}

const asked = () => {
  const secret = vi.fn(() => Promise.resolve('482915'));
  return secret;
};

describe('typing the saved passcode on an iPhone', () => {
  it('brings up the keypad by Home, reads the passcode only then, and says it opened', async () => {
    const p = phone('482915', { pad: 'by home' });
    const secret = asked();
    expect(await typeOnPhone('phone', p.lock, secret)).toBe('unlocked');
    expect(p.done).toEqual(['home', 'keys 6']);
    expect(secret).toHaveBeenCalledOnce();
  });

  it('says a wrong one left the phone locked', async () => {
    const p = phone('000000', { pad: 'up' });
    expect(await typeOnPhone('phone', p.lock, asked())).toBe('still locked');
    expect(p.done).toEqual(['keys 6']);
  });

  it('types nothing and reads no passcode on a phone that wants none', async () => {
    const p = phone('482915');
    p.set(false);
    const secret = asked();
    expect(await typeOnPhone('phone', p.lock, secret)).toBe('not locked');
    expect(secret).not.toHaveBeenCalled();
    expect(p.done).toEqual([]);
  });

  it.each([
    ['devicectl says neither', { wanted: () => Promise.resolve(undefined) }, /did not say whether/],
    ['a recording runs', { recorded: () => Promise.resolve(true) }, /a recording of phone runs/],
    ['no keypad comes up', { pad: 'never' as const }, /did not bring up its keypad/],
    [
      'the runner finds no lock screen',
      {
        entry: () =>
          Promise.reject(new DeviceError('DEVICE_LOCKED', 'the lock screen is not in front')),
      },
      /the lock screen is not in front/,
    ],
  ])('refuses before the passcode is read where %s', async (_, over, said) => {
    const p = phone('482915', over);
    const secret = asked();
    await expect(typeOnPhone('phone', p.lock, secret)).rejects.toThrow(said);
    expect(secret).not.toHaveBeenCalled();
    expect(p.done.filter((d) => d.startsWith('keys'))).toEqual([]);
  });

  it('counts a confirm the runner held back, as the screen changed before it, as still locked', async () => {
    const p = phone('482915', { pad: 'up', type: () => Promise.resolve(false) });
    expect(await typeOnPhone('phone', p.lock, asked())).toBe('still locked');
  });
});
