import { DeviceError } from '@appdyno/protocol';
import { describe, expect, it, vi } from 'vitest';
import type { Devicectl } from '../src/devicectl.js';
import { phoneFilter, PhoneSettings } from '../src/phone-manage.js';
import type { Simctl } from '../src/simctl.js';
import { SimulatorSettings } from '../src/sim-settings.js';

const SIM = 'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE';
/** As `simctl help ui` and `devicectl device settings appearance --help` list them. */
const SIZES = [
  'extra-small',
  'small',
  'medium',
  'large',
  'extra-large',
  'extra-extra-large',
  'extra-extra-extra-large',
  'accessibility-medium',
  'accessibility-large',
  'accessibility-extra-large',
  'accessibility-extra-extra-large',
  'accessibility-extra-extra-extra-large',
];

/** A simulator's `ui content_size`, as simctl 27.2 answers it: a size it has not got is "Invalid argument", exit 0. */
const simulator = (size = 'large') => {
  const asked: string[][] = [];
  const simctl = {
    exec: (args: string[]) => {
      asked.push(args);
      const [, , option, value] = args;
      if (option !== 'content_size') return Promise.resolve('');
      if (value === undefined) return Promise.resolve(`${size.replace('-small', '-Small')}\n`);
      if (!SIZES.includes(value)) return Promise.resolve('Invalid argument\n');
      size = value;
      return Promise.resolve(`${value}\n`);
    },
  } as unknown as Simctl;
  return { settings: new SimulatorSettings(simctl, SIM), asked };
};

const refusal = async (p: Promise<unknown>) => {
  const e = await p.then(
    () => undefined,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(DeviceError);
  return e as DeviceError;
};

describe('a text size on iOS', () => {
  it('is one of its sizes, and a scale is refused naming them, with nothing asked of the simulator', async () => {
    for (const value of ['1.3', '2', 'xl', 'Large']) {
      const { settings, asked } = simulator();
      const e = await refusal(settings.set('text_size', value));
      expect([e.code, e.message, e.hint]).toEqual([
        'INVALID_ARGUMENT',
        `text_size on iOS is a size, not ${value}`,
        `one of ${SIZES.join(', ')}`,
      ]);
      expect(asked).toEqual([]);
      expect(await settings.get('text_size')).toBe('large');
    }
  });

  it('is set by its name and read back, extra-Small as simctl writes it too', async () => {
    const { settings } = simulator();
    await settings.set('text_size', 'extra-small');
    expect(await settings.get('text_size')).toBe('extra-small');
    await settings.set('text_size', 'accessibility-extra-extra-extra-large');
    expect(await settings.get('text_size')).toBe('accessibility-extra-extra-extra-large');
  });

  it('is refused with what it reads when a phone does not take it, as its accessibility sizes may not', async () => {
    const asked: string[][] = [];
    const ctl = {
      udid: '00008110-000000000000001E',
      json: (args: string[]) => {
        asked.push(args);
        return Promise.resolve({ result: { textSize: 'Extra Extra Extra Large' } });
      },
    } as unknown as Devicectl;
    const settings = new PhoneSettings(ctl);
    await expect(settings.set('text_size', '1.3')).rejects.toThrow('text_size on iOS is a size');
    expect(asked).toEqual([]);
    const e = await refusal(settings.set('text_size', 'accessibility-large'));
    expect([e.code, e.message]).toEqual([
      'UNSUPPORTED',
      'asked for text_size accessibility-large and it reads extra-extra-extra-large',
    ]);
  });
});

describe("an iPhone's screen reader and colour filter", () => {
  /** A phone as `devicectl` answered on iOS 27.2: VoiceOver as `enabled`, a filter's sight under `filterType`. */
  const phone = () => {
    const asked: string[][] = [];
    const state = { voiceover: false, filter: { enabled: false } as Record<string, unknown> };
    const ctl = {
      udid: '00008110-000000000000001E',
      json: (args: string[]) => {
        asked.push(args);
        const [, verb, what] = args;
        if (verb === 'settings' && what === 'voiceover')
          state.voiceover = args.includes('--enable');
        if (verb === 'settings' && what === 'appearance') {
          const type = args[args.indexOf('--color-filter-type') + 1] ?? '';
          state.filter = args.includes('on')
            ? {
                enabled: true,
                filterType: { name: `${type.charAt(0).toUpperCase()}${type.slice(1)}` },
                intensity: 0.5,
              }
            : { enabled: false };
        }
        return Promise.resolve({
          result:
            what === 'voiceover'
              ? { enabled: state.voiceover, operation: 'query' }
              : { colorFilter: state.filter, textSize: 'Large' },
        });
      },
    } as unknown as Devicectl;
    return { asked, state, settings: new PhoneSettings(ctl) };
  };

  it('sets VoiceOver by devicectl, watches it hold, and reads it back, on and off', async () => {
    vi.useFakeTimers();
    try {
      const { asked, settings } = phone();
      expect(await settings.get('voiceover')).toBe('off');
      const turning = settings.set('voiceover', 'on');
      await vi.advanceTimersByTimeAsync(3_000);
      await turning;
      expect(await settings.get('voiceover')).toBe('on');
      await settings.set('voiceover', 'off');
      expect(await settings.get('voiceover')).toBe('off');
      expect(asked.map((a) => a.slice(0, 3).concat(a.slice(5)).join(' '))).toEqual([
        'device info voiceover',
        'device settings voiceover --enable',
        // watched for as long as iOS 27.2 took to turn it off by itself
        'device info voiceover',
        'device info voiceover',
        'device info voiceover',
        // the read back
        'device info voiceover',
        'device settings voiceover --disable',
        'device info voiceover',
      ]);
      await expect(settings.set('voiceover', 'loud')).rejects.toThrow('on or off, not loud');
    } finally {
      vi.useRealTimers();
    }
  });

  it('refuses VoiceOver that goes off again by itself within the watch', async () => {
    vi.useFakeTimers();
    try {
      const { settings, state } = phone();
      const turning = settings.set('voiceover', 'on');
      const refused = expect(turning).rejects.toThrow('VoiceOver went off again by itself');
      await vi.advanceTimersByTimeAsync(500);
      state.voiceover = false;
      await vi.advanceTimersByTimeAsync(1_000);
      await refused;
    } finally {
      vi.useRealTimers();
    }
  });

  it('sets a colour filter by its sight, reads it as the phone names it, and turns it off for none', async () => {
    const { asked, settings } = phone();
    for (const filter of ['protanopia', 'grayscale', 'none'] as const) {
      await settings.set('color_filter', filter);
      expect(await settings.get('color_filter')).toBe(filter);
    }
    expect(asked.filter((a) => a[1] === 'settings').map((a) => a.slice(5).join(' '))).toEqual([
      '--color-filter on --color-filter-type protanopia',
      '--color-filter on --color-filter-type grayscale',
      '--color-filter off',
    ]);
    await expect(settings.set('color_filter', 'sepia')).rejects.toThrow('color_filter: none');
  });

  it("reads a filter by the name or the sight devicectl gives, an older one's `type` too", () => {
    expect(phoneFilter({ enabled: true, filterType: { name: 'Protanopia' } })).toBe('protanopia');
    expect(phoneFilter({ enabled: true, type: 'Grayscale' })).toBe('grayscale');
    expect(phoneFilter({ enabled: true, type: 'red-green' })).toBe('protanopia');
    expect(phoneFilter({ enabled: true, type: 'blue-yellow' })).toBe('tritanopia');
    expect(phoneFilter({ enabled: true, type: 'tint' })).toBe('filter tint');
    expect(phoneFilter({ enabled: false, filterType: { name: 'Protanopia' } })).toBe('none');
  });
});
