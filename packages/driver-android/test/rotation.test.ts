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
            if (!verb) return '';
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

describe('a locked rotation put back just after a turn upright', () => {
  /**
   * As a screen just turned upright under a lock: SystemUI writes a rotation of 0 a moment later, over what was put
   * meanwhile, `late` times. An app is in front.
   */
  const phone = (held: Record<string, string>, late: number) => {
    const puts: string[] = [];
    const sh = (command: string) => {
      const said = command.split('; ').map((one) => {
        const [, verb, key = '', v = ''] =
          /^settings (get|put|delete) system (\w+) ?(\S*)/.exec(one) ?? [];
        if (verb === 'get') return held[key] ?? 'null';
        if (verb) {
          held[key] = verb === 'put' ? v : 'null';
          puts.push(`${key} ${held[key]}`);
        }
        if (one.startsWith('dumpsys window displays'))
          return '  mFocusedApp=ActivityRecord{2 u0 dev.appdyno.fixture/.MainActivity t9}';
        return one.startsWith('getprop') ? '34' : one.startsWith('cmd') ? 'com.oem.home/.Main' : '';
      });
      if (command.includes('settings put system user_rotation') && late-- > 0)
        held.user_rotation = '0';
      return Promise.resolve(said.join('\n'));
    };
    return { rotation: new AndroidRotation(sh), puts };
  };

  it('is put again where the system wrote upright over it, and holds', async () => {
    for (const late of [1, 2]) {
      const held = { accelerometer_rotation: '0', user_rotation: '0' };
      const { rotation } = phone(held, late);
      await rotation.set('auto-rotate 0, rotation 1');
      expect(held, `${String(late)} late`).toEqual({
        accelerometer_rotation: '0',
        user_rotation: '1',
      });
    }
  });

  it('says what it put back, for an agent that reads the device after the system wrote over it', async () => {
    const said: string[] = [];
    const rotation = new AndroidRotation((command) => {
      said.push(...command.split('; ').filter((one) => one.startsWith('setprop')));
      return Promise.resolve(command.includes('settings get') ? '0\n1\nnull\nnull' : '');
    });
    await rotation.set('auto-rotate 0, rotation 1');
    await rotation.set('auto-rotate 0, rotation null');
    expect(said.slice(0, 2)).toEqual([
      "setprop debug.appdyno.turn_back '1 0'",
      "setprop debug.appdyno.turn_back 'null 0'",
    ]);
  });

  it('is put once where nothing is written over it', async () => {
    const { rotation, puts } = phone({ accelerometer_rotation: '0', user_rotation: '0' }, 0);
    await rotation.set('auto-rotate 0, rotation 1');
    expect(puts).toEqual(['user_rotation 1', 'accelerometer_rotation 0']);
  });

  it('leaves the rotation the system wrote beside a screen that turns by its sensor', async () => {
    const held = { accelerometer_rotation: '0', user_rotation: '1' };
    const { rotation, puts } = phone(held, 1);
    await rotation.set('auto-rotate 1, rotation 1');
    expect(puts).toEqual(['user_rotation 1', 'accelerometer_rotation 1']);
    expect(held).toEqual({ accelerometer_rotation: '1', user_rotation: '0' });
  });
});
