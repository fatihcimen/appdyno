import { must, sleep } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';

type Shell = (command: string) => Promise<string>;

/** Where Wi-Fi is going by `wifi_on`: 2 and 3 are its values while airplane mode holds it, 3 until that ends. */
const WIFI_GOING: Record<string, string> = { '0': 'off', '1': 'on', '2': 'on', '3': 'off' };

/** What asks for each radio, `enable` or `disable` after it. */
const RADIOS = {
  airplane: 'cmd connectivity airplane-mode',
  wifi: 'svc wifi',
  mobile_data: 'svc data',
} as const;
export type Radio = keyof typeof RADIOS;
export const isRadio = (name: string): name is Radio => name in RADIOS;

/** How long a radio has to read as asked: a change takes under a second on a calm emulator. */
const RADIO_MS = 10_000;
const READ_AGAIN_MS = 200;
/** `adb connect`, or wireless debugging: a device whose radio is also the way to it. */
export const OVER_ITS_NETWORK = /:\d+$|_adb-tls-connect/;

/** A device's radios: airplane mode and mobile data by the user's switch, Wi-Fi by the state of the radio. */
export class AndroidRadios {
  constructor(
    private readonly sh: Shell,
    private readonly serial: string,
  ) {}

  get(name: Radio) {
    // mobile data: what the user chose, not the connection: that goes in airplane mode, and a restore would keep it off
    return name === 'wifi'
      ? this.wifi()
      : this.switchOf(name === 'airplane' ? 'airplane_mode_on' : name, name);
  }

  /**
   * The state, once it has come to where `wifi_on` says it is going: that moves first, and a radio that airplane
   * mode's end is bringing back still reads off for a moment, which would be written down as the user's value.
   */
  private async wifi() {
    const end = Date.now() + RADIO_MS;
    for (;;) {
      const out = await this.sh(
        "settings get global wifi_on; settings get global airplane_mode_on; dumpsys wifi 2>/dev/null | grep -m1 '^Wi-Fi is'",
      );
      const [chosen = '', airplane] = out.split('\n').map((l) => l.trim());
      const state = /^Wi-Fi is (\w+)/m.exec(out)?.[1];
      if (!state) throw new DeviceError('UNSUPPORTED', `this device reads no Wi-Fi state: ${out}`);
      const now = { enabled: 'on', disabled: 'off' }[state] ?? state;
      const going = airplane === '0' && chosen === '3' ? 'on' : WIFI_GOING[chosen];
      if (!going || now === going || Date.now() >= end) return now;
      await sleep(READ_AGAIN_MS);
    }
  }

  private async switchOf(key: string, name: Radio) {
    const v = (await this.sh(`settings get global ${key}`)).trim();
    const read = { '1': 'on', '0': 'off' }[v];
    if (!read) throw new DeviceError('UNSUPPORTED', `this device has no ${name} switch: ${v}`);
    return read;
  }

  /**
   * Asks, then reads until it holds: a command says nothing when a phone's maker keeps it from working, so
   * only the reading says it was done.
   */
  async set(name: Radio, value: string) {
    if (value !== 'on' && value !== 'off')
      throw new DeviceError('INVALID_ARGUMENT', `${name}: on or off, not ${value}`);
    const cuts = name === 'airplane' ? value === 'on' : name === 'wifi' && value === 'off';
    if (cuts && OVER_ITS_NETWORK.test(this.serial))
      throw new DeviceError(
        'UNSUPPORTED',
        `${this.serial} is reached over its network: with ${name} ${value} nothing could reach it to put it back`,
      );
    // one that reads as asked is asked nothing: Wi-Fi turned off while airplane mode holds it off would lose its way
    // back as that ends, a change no reading shows, and so none that a restore puts back
    if ((await this.get(name)) === value) return;
    const said = await this.sh(`${RADIOS[name]} ${value === 'on' ? 'enable' : 'disable'}`);
    const end = Date.now() + RADIO_MS;
    let now = await this.get(name);
    while (now !== value && Date.now() < end) {
      await sleep(READ_AGAIN_MS);
      now = await this.get(name);
    }
    if (now !== value)
      throw new DeviceError(
        'UNSUPPORTED',
        `asked for ${name} ${value} and it still reads ${now} after ${RADIO_MS / 1000} s${said.trim() ? `: ${must(said.trim().split('\n')[0], 'a line')}` : ''}`,
      );
  }
}
