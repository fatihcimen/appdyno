import { describe, expect, it } from 'vitest';
import { AndroidRotation } from '../src/rotation.js';

describe('the rotation a phone keeps once more, for the inner screen of a folding one', () => {
  /** As a REDMI 15C with HyperOS 3.0, which has no such screen: a turn writes both pairs, a put of ours one. */
  const phone = (held: Record<string, string>) => {
    const sh = (command: string) =>
      Promise.resolve(
        command
          .split('; ')
          .map((one) => {
            const [, verb, key = '', v = ''] =
              /^settings (get|put|delete) system (\w+) ?(\S*)/.exec(one) ?? [];
            if (verb === 'get') return held[key] ?? 'null';
            held[key] = verb === 'put' ? v : 'null';
            return '';
          })
          .join('\n'),
      );
    return new AndroidRotation(sh);
  };

  it('goes back with the other, after a turn that wrote both', async () => {
    const held = {
      accelerometer_rotation: '1',
      user_rotation: '0',
      accelerometer_rotation_inner: '1',
      user_rotation_inner: '0',
    };
    const found = { ...held };
    const rotation = phone(held);
    const was = await rotation.get();
    expect(was).toBe('auto-rotate 1, rotation 0 (now 1 and 0 for an inner screen)');
    const turned = { accelerometer_rotation: '0', user_rotation: '1' };
    Object.assign(held, turned, { accelerometer_rotation_inner: '0', user_rotation_inner: '1' });
    await rotation.set(was);
    expect(held).toEqual(found);
  });

  it('is left alone where the value written down is of a version that did not read it', async () => {
    const held = {
      accelerometer_rotation: '0',
      user_rotation: '1',
      accelerometer_rotation_inner: '0',
      user_rotation_inner: '1',
    };
    await phone(held).set('auto-rotate 1, rotation 0');
    expect(held).toEqual({
      accelerometer_rotation: '1',
      user_rotation: '0',
      accelerometer_rotation_inner: '0',
      user_rotation_inner: '1',
    });
  });
});
