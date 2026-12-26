import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** The bytes a folder takes on its disk, by the blocks each file holds, as `du` counts them. */
export function sizeOf(dir: string): number {
  return readdirSync(dir, { withFileTypes: true }).reduce((all, f) => {
    const path = join(dir, f.name);
    if (f.isDirectory()) return all + sizeOf(path);
    return all + (f.isFile() ? statSync(path).blocks * 512 : 0);
  }, 0);
}
