import { existsSync, mkdirSync, readdirSync, renameSync, rmdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { keptDir, safeName, stateDir } from '@appdyno/core';

/**
 * Which phones this Mac has paired for Wi-Fi: files, and no word with any phone, as a list reads it often and a build
 * with no phone stream still builds.
 */
const FOLDER = 'wifi-pairing';
const JSON_FILE = /\.json$/;
const moved = new Set<string>();

/**
 * Where the pairings are: kept, as one a cleaner of caches took would leave the phone holding a pairing this Mac lost,
 * and with the state where APPDYNO_STATE_DIR moves it, as a test or a run keeps its own. An older appdyno kept them with
 * the caches, so what is there is moved here once.
 */
function folder() {
  const to = process.env.APPDYNO_STATE_DIR ? join(stateDir(), FOLDER) : keptDir(FOLDER);
  const from = join(stateDir(), FOLDER);
  if (from === to || moved.has(from)) return to;
  moved.add(from);
  let names: string[];
  try {
    names = readdirSync(from);
  } catch {
    return to;
  }
  mkdirSync(to, { recursive: true, mode: 0o700 });
  // nothing is lost: a file that cannot move, or would take the place of one, stays where it was, and so does its folder
  for (const name of names) {
    try {
      if (!existsSync(join(to, name))) renameSync(join(from, name), join(to, name));
    } catch {
      // stays
    }
  }
  try {
    rmdirSync(from);
  } catch {
    // something stayed
  }
  return to;
}

export const identityFile = (udid: string) => join(folder(), `${safeName(udid)}.json`);

export function pairedPhones() {
  try {
    return readdirSync(folder())
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.replace(JSON_FILE, ''));
  } catch {
    return [];
  }
}

/** This Mac forgets the phone. The phone keeps its half until a person clears it there. */
export const forgetPhone = (udid: string) => rmSync(identityFile(udid), { force: true });
