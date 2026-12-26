import { basename, dirname, extname, join } from 'node:path';
import { run } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import type { Simctl } from './simctl.js';

/** Photos' own rows of what its library holds, those in its trash aside. */
const PHOTOS_HELD = 'select count(*) from ZASSET where ZTRASHEDSTATE = 0';
/** Contacts' own rows of the people it holds. */
const CONTACTS_HELD = 'select count(*) from ABPerson';

/** What a simulator's Photos keeps of what was added. */
export const PHOTOS_KEEP = "a simulator's Photos has no delete: restore leaves them there";

/** And its Contacts: simctl takes one out only by erasing the whole simulator, which this tool never does. */
export const CONTACTS_KEEP =
  "a simulator's Contacts has no delete short of erasing the simulator, which this tool never does: restore leaves them there";

/** What may help a file Photos did not take: one of each of these went in on an iOS 26.5 simulator, which proves no other. */
const MEDIA_TAKEN =
  'another format may go in, as an H.264 video in an .mp4 or a .mov, or a .png or .jpg photo: convert the file, then add it again';

/** A Live Photo's still, beside the `.mov` of its name: simctl makes the two one Live Photo only when one call has both. */
const STILL = /\.(jpe?g|heic|heif)$/i;
const CONTACT = /\.vcf$/i;

/**
 * The files by the calls that add them: a Live Photo's still and its video together, each other file alone, as simctl
 * given several imports those it can and then ends on an exception that names none.
 */
export function addCalls(files: string[]) {
  const stem = (f: string) => join(dirname(f), basename(f, extname(f))).toLowerCase();
  const movies = new Map(files.filter((f) => /\.mov$/i.test(f)).map((f) => [stem(f), f] as const));
  const paired = new Set<string>();
  const calls: string[][] = [];
  for (const file of files) {
    if (paired.has(file)) continue;
    const movie = STILL.test(file) ? movies.get(stem(file)) : undefined;
    if (movie) paired.add(movie);
    calls.push(movie ? [file, movie] : [file]);
  }
  return calls;
}

/** What a library of the simulator's holds, by its own rows: none where they cannot be read, as its tables are its own. */
async function held(simctl: Simctl, udid: string, db: string, rows: string) {
  const home = (await simctl.exec(['getenv', udid, 'HOME'])).trim();
  const n = await run('sqlite3', ['-readonly', join(home, db), rows]).then(
    ({ stdout }) => Number(stdout.trim()),
    () => NaN,
  );
  return Number.isInteger(n) ? n : undefined;
}

/**
 * Photos, videos, Live Photos and contacts (vCards) into a simulator's libraries, by `simctl addmedia`, a call a file and
 * a Live Photo's two in one, so that a refusal names its file; what the libraries then hold, and that nothing takes
 * them out.
 */
export async function addSimulatorMedia(simctl: Simctl, udid: string, files: string[]) {
  const refused: string[] = [];
  let said = '';
  for (const call of addCalls(files))
    await simctl.exec(['addmedia', udid, ...call]).catch((e: unknown) => {
      // a simulator that is gone, a call that ran out of time: not the file's
      if (!(e instanceof DeviceError) || e.code !== 'INTERNAL') throw e;
      refused.push(...call);
      said = e.message;
    });
  if (refused.length > 0) {
    const added = files.length - refused.length;
    throw new DeviceError(
      'INVALID_ARGUMENT',
      [
        `the simulator's Photos could not import ${refused.join(', ')}${added > 0 ? `; the other ${added} of ${files.length} went in` : ''}`,
        said,
      ].join('\n'),
      MEDIA_TAKEN,
    );
  }
  const contacts = files.some((f) => CONTACT.test(f));
  const photos = files.some((f) => !CONTACT.test(f));
  const count = (db: string, rows: string) => held(simctl, udid, db, rows).catch(() => undefined);
  const [inPhotos, inContacts] = await Promise.all([
    photos ? count('Media/PhotoData/Photos.sqlite', PHOTOS_HELD) : undefined,
    contacts ? count('Library/AddressBook/AddressBook.sqlitedb', CONTACTS_HELD) : undefined,
  ]);
  return [
    ...(inPhotos === undefined ? [] : [`Photos holds ${inPhotos}`]),
    ...(inContacts === undefined ? [] : [`Contacts holds ${inContacts}`]),
    ...(photos ? [PHOTOS_KEEP] : []),
    ...(contacts ? [CONTACTS_KEEP] : []),
  ].join('; ');
}
