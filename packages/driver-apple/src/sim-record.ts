import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { DeviceRecord } from '@appdyno/core';
import { assertUdid } from './simctl.js';

/** An entry a file, `<name>.json`: a name is a condition's, of letters and `_`. */
const NAME = /^[a-z_]+$/;

/**
 * A simulator's record of what this tool changed on it, in its own data folder on this Mac: what its settings are kept
 * in, which its boots keep and an erase clears with them. Written only where that folder is, and gone with its last entry.
 */
export class SimRecord implements DeviceRecord {
  constructor(
    private readonly udid: string,
    private readonly devices = join(homedir(), 'Library/Developer/CoreSimulator/Devices'),
  ) {}

  private get data() {
    return join(this.devices, assertUdid(this.udid), 'data');
  }

  private get dir() {
    return join(this.data, 'Library/appdyno.conditions');
  }

  async read() {
    const dir = this.dir;
    const names = await readdir(dir).catch(() => []);
    const entries = await Promise.all(
      names.flatMap((file) => {
        const name = file.replace(/\.json$/, '');
        return file.endsWith('.json') && NAME.test(name)
          ? [readFile(join(dir, file), 'utf8').then((text) => [name, text] as const)]
          : [];
      }),
    );
    return Object.fromEntries(entries);
  }

  async write(name: string, entry: string | undefined) {
    if (!NAME.test(name) || !existsSync(this.data)) return;
    const file = join(this.dir, `${name}.json`);
    if (entry !== undefined) {
      await mkdir(this.dir, { recursive: true });
      await writeFile(file, entry);
      return;
    }
    await rm(file, { force: true });
    // only where it is empty
    await rmdir(this.dir).catch(() => undefined);
  }
}
