import { type MirrorFile, writeMirrorFile } from '@appdyno/ops';

/** How old the numbers in a mirror's file may be: `show_mirror stats` reads them there, and nothing else does. */
const NUMBERS_MS = 10_000;

/**
 * Writes a mirror's file: at once for what changed, a touch among it, and every 10 s for the numbers alone, which a
 * window tells each second for as long as it is open, over a picture that stands still too.
 */
export function stateFile() {
  let said: string | undefined;
  let at = 0;
  return (file: MirrorFile) => {
    const { stats, ...status } = file.status;
    const now = JSON.stringify([{ ...file, status }, stats !== undefined]);
    if (now === said && Date.now() - at < NUMBERS_MS) return;
    said = now;
    at = Date.now();
    writeMirrorFile(file);
  };
}
