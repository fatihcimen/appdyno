import { LOSSES, speedNamed, throttleOf } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';

/** Android's own cap on what the device takes in, from Android 13: a download speed and nothing else. */
const INGRESS = 'ingress_rate_limit_bytes_per_second';
const INGRESS_SDK = 33;
/** A speed by the console's name for it, where the name of an app's throttle is another. */
const CONSOLE_NAMES: Record<string, string> = { slow: 'edge', '3g': 'umts' };
export const CAP_SAYS = 'a download cap alone: no delay, and uploads go at full speed';
/** What an emulator's console reaches, which an answer of its speed says: emulator 37.2 slowed the mobile network far below the speed it names. */
export const CONSOLE_SAYS =
  "by the emulator's console, which slows its mobile network alone: from emulator 36.5 its Wi-Fi goes by netsim";

/**
 * A slow network: from Android 13 a cap on the device's downloads, on a phone and an emulator alike, at a speed's
 * download by its name (`slow` is EDGE's, 236.8 kbit/s) or at a number of bytes a second; below it an emulator's
 * console shapes both ways by the name, with a delay for `slow`. The cap stays through a reboot. An emulator's console
 * slows its mobile network alone: from emulator 36.5 its Wi-Fi goes by netsim, and an app on Wi-Fi downloaded at full
 * speed under the console's EDGE (1 MB in 0.7 s, emulator 37.2, API 37). Neither loses a request, so a name that does
 * is refused.
 */
export class AndroidShaping {
  private sdk: number | undefined;

  constructor(
    private readonly serial: string,
    private readonly sh: (command: string) => Promise<string>,
    private readonly emu: (what: string, ...words: string[]) => Promise<string>,
  ) {}

  private get emulator() {
    return this.serial.startsWith('emulator-');
  }

  private async capped() {
    this.sdk ??= Number((await this.sh('getprop ro.build.version.sdk')).trim());
    return this.sdk >= INGRESS_SDK;
  }

  private noShaping() {
    return new DeviceError(
      'UNSUPPORTED',
      `this phone has Android below 13: it has no network shaping, which only an emulator's console and a cap of Android 13's give`,
    );
  }

  /** `full (-1)`: no cap, by a value the device holds (Developer options write -1), which goes back as it. */
  async get() {
    let full = 'full';
    if (await this.capped()) {
      const cap = (await this.sh(`settings get global ${INGRESS}`)).trim();
      if (/^\d+$/.test(cap) && cap !== '0') return cap;
      if (/^-?\d+$/.test(cap)) full = `full (${cap})`;
    } else if (!this.emulator) throw this.noShaping();
    if (!this.emulator) return full;
    const status = await this.emu('network shaping', 'network', 'status');
    // shortcut: any shaping of the console reads as slow, a speed by its name (gsm) too; read its numbers when one is needed
    return /download speed:\s+0 bits/.test(status) && /maximum latency:\s+0 ms/.test(status)
      ? full
      : 'slow';
  }

  /** What the answer says of it, where it is only a cap. */
  async set(value: string): Promise<string | undefined> {
    const held = /^full \((-?\d+)\)$/.exec(value)?.[1];
    const word = value.trim().toLowerCase();
    if (word === 'offline' || Object.hasOwn(LOSSES, word))
      throw new DeviceError(
        'UNSUPPORTED',
        `network ${word}: Android's cap and an emulator's console slow a network, and lose no request`,
        word === 'offline'
          ? "airplane on takes the whole device off the network, and an app's own throttle one app"
          : `an app's own throttle makes ${word} for that app, by the probe or appdyno's proxy`,
      );
    const capped = await this.capped();
    const speed = speedNamed(word);
    const bytes = held
      ? 'full'
      : speed && (capped || !this.emulator)
        ? String(throttleOf(speed)?.down)
        : (CONSOLE_NAMES[word] ?? word);
    if (/^\d+$/.test(bytes)) {
      if (!capped) throw this.noShaping();
      await this.sh(`settings put global ${INGRESS} ${bytes}`);
      return `${CAP_SAYS}, at ${Math.round(Number(bytes) / 1000)} kB/s`;
    }
    if (bytes === 'full' && capped)
      await this.sh(
        held ? `settings put global ${INGRESS} ${held}` : `settings delete global ${INGRESS}`,
      );
    if (!this.emulator) {
      if (bytes === 'full') return;
      throw new DeviceError(
        'INVALID_ARGUMENT',
        `network on a phone: full, slow, a speed's name or bytes a second, not ${value}`,
      );
    }
    if (!/^\w+$/.test(bytes))
      throw new DeviceError(
        'INVALID_ARGUMENT',
        `network: full, slow or a speed's name, not ${value}`,
      );
    await this.emu('network shaping', 'network', 'speed', bytes);
    await this.emu(
      'network shaping',
      'network',
      'delay',
      // one word: the console takes `40 100` as 40 alone
      word === 'slow' ? '40:100' : 'none',
    );
    return bytes === 'full' ? undefined : CONSOLE_SAYS;
  }
}
