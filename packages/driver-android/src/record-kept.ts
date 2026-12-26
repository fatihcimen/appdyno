import type { DeviceRecord } from '@appdyno/core';
import { shq, type Adb } from './adb.js';

/**
 * Where a device keeps the record of what this tool changed on it: on its data partition, which a reboot keeps and a wipe
 * clears with the settings themselves. Apart from the agent's folder, which a phone's agent takes away as it leaves: a
 * change not put back stays written down, and the folder goes with its last entry.
 */
export const KEPT_DIR = '/data/local/tmp/appdyno.conditions';

/** An entry a file, `<name>.json`, of one line each: a name is a condition's, of letters and `_`. */
const NAME = /^[a-z_]+$/;
const LINE = /^([a-z_]+)\.json (.*)$/;

/** An entry waiting to be taken off: what its wait ends with. */
type Settling = { gone: Promise<void> };

/** How long the system may take to write a setting to its disk, which it does up to 2 s after the change. */
const ON_ITS_DISK = () => new Promise<void>((r) => setTimeout(r, 3_000));
/** How long a take-off waits for a device that does not answer: a session's end waits for it. */
const TAKE_OFF_MS = 5_000;

export class AndroidRecord implements DeviceRecord {
  /** Each entry taken off once the setting put back would be on the device's disk, by its name. */
  private readonly settling = new Map<string, Settling>();
  /** Each entry as this process last read or wrote it: one another process wrote since is not taken off. */
  private readonly known = new Map<string, string>();

  constructor(
    private readonly adb: Pick<Adb, 'exec' | 'execIn'>,
    private readonly serial: string,
    private readonly dir = KEPT_DIR,
    /** Once a setting put back would be on the device's disk: a test's own, that waits no real time. */
    private readonly onDisk: () => Promise<void> = ON_ITS_DISK,
  ) {}

  async read() {
    const out = await this.adb.exec(
      this.serial,
      `cd ${this.dir} 2>/dev/null || exit 0; for f in *.json; do [ -f "$f" ] && printf '%s %s\\n' "$f" "$(cat "$f")"; done; true`,
    );
    const entries = Object.fromEntries(
      out.split('\n').flatMap((line) => {
        const m = LINE.exec(line.trim());
        return m?.[1] && m[2] ? [[m[1], m[2]]] : [];
      }),
    );
    for (const [name, entry] of Object.entries(entries)) this.known.set(name, entry);
    return entries;
  }

  /**
   * An entry written, or taken off: at once, or with `settle` once the setting put back is on the device's disk, which
   * the system writes up to 2 s after the change. An emulator killed sooner boots with the old value, and finds its entry
   * with it. The wait is this process's, not the device's: a process that ends first leaves the entry, which the next
   * session takes off as the device no longer reads what was set.
   */
  async write(name: string, entry: string | undefined, settle = false) {
    if (!NAME.test(name)) return;
    // what comes now is the entry's last word: one waiting is not taken off after it
    this.settling.delete(name);
    if (entry !== undefined) {
      await this.adb.execIn(
        this.serial,
        `mkdir -p ${this.dir} && cat > ${this.dir}/${name}.json`,
        entry,
      );
      this.known.set(name, entry);
    } else if (settle) this.later(name);
    else await this.takeOff(name);
  }

  /** Once each entry waiting to be taken off is off: within 3 s and a take-off's 5 s, and at once where none waits. */
  async settled() {
    await Promise.all([...this.settling.values()].map((s) => s.gone));
  }

  private later(name: string) {
    const settling: Settling = {
      gone: this.onDisk().then(async () => {
        if (this.settling.get(name) !== settling) return;
        this.settling.delete(name);
        await this.takeOff(name).catch(() => undefined);
      }),
    };
    this.settling.set(name, settling);
  }

  /** The entry taken off, where it is still the one this process knows, and the folder with the last. */
  private async takeOff(name: string) {
    const file = `${this.dir}/${name}.json`;
    const known = this.known.get(name);
    this.known.delete(name);
    const same = known === undefined ? '' : `[ "$(cat ${file} 2>/dev/null)" = ${shq(known)} ] && `;
    await this.adb.exec(this.serial, `${same}rm -f ${file}; rmdir ${this.dir} 2>/dev/null; true`, {
      timeoutMs: TAKE_OFF_MS,
    });
  }
}
