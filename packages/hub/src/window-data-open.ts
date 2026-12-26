import { rmSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A folder of its own in `folder` for each file opened, as one opened before it may come later. Only that of the file
 * asked for last stays, for the window to read a picture from.
 */
export function openedIn(folder: string) {
  let last = 0;
  let kept: string | undefined;
  return async <T>(open: (at: string) => Promise<T>) => {
    const mine = ++last;
    const at = join(folder, `open-${mine}`);
    try {
      return await open(at);
    } finally {
      const gone = mine === last ? kept : at;
      if (gone) rmSync(gone, { recursive: true, force: true });
      if (mine === last) kept = at;
    }
  };
}
