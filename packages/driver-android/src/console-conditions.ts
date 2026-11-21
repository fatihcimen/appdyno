import { DeviceError } from '@appdyno/protocol';

/** The emulator's console, its refusals already raised; `what` names it in one. */
type Console = (what: string, ...words: string[]) => Promise<string>;

/** A battery's state as `power status` takes it, by what `power display` says. */
const STATUSES = ['charging', 'discharging', 'not-charging', 'full', 'unknown'];
const HEALTHS = ['good', 'overheat', 'dead', 'overvoltage', 'failure', 'unknown'];
/** A charger by the word a person uses, each with the state a battery takes with it. */
const CHARGERS: Record<string, [ac: string, status: string]> = {
  plugged: ['on', 'charging'],
  unplugged: ['off', 'discharging'],
};
const BATTERY_WORDS = `a level 0 to 100, ${Object.keys(CHARGERS).join(', ')}, ${STATUSES.slice(0, -1).join(', ')}, ${HEALTHS.slice(0, -1).join(', ')}, absent or present`;

/**
 * An emulator's battery by its console, the one place each of its values is written: the level, the charger, the state,
 * the health and whether it is there, which the system reads as a phone's own. `dumpsys battery set` would hold the
 * system to its own values over the console's until a reset (seen on API 37: the charger stayed plugged), so nothing
 * here goes by it. Read as `100, plugged, charging, good, present`, and put back by the same five words.
 */
export class EmulatorBattery {
  constructor(private readonly emu: Console) {}

  async get() {
    const said = await this.emu('the battery', 'power', 'display');
    const of = (key: string) =>
      new RegExp(`^${key}: (.*)$`, 'mi').exec(said)?.[1]?.trim().toLowerCase().replace(/ /g, '-');
    return [
      of('capacity'),
      of('AC') === 'online' ? 'plugged' : 'unplugged',
      of('status'),
      of('health'),
      of('present') === 'true' ? 'present' : 'absent',
    ].join(', ');
  }

  async set(value: string): Promise<undefined> {
    const words = value.split(/,\s*/);
    // as get reads it, every value at once, each by its place: `unknown` is a state's and a health's
    if (words.length === 5) {
      const [level = '', charger = '', status = '', health = '', there = ''] = words;
      return this.write([
        ['capacity', this.level(level)],
        ['ac', charger === 'plugged' ? 'on' : 'off'],
        ['status', this.one(status, STATUSES)],
        ['health', this.one(health, HEALTHS)],
        ['present', there === 'absent' ? 'false' : 'true'],
      ]);
    }
    const [word = ''] = words;
    const charger = CHARGERS[word];
    if (/^\d+$/.test(word)) return this.write([['capacity', this.level(word)]]);
    if (charger)
      return this.write([
        ['ac', charger[0]],
        ['status', charger[1]],
      ]);
    if (STATUSES.slice(0, -1).includes(word)) return this.write([['status', word]]);
    if (HEALTHS.slice(0, -1).includes(word)) return this.write([['health', word]]);
    if (word === 'absent' || word === 'present')
      return this.write([['present', String(word === 'present')]]);
    throw new DeviceError('INVALID_ARGUMENT', `battery: ${BATTERY_WORDS}, not ${value}`);
  }

  private level(word: string) {
    if (!/^\d{1,3}$/.test(word) || Number(word) > 100)
      throw new DeviceError('INVALID_ARGUMENT', `battery: a level 0 to 100, not ${word}`);
    return word;
  }

  private one(word: string, of: string[]) {
    if (!of.includes(word))
      throw new DeviceError('INVALID_ARGUMENT', `battery: ${of.join(', ')}, not ${word}`);
    return word;
  }

  private async write(values: [string, string][]): Promise<undefined> {
    for (const [key, v] of values) await this.emu('the battery', 'power', key, v);
    return undefined;
  }
}

/**
 * The sensors an emulator's console sets that nothing else moves: not its motion sensors, which turning it moves, and
 * not a hinge's angle, which is its fold's.
 */
const SENSORS = [
  'light',
  'proximity',
  'pressure',
  'humidity',
  'temperature',
  'magnetic-field',
  'heart-rate',
];

const OWN_SENSORS = "a phone's sensors are its own: only an emulator's console sets them";

/**
 * An emulator's sensors by its console, those its profile has on: read as `light 0, proximity 1, …`, and set one at a
 * time, `light 250`, or all at once, as a read gives them back.
 */
export class EmulatorSensors {
  constructor(
    private readonly emu: Console,
    private readonly serial: string,
  ) {}

  /** The sensors this emulator has on, as `set` takes their names; a phone's are refused before it is asked. */
  async names() {
    if (!this.serial.startsWith('emulator-')) throw new DeviceError('UNSUPPORTED', OWN_SENSORS);
    const said = await this.emu('its sensors', 'sensor', 'status');
    return SENSORS.filter((s) => new RegExp(`^${s}: enabled`, 'm').test(said));
  }

  /** Each sensor it has on, by its name, with its value as the console prints it. */
  private async values() {
    const values = new Map<string, string>();
    for (const name of await this.names()) {
      const said = await this.emu('its sensors', 'sensor', 'get', name);
      values.set(name, /= (\S+)/.exec(said)?.[1] ?? '?');
    }
    return values;
  }

  async get() {
    return [...(await this.values())].map(([name, v]) => `${name} ${v}`).join(', ');
  }

  /**
   * One sensor, or every one as get read them, each written only where it reads otherwise now: a value the console
   * holds and an app has not been sent (a temperature the fixture read as no value at all) is not sent again.
   */
  async set(value: string) {
    const now = await this.values();
    const names = [...now.keys()];
    const pairs = value.split(/,\s*/).map((p) => p.trim().split(/\s+/));
    for (const [name = '', v = '', ...rest] of pairs)
      if (!names.includes(name) || !/^-?\d+(\.\d+)?(:-?\d+(\.\d+)?){0,2}$/.test(v) || rest.length)
        throw new DeviceError(
          'INVALID_ARGUMENT',
          `sensor: a name and its value, as light 250, of ${names.join(', ')}; not ${value}`,
        );
    for (const [name = '', v = ''] of pairs)
      if (now.get(name) !== v) await this.emu('its sensors', 'sensor', 'set', name, v);
    return undefined;
  }
}
