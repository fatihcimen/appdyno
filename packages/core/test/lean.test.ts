import { afterEach, describe, expect, it, vi } from 'vitest';
import { keptAsMade, LEAN_IDS, leanTurns, leanWords } from '../src/index.js';

const turns = (...args: Parameters<typeof leanTurns>) => Object.fromEntries(leanTurns(...args));

describe('what a person asks of the features of a lean device', () => {
  it('has every one off but those kept, and every one on where all is undone', () => {
    const { siri, widgets, ...rest } = turns('simulator', { keep: ['siri', 'widgets'] });
    expect([siri, widgets]).toEqual(['on', 'on']);
    expect(new Set(Object.values(rest))).toEqual(new Set(['off']));
    expect(Object.keys(rest)).toHaveLength(LEAN_IDS.simulator.length - 2);
    expect(turns('emulator', { keep: [] })).toEqual({ memory: 'off', sound: 'off', window: 'off' });
    expect(turns('emulator', { undo: true })).toEqual({ memory: 'on', sound: 'on', window: 'on' });
  });

  it('changes those named alone, where they are turned on or off by name', () => {
    expect(turns('emulator', { on: ['sound'], off: ['window'] })).toEqual({
      sound: 'on',
      window: 'off',
    });
    expect(turns('simulator', { off: ['maps'] })).toEqual({ maps: 'off' });
  });

  it('refuses a name the device has not, saying those it has, and one asked both ways', () => {
    expect(() => leanTurns('simulator', { keep: ['sound'] })).toThrow(
      expect.objectContaining({
        code: 'INVALID_ARGUMENT',
        message: 'a simulator has no feature sound',
        hint: `its features: ${LEAN_IDS.simulator.join(', ')}`,
      }) as Error,
    );
    expect(() => leanTurns('emulator', { on: ['sound'], off: ['sound'] })).toThrow(
      'sound is asked both on and off',
    );
  });

  it('reads names as a person types them: with commas, spaces or capitals, each once', () => {
    expect(leanWords('siri, Widgets,siri,')).toEqual(['siri', 'widgets']);
    expect(leanWords('')).toEqual([]);
  });

  it('takes what stays on as a device is made from the variable, each kind its own, and refuses what neither has', () => {
    vi.stubEnv('APPDYNO_KEEP_FEATURES', 'widgets,sound');
    expect(keptAsMade('simulator')).toEqual(['widgets']);
    expect(keptAsMade('emulator')).toEqual(['sound']);
    // what the call itself asks wins, none kept as much as one
    expect(keptAsMade('emulator', [])).toEqual([]);
    vi.stubEnv('APPDYNO_KEEP_FEATURES', 'widgets,wigets');
    expect(() => leanTurns('emulator', { keep: keptAsMade('emulator') })).toThrow(
      'an emulator has no feature wigets',
    );
  });
});

afterEach(() => vi.unstubAllEnvs());
