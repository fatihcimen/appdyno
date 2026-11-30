/**
 * Where the plain state of a saved passcode is kept: one folder for this user (`passcodeDir`), whatever
 * `APPDYNO_STATE_DIR` or XDG's variables say, as the system's store is one for this user too. A count that moved with
 * the state folder would begin again at 0 in each, and one in a folder of caches goes with them. A file that imports
 * nothing: a test run's setup sets it, and loads no module a test then mocks the files of.
 */
let folder: string | undefined;

/** The folder a test keeps the plain state in, in place of this user's own; the one it was kept in, to put back. */
export function keepPasscodeStateIn(dir: string | undefined) {
  const was = folder;
  folder = dir;
  return was;
}

/** The folder a test set, if one did. */
export const passcodeStateIn = () => folder;
