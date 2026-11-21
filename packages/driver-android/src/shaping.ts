import { DeviceError } from '@appdyno/protocol';

/** Android's own cap on what the device takes in, from Android 13: a download speed and nothing else. */
const INGRESS = 'ingress_rate_limit_bytes_per_second';
const INGRESS_SDK = 33;
/** An EDGE network's download, 236.8 kbit/s; emulator 37.2's console names 473.6 kbit/s both ways for its `edge`. */
const SLOW_BYTES = 29_600;
export const CAP_SAYS = 'a download cap alone: no delay, and uploads go at full speed';
/** What an emulator's console reaches, which an answer of its speed says: emulator 37.2 slowed the mobile network far below the speed it names. */
export const CONSOLE_SAYS =
  "by the emulator's console, which slows its mobile network alone: from emulator 36.5 its Wi-Fi goes by netsim";

/**
 * A slow network: from Android 13 a cap on the device's downloads, on a phone and an emulator alike, which a number of
 * bytes a second also sets; below it an emulator's console shapes both ways with a delay. The cap stays through a reboot.
 * An emulator's console slows its mobile network alone: from emulator 36.5 its Wi-Fi goes by netsim, and an app on Wi-Fi
 * downloaded at full speed under the console's EDGE (1 MB in 0.7 s, emulator 37.2, API 37).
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
    const capped = await this.capped();
    const bytes = held
      ? 'full'
      : value === 'slow' && (capped || !this.emulator)
        ? String(SLOW_BYTES)
        : value;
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
        `network on a phone: slow, full or bytes a second, not ${value}`,
      );
    }
    if (!/^\w+$/.test(bytes))
      throw new DeviceError(
        'INVALID_ARGUMENT',
        `network: slow, full or a speed name, not ${value}`,
      );
    await this.emu('network shaping', 'network', 'speed', bytes === 'slow' ? 'edge' : bytes);
    await this.emu(
      'network shaping',
      'network',
      'delay',
      // one word: the console takes `40 100` as 40 alone
      bytes === 'slow' ? '40:100' : 'none',
    );
    return bytes === 'full' ? undefined : CONSOLE_SAYS;
  }
}
