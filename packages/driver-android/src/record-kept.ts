import type { DeviceRecord } from '@appdyno/core';
import { type Adb } from './adb.js';

/**
 * Where a device keeps the record of what this tool changed on it: on its data partition, which a reboot keeps and a wipe
 * clears with the settings themselves. Apart from the agent's folder, which a phone's agent takes away as it leaves: a
 * change not put back stays written down, and the folder goes with its last entry.
 */
export const KEPT_DIR = '/data/local/tmp/appdyno.conditions';

/** An entry a file, `<name>.json`, of one line each: a name is a condition's, of letters and `_`. */
const LINE = /^([a-z_]+)\.json (.*)$/;

/**
 * An entry taken off once the setting put back is on the device's disk, which the system writes up to 2 s after the
 * change: an emulator killed sooner boots with the old value, and finds its entry with it. On the device, so that this
 * process need not wait, and only where the entry is still the one taken off, as another may have come in its place.
 */
const takeOff = (dir: string, file: string, settleS: number) =>
  `[ -f ${file} ] || exit 0; o="$(cat ${file})" f=${file} setsid sh -c ` +
  `'sleep ${String(settleS)}; [ "$(cat "$f" 2>/dev/null)" = "$o" ] && rm -f "$f"; rmdir ${dir} 2>/dev/null' ` +
  '</dev/null >/dev/null 2>&1 &';

export class AndroidRecord implements DeviceRecord {
  constructor(
    private readonly adb: Pick<Adb, 'exec' | 'execIn'>,
    private readonly serial: string,
    private readonly dir = KEPT_DIR,
    /** How long the system may take to write a setting to its disk, in s. */
    private readonly settleS = 3,
  ) {}

  async read() {
    const out = await this.adb.exec(
      this.serial,
      `cd ${this.dir} 2>/dev/null || exit 0; for f in *.json; do [ -f "$f" ] && printf '%s %s\\n' "$f" "$(cat "$f")"; done; true`,
    );
    return Object.fromEntries(
      out.split('\n').flatMap((line) => {
        const m = LINE.exec(line.trim());
        return m?.[1] && m[2] ? [[m[1], m[2]]] : [];
      }),
    );
  }

  async write(name: string, entry: string | undefined, settle = false) {
    if (!/^[a-z_]+$/.test(name)) return;
    const file = `${this.dir}/${name}.json`;
    if (entry !== undefined)
      await this.adb.execIn(this.serial, `mkdir -p ${this.dir} && cat > ${file}`, entry);
    // one that put back no setting goes at once: kept a while, a session starting meanwhile would take it as left
    else if (!settle)
      await this.adb.exec(this.serial, `rm -f ${file}; rmdir ${this.dir} 2>/dev/null; true`);
    else await this.adb.exec(this.serial, takeOff(this.dir, file, this.settleS));
  }
}
