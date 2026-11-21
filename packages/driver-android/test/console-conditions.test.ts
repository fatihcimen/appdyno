import { describe, expect, it } from 'vitest';
import { EmulatorBattery, EmulatorSensors } from '../src/console-conditions.js';

/**
 * An emulator's console as API 37 on emulator 37.2 answered: `power display` and `sensor status|get|set` print what was
 * set, each `power` word sets its own. What it was asked is written down.
 */
function console37() {
  const power: Record<string, string> = {
    AC: 'online',
    status: 'Charging',
    health: 'Good',
    present: 'true',
    capacity: '100',
  };
  const sensors: Record<string, string> = {
    light: '0',
    proximity: '1',
    pressure: '1013.25',
    humidity: '0',
    temperature: '0',
    'magnetic-field': '0:9.88766:-47.7452',
  };
  const asked: string[] = [];
  const POWER: Record<string, string> = {
    ac: 'AC',
    capacity: 'capacity',
    health: 'health',
    present: 'present',
    status: 'status',
  };
  const emu = (_what: string, ...words: string[]) => {
    asked.push(words.join(' '));
    const [group, verb = '', a = '', b = ''] = words;
    if (group === 'power' && verb === 'display')
      return Promise.resolve(
        `${Object.entries(power)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\n')}\nOK`,
      );
    if (group === 'power') {
      const key = POWER[verb] ?? verb;
      power[key] =
        verb === 'ac'
          ? a === 'on'
            ? 'online'
            : 'offline'
          : verb === 'status'
            ? ({
                charging: 'Charging',
                discharging: 'Discharging',
                'not-charging': 'Not charging',
                full: 'Full',
                unknown: 'Unknown',
              }[a] ?? a)
            : verb === 'health'
              ? `${a.charAt(0).toUpperCase()}${a.slice(1)}`
              : a;
      return Promise.resolve('OK');
    }
    if (verb === 'status')
      return Promise.resolve(
        `acceleration: enabled.\n${Object.keys(sensors)
          .map((s) => `${s}: enabled.`)
          .join('\n')}\nhinge-angle0: enabled.\nheart-rate: disabled.\nOK`,
      );
    if (verb === 'get') return Promise.resolve(`${a} = ${sensors[a] ?? '?'}\nOK`);
    sensors[a] = b;
    return Promise.resolve('OK');
  };
  return { emu, asked, power, sensors };
}

describe("an emulator's battery, by its console alone", () => {
  it('reads every value it has, as set takes them back', async () => {
    const battery = new EmulatorBattery(console37().emu);
    expect(await battery.get()).toBe('100, plugged, charging, good, present');
  });

  it('unplugs with the state a battery takes, and puts both back by what it read', async () => {
    const c = console37();
    const battery = new EmulatorBattery(c.emu);
    const was = await battery.get();
    await battery.set('unplugged');
    await battery.set('15');
    await battery.set('overheat');
    expect(await battery.get()).toBe('15, unplugged, discharging, overheat, present');
    await battery.set(was);
    expect(await battery.get()).toBe(was);
    // one owner: nothing of it goes by dumpsys, which would hold the system to its own values
    expect(c.asked.every((a) => a.startsWith('power '))).toBe(true);
  });

  it('sets a state, a health and a presence alone, and refuses what it is not', async () => {
    const battery = new EmulatorBattery(console37().emu);
    await battery.set('not-charging');
    await battery.set('absent');
    expect(await battery.get()).toBe('100, plugged, not-charging, good, absent');
    await expect(battery.set('101')).rejects.toThrow('a level 0 to 100, not 101');
    await expect(battery.set('cold')).rejects.toThrow(
      /battery: a level 0 to 100, plugged, unplugged, .*not cold/,
    );
    // `unknown` is a state's and a health's: it is set only by its place in what get read
    await expect(battery.set('unknown')).rejects.toThrow('not unknown');
    await battery.set('100, plugged, unknown, unknown, present');
    expect(await battery.get()).toBe('100, plugged, unknown, unknown, present');
  });
});

describe("an emulator's sensors, by its console", () => {
  it("refuses a phone's, which are its own, before anything is asked of it", async () => {
    const c = console37();
    await expect(new EmulatorSensors(c.emu, 'R58M').get()).rejects.toThrow(
      "a phone's sensors are its own",
    );
    expect(c.asked).toEqual([]);
  });

  it('reads those its profile has on and nothing moves by itself: no motion sensor, no hinge', async () => {
    const sensors = new EmulatorSensors(console37().emu, 'emulator-5554');
    expect(await sensors.names()).toEqual([
      'light',
      'proximity',
      'pressure',
      'humidity',
      'temperature',
      'magnetic-field',
    ]);
    expect(await sensors.get()).toBe(
      'light 0, proximity 1, pressure 1013.25, humidity 0, temperature 0, magnetic-field 0:9.88766:-47.7452',
    );
  });

  it('sets one, and puts all back by what it read', async () => {
    const c = console37();
    const sensors = new EmulatorSensors(c.emu, 'emulator-5554');
    const was = await sensors.get();
    await sensors.set('light 250');
    await sensors.set('magnetic-field 10:20:-30');
    expect(await sensors.get()).toContain('light 250');
    const before = c.asked.length;
    await sensors.set(was);
    expect(await sensors.get()).toBe(was);
    expect(c.asked).toContain('sensor set light 250');
    // only what reads otherwise goes back: the rest an app was never sent again
    expect(c.asked.slice(before).filter((a) => a.startsWith('sensor set'))).toEqual([
      'sensor set light 0',
      'sensor set magnetic-field 0:9.88766:-47.7452',
    ]);
  });

  it('refuses a sensor its profile has off, a motion sensor or a hinge, by the names it has, and a value that is no number', async () => {
    const sensors = new EmulatorSensors(console37().emu, 'emulator-5554');
    for (const v of [
      'heart-rate 80',
      'acceleration 0:9:0',
      'hinge-angle0 90',
      'light bright',
      'light',
    ])
      await expect(sensors.set(v)).rejects.toThrow(
        /sensor: a name and its value, as light 250, of light, proximity/,
      );
  });
});
