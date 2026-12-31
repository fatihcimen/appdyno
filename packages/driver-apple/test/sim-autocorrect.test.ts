import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Simctl } from '../src/simctl.js';
import { SimulatorSettings } from '../src/sim-settings.js';

const SIM = 'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE';
const KEYS = [
  'KeyboardAutocapitalization',
  'KeyboardAutocorrection',
  'HWKeyboardAutocorrection',
  'KeyboardPrediction',
  'KeyboardPeriodShortcut',
  'HWKeyboardPeriodShortcut',
  'SmartTyping',
];

/**
 * A simulator's keyboard, as the helper inside it reads and sets it on iOS 27.2: a line of each correction by its key,
 * `-` for one not set, after any change; `asked` is each process it took.
 */
const simulator = (set: Record<string, string> = {}, failing?: string) => {
  const store = new Map(Object.entries(set));
  const asked: string[][] = [];
  const simctl = {
    exec: (args: string[]) => {
      asked.push(args);
      const [, , tool = '', what, ...changes] = args;
      if (failing) return Promise.reject(new Error(failing));
      if (!tool.endsWith('SimAccess') || what !== 'keyboard') return Promise.resolve('');
      for (const c of changes) {
        const [key = '', value = ''] = c.split('=');
        if (value === '-') store.delete(key);
        else store.set(key, value);
      }
      return Promise.resolve(`${KEYS.map((k) => `${k}=${store.get(k) ?? '-'}`).join(' ')}\n`);
    },
  } as unknown as Simctl;
  return { settings: new SimulatorSettings(simctl, SIM), store, asked };
};

describe("a simulator keyboard's corrections", () => {
  beforeEach(() => {
    // the helper as found built, so that nothing is compiled
    const helpers = mkdtempSync(join(tmpdir(), 'appdyno-keyboard-'));
    writeFileSync(join(helpers, 'SimAccess'), '');
    vi.stubEnv('APPDYNO_HELPERS', helpers);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('read as the default where none is set, go off each, and go back to the default, by one process each time', async () => {
    const { settings, store, asked } = simulator();
    expect(await settings.get('autocorrect')).toBe('default');
    expect(asked).toHaveLength(1);
    await settings.set('autocorrect', 'off');
    expect(asked).toHaveLength(2);
    expect([...store.keys()].sort()).toEqual([...KEYS].sort());
    expect([...store.values()].every((v) => v === '0')).toBe(true);
    expect(await settings.get('autocorrect')).toBe('off');
    await settings.set('autocorrect', 'default');
    expect(store.size).toBe(0);
    expect(asked).toHaveLength(4);
  });

  it('takes a read that failed for no answer, and never for a key that is not set, which the put back would delete', async () => {
    const own = { KeyboardAutocorrection: '1' };
    const { settings, store } = simulator(own, 'Unable to lookup in current state: Shutting Down');
    for (const name of ['autocorrect', 'locale', 'reduce_motion', 'reduce_transparency'] as const)
      await expect(settings.get(name), name).rejects.toThrow('Unable to lookup in current state');
    expect(Object.fromEntries(store)).toEqual(own);
  });

  it('takes an answer it does not know for no answer: a helper that said nothing read nothing', async () => {
    for (const said of ['', 'KeyboardAutocorrection=1 SmartTyping=0']) {
      const simctl = { exec: () => Promise.resolve(`${said}\n`) } as unknown as Simctl;
      await expect(new SimulatorSettings(simctl, SIM).get('autocorrect'), said).rejects.toThrow(
        "the keyboard's settings could not be read",
      );
    }
  });

  it('puts back what a person set by hand as it was, and leaves unset what they never set', async () => {
    const own = { KeyboardAutocorrection: '1', SmartTyping: '0' };
    const { settings, store } = simulator(own);
    const was = await settings.get('autocorrect');
    expect(was).toBe(
      'KeyboardAutocapitalization=- KeyboardAutocorrection=1 HWKeyboardAutocorrection=- KeyboardPrediction=- KeyboardPeriodShortcut=- HWKeyboardPeriodShortcut=- SmartTyping=0',
    );
    await settings.set('autocorrect', 'off');
    await settings.set('autocorrect', was);
    expect(Object.fromEntries(store)).toEqual(own);
    expect(await settings.get('autocorrect')).toBe(was);
  });

  it('puts back what an earlier version wrote down, which had no word for the capitals, and leaves those as they are', async () => {
    const { settings, store } = simulator({ KeyboardAutocapitalization: '1', SmartTyping: '0' });
    await settings.set(
      'autocorrect',
      'KeyboardAutocorrection=1 HWKeyboardAutocorrection=- KeyboardPrediction=- KeyboardPeriodShortcut=- HWKeyboardPeriodShortcut=- SmartTyping=-',
    );
    expect(Object.fromEntries(store)).toEqual({
      KeyboardAutocapitalization: '1',
      KeyboardAutocorrection: '1',
    });
  });

  it('refuses a value of another shape, and writes nothing', async () => {
    const { settings, store, asked } = simulator();
    const e = await settings.set('autocorrect', 'on').then(
      () => undefined,
      (x: unknown) => x,
    );
    expect(e).toBeInstanceOf(DeviceError);
    expect((e as DeviceError).code).toBe('INVALID_ARGUMENT');
    expect(store.size).toBe(0);
    expect(asked).toEqual([]);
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
