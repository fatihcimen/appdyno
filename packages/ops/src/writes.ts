import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, parse, relative, resolve } from 'node:path';
import { keptDir, passcodeDir, stateDir, asArgs } from '@appdyno/core';
import { byPerson, type Policy } from './policy.js';
import { ToolError } from './tool.js';

/** What exists of a path, a link at its end included: what lies past it has no link in it. */
const nearest = (p: string): string => {
  try {
    lstatSync(p);
    return p;
  } catch {
    return dirname(p) === p ? p : nearest(dirname(p));
  }
};

const real = (p: string) => {
  const at = nearest(p);
  try {
    return join(realpathSync(at), relative(at, p));
  } catch {
    return undefined;
  }
};

/**
 * The folder this server runs in, as a project's: a client that starts a server at the disk's root or in the home
 * folder gave it no project, and all of a disk or a home, with a shell's start files in it, is no folder to write in.
 */
function projectFolder() {
  const cwd = process.cwd();
  return cwd === parse(cwd).root || real(cwd) === real(homedir()) ? undefined : cwd;
}

type Folders = Pick<Policy, 'writeDirs' | 'locked'>;

/**
 * The state folder's folders for what tools make, as a call may name them: the rest of it is appdyno's own, as its
 * devices, its token, what it put back and a window's answers for the person.
 */
export const OUTPUT_FOLDERS = [
  'appdyno-perf',
  'appdyno-repro',
  'appdyno-test',
  'bug-reports',
  'exports',
  'measurements',
  'measures',
  'reports',
  'video',
];

const foldersOf = (policy: Folders, state: string[]) => [
  ...[projectFolder()].filter((f) => f !== undefined),
  ...state,
  ...(policy.writeDirs ?? []).map((d) => resolve(d)),
];

/**
 * The folders a tool call may write in: the project's, the state folder's for what tools make, and those the server
 * was started with.
 */
export const writeFolders = (policy: Folders) =>
  foldersOf(
    policy,
    OUTPUT_FOLDERS.map((f) => join(stateDir(), f)),
  );

/**
 * The path of a file or folder a client asked to have written, inside the folders this server writes in, and no other:
 * the client names the path, and the server's own command line sets the folders. A link that leads out is out. Every
 * tool that writes where its caller says comes through here, and with `itself` a project a tool builds, which may be
 * one of the folders. `byReal`: its real path alone decides, as a read's does, whatever link above it named it.
 */
export function inside(policy: Folders, path: string, itself = false, byReal = false) {
  const to = resolve(path);
  // a model that wrote the rest of the state folder would forge a device, a token or a person's answer in a window,
  // whichever folder it came by; a Mac's disk takes a name in any case, so the names are compared in one
  const within = (p: string | undefined, root: string | undefined) => {
    const r =
      p !== undefined && root !== undefined ? relative(root.toLowerCase(), p.toLowerCase()) : '..';
    return !r.startsWith('..') && !isAbsolute(r);
  };
  const own = (p: string | undefined, state: string | undefined) =>
    within(p, state) && !OUTPUT_FOLDERS.some((f) => state && within(p, join(state, f)));
  // a count a tool could write is one it could set back to 0, and a pairing it read reaches the phone, whichever folder
  // the server was started with
  const keptBy = (p: string | undefined) =>
    within(p, passcodeDir())
      ? `${to} is where appdyno counts a saved passcode's wrong tries: no tool writes there`
      : within(p, keptDir())
        ? `${to} is where appdyno keeps its pairings with phones: no tool reads or writes there`
        : undefined;
  const kept = keptBy(to) ?? keptBy(real(to));
  if (kept) throw new ToolError(kept, 'POLICY_DENIED');
  if (own(to, stateDir()) || own(real(to), real(stateDir())))
    throw new ToolError(
      `${to} is in appdyno's own state folder, where a tool reads and writes only in ${OUTPUT_FOLDERS.join(', ')}`,
      'POLICY_DENIED',
    );
  const roots = writeFolders(policy);
  const under = (p: string | undefined, root: string | undefined) => {
    const r = p !== undefined && root !== undefined ? relative(root, p) : '..';
    return (itself || r !== '') && !r.startsWith('..') && !isAbsolute(r);
  };
  if (roots.some((root) => under(real(to), real(root)) && (byReal || under(to, root)))) return to;
  if (roots.some((root) => real(root) !== undefined && real(root) === real(to)))
    throw new ToolError(
      `${to} is the folder itself this server writes in`,
      'POLICY_DENIED',
      `give a name inside it, as ${join(to, 'shots')}`,
    );
  throw new ToolError(
    `${to} is outside the folders this server reads and writes in`,
    'POLICY_DENIED',
    `give a path inside ${foldersOf(policy, [join(stateDir(), `{${OUTPUT_FOLDERS.join(',')}}`)]).join(' or ')}; ${
      policy.locked
        ? 'a locked server takes no other: put the file there'
        : byPerson('by starting it with --allow-write and that folder (APPDYNO_ALLOW_WRITE)')
    }`,
  );
}

/**
 * The real path of a file or folder a tool reads where its caller says: in the folders it writes in, as `inside` has
 * them, links followed, or in `also`, folders its caller keeps for it, each by its real path too. A client names the
 * path, and what is read goes to a device, an app or an answer: no other file of this Mac, and none of appdyno's own.
 */
export function readInside(policy: Folders, name: string, also?: string | string[]) {
  const given = resolve(name);
  const kept = (dir: string) => {
    const r = existsSync(dir) ? relative(realpathSync(dir), real(given) ?? given) : '..';
    return !r.startsWith('..') && !isAbsolute(r);
  };
  // refused before it is looked for, so that a refusal says nothing of what is there outside
  if (![also ?? []].flat().some(kept)) inside(policy, given, true, true);
  if (!existsSync(given)) throw new ToolError(`${given}: no such file or folder`, 'NOT_FOUND');
  return realpathSync(given);
}

/** A file's text where a tool reads (`readInside`): its real path is checked before a byte of it is read. */
export const textInside = (policy: Folders, name: string) =>
  readFileSync(readInside(policy, name), 'utf8');

/**
 * `policy` as a person's own command or program has it: a path they name is read where it is, the disk's root being one
 * of its folders, as a command line's `--allow-write` has it. A client's call keeps to the folders its server was given.
 */
export const ownReach = <P extends Folders>(policy: P): P => ({
  ...policy,
  writeDirs: [...(policy.writeDirs ?? []), parse(process.cwd()).root],
});

/** A file and its folders: what is there stays unless `overwrite`. */
export function writeNew(path: string, text: string, overwrite: boolean | undefined) {
  try {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text, { flag: overwrite ? 'w' : 'wx' });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST')
      throw new ToolError(
        `${path} exists: ${asArgs({ overwrite: true })} replaces it`,
        'INVALID_ARGUMENT',
      );
    throw new ToolError(`cannot write ${path}: ${(e as Error).message}`, 'INVALID_ARGUMENT');
  }
  return path;
}

export const writeInside = (
  policy: Folders,
  path: string,
  text: string,
  overwrite: boolean | undefined,
) => writeNew(inside(policy, path), text, overwrite);
