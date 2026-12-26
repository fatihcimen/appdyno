import { DeviceError } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import type { Simctl } from '../src/simctl.js';
import { SimulatorSettings } from '../src/sim-settings.js';

const SIM = 'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE';

/**
 * A simulator's `defaults`, as `simctl spawn` runs it on iOS 27.2: a key not set is an error to read, and in a domain
 * nothing wrote to yet, as a new simulator's, another; `notifyutil` is heard.
 */
const simulator = (set: Record<string, string> = {}, failing?: string) => {
  const store = new Map(Object.entries(set));
  const told: string[] = [];
  const simctl = {
    exec: (args: string[]) => {
      const [, , tool, verb, domain = '', key = '', , value] = args;
      if (tool === 'notifyutil') told.push(String(args[4]));
      if (tool !== 'defaults') return Promise.resolve('');
      const at = `${domain} ${key}`;
      if (verb === 'read') {
        if (failing) return Promise.reject(new Error(failing));
        const v = store.get(at);
        if (v !== undefined) return Promise.resolve(`${v}\n`);
        const written = [...store.keys()].some((k) => k.startsWith(`${domain} `));
        const why = written
          ? `Could not find key '${key}' in domain '${domain}'.`
          : `Domain '${domain}' not found.`;
        return Promise.reject(new Error(`simctl spawn: Error: ${why}`));
      }
      if (verb === 'write') store.set(at, value === 'YES' ? '1' : '0');
      if (verb === 'delete') store.delete(at);
      return Promise.resolve('');
    },
  } as unknown as Simctl;
  return { settings: new SimulatorSettings(simctl, SIM), store, told };
};

describe("a simulator keyboard's corrections", () => {
  it('read as the default where none is set, go off each and tell the keyboard, and go back to the default', async () => {
    const { settings, store, told } = simulator();
    expect(await settings.get('autocorrect')).toBe('default');
    await settings.set('autocorrect', 'off');
    expect([...store.keys()].sort()).toEqual([
      'com.apple.keyboard.predictive KeyboardPrediction',
      'com.apple.keyboard.preferences HWKeyboardAutocorrection',
      'com.apple.keyboard.preferences HWKeyboardPeriodShortcut',
      'com.apple.keyboard.preferences KeyboardAutocorrection',
      'com.apple.keyboard.preferences KeyboardPeriodShortcut',
      'com.apple.keyboard.preferences SmartTyping',
    ]);
    expect([...store.values()].every((v) => v === '0')).toBe(true);
    expect(told).toEqual([
      'AppleKeyboardsPreferencesChangedNotification',
      'AppleKeyboardsPredictiveChangedNotification',
    ]);
    expect(await settings.get('autocorrect')).toBe('off');
    await settings.set('autocorrect', 'default');
    expect(store.size).toBe(0);
  });

  it('takes a read that failed for no answer, and never for a key that is not set, which the put back would delete', async () => {
    const own = { 'com.apple.keyboard.preferences KeyboardAutocorrection': '1' };
    const { settings, store } = simulator(own, 'Unable to lookup in current state: Shutting Down');
    for (const name of ['autocorrect', 'locale', 'reduce_motion', 'reduce_transparency'] as const)
      await expect(settings.get(name), name).rejects.toThrow('Unable to lookup in current state');
    expect(Object.fromEntries(store)).toEqual(own);
  });

  it('puts back what a person set by hand as it was, and leaves unset what they never set', async () => {
    const own = {
      'com.apple.keyboard.preferences KeyboardAutocorrection': '1',
      'com.apple.keyboard.preferences SmartTyping': '0',
    };
    const { settings, store } = simulator(own);
    const was = await settings.get('autocorrect');
    expect(was).toBe(
      'KeyboardAutocorrection=1 HWKeyboardAutocorrection=- KeyboardPrediction=- KeyboardPeriodShortcut=- HWKeyboardPeriodShortcut=- SmartTyping=0',
    );
    await settings.set('autocorrect', 'off');
    await settings.set('autocorrect', was);
    expect(Object.fromEntries(store)).toEqual(own);
    expect(await settings.get('autocorrect')).toBe(was);
  });

  it('refuses a value of another shape, and writes nothing', async () => {
    const { settings, store } = simulator();
    const e = await settings.set('autocorrect', 'on').then(
      () => undefined,
      (x: unknown) => x,
    );
    expect(e).toBeInstanceOf(DeviceError);
    expect((e as DeviceError).code).toBe('INVALID_ARGUMENT');
    expect(store.size).toBe(0);
  });
});

describe("a simulator's keyboards, which a language added brings", () => {
  const TR = 'tr_TR@sw=Turkish-Q;hw=Automatic';
  const EMOJI = 'emoji@sw=Emoji';
  const DE = 'de_DE@sw=QWERTZ-German;hw=Automatic';
  /** `AppleKeyboards` as `defaults` prints it, an old-style list, and as it is written and deleted; `notifyutil` heard. */
  const keyboards = (list: string[] | undefined, failing = '') => {
    const sim = { list, told: [] as string[] };
    const simctl = {
      exec: (args: string[]) => {
        const [, , tool, verb, , key] = args;
        if (tool === 'notifyutil') sim.told.push(String(args[4]));
        if (tool !== 'defaults' || key !== 'AppleKeyboards') return Promise.resolve('');
        if (verb === 'read' && failing) return Promise.reject(new Error(failing));
        if (verb === 'read')
          return sim.list
            ? Promise.resolve(`(\n    "${sim.list.join('",\n    "')}"\n)\n`)
            : Promise.reject(new Error("Could not find key 'AppleKeyboards' in domain"));
        if (verb === 'write') sim.list = args.slice(7);
        if (verb === 'delete') sim.list = undefined;
        return Promise.resolve('');
      },
    } as unknown as Simctl;
    return { settings: new SimulatorSettings(simctl, SIM), sim };
  };

  it('reads them by their identifiers, takes off those not listed, adds none, and tells the keyboard', async () => {
    const { settings, sim } = keyboards([TR, EMOJI]);
    const was = await settings.get('keyboards');
    expect(was).toBe(`${TR}, ${EMOJI}`);
    sim.list?.push(DE);
    await settings.set('keyboards', was);
    expect(sim.list).toEqual([TR, EMOJI]);
    expect(sim.told).toContain('AppleKeyboardsPreferencesChangedNotification');
    // one listed and gone is not added back, and a list that would keep none is left
    await settings.set('keyboards', `${TR}, ${DE}`);
    expect(sim.list).toEqual([TR]);
    await settings.set('keyboards', DE);
    expect(sim.list).toEqual([TR]);
  });

  it('reads none where the simulator has no list, puts that back by deleting it, and says any other failure', async () => {
    const { settings, sim } = keyboards(undefined);
    expect(await settings.get('keyboards')).toBe('none');
    sim.list = [TR, DE];
    await settings.set('keyboards', 'none');
    expect(sim.list).toBeUndefined();
    await expect(
      keyboards([TR], 'Unable to lookup in current state: Shutdown').settings.get('keyboards'),
    ).rejects.toThrow('Shutdown');
  });
});
