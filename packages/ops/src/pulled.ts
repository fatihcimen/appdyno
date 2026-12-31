import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from 'node:fs';
import { dirname, join, parse, relative, sep } from 'node:path';
import { stateDir } from '@appdyno/core';
import type { Policy } from './policy.js';
import { ToolError } from './tool.js';
import { inside, OUTPUT_FOLDERS, writeFolders } from './writes.js';

/** appdyno's own folders of a project, whose sources it builds; `ios` and `mac` themselves hold them. */
const OWN_FOLDERS = ['ios/SimHelper', 'ios/Appdyno.xcodeproj', 'mac'];

/** A folder a build of the project runs or compiles from, which may not be there yet. */
const BUILD_READS =
  /^(node_modules|pods|carthage|vendor|scripts?|fastlane|ci_scripts|buildsrc|gradle|packages|sources|.+\.(xcodeproj|xcworkspace|xcframework|framework|swiftpm))$/;

/**
 * Whether a tool reads what `to` holds as the project's own: a folder whose name starts with a dot, as `.appdyno`, whose
 * `test.json` names commands a run carries out, or one of appdyno's sources, by its path in the write folder it is in.
 * An app writes its data, so a copy of it there would be the app's word taken for the project's.
 */
function readAsOwn(policy: Policy, to: string) {
  const root = writeFolders(policy)
    .filter((f) => !relative(f, to).startsWith('..'))
    .sort((a, b) => b.length - a.length)[0];
  // a Mac's disk takes a name in any case
  const at = relative(root ?? parse(to).root, to).toLowerCase();
  return (
    at.split(sep).some((name) => name.startsWith('.') || BUILD_READS.test(name)) ||
    OWN_FOLDERS.map((f) => f.toLowerCase()).some(
      (f) => at === f || at.startsWith(`${f}/`) || f.startsWith(`${at}/`),
    )
  );
}

/** App data can hold secrets, and a copy must not land among a person's files: a new or empty folder, for this user alone. */
export function emptyFolder(policy: Policy, path: string | undefined) {
  if (!path) throw new ToolError('pull needs path', 'INVALID_ARGUMENT');
  const to = inside(policy, path);
  if (readAsOwn(policy, to))
    throw new ToolError(
      `${to}: a copy of an app's data goes in no folder whose name starts with a dot, nor in ${OWN_FOLDERS.join(', ')} or one a build reads, as scripts or Pods: tools take what is there as the project's own`,
      'POLICY_DENIED',
      'give a folder of another name',
    );
  if (existsSync(to) && (!statSync(to).isDirectory() || readdirSync(to).length > 0))
    throw new ToolError(`${to} must be a new or empty folder`, 'INVALID_ARGUMENT');
  mkdirSync(to, { recursive: true, mode: 0o700 });
  notePulled(to);
  return to;
}

/** The folders an app's data was put in, one a line, by what the disk calls each: a folder moved is the same one. */
const pulledFile = () => join(stateDir(), 'pulled-folders');

const idOf = (folder: string) => {
  const { dev, ino } = statSync(folder);
  return `${dev}:${ino}`;
};

/** Written before the data comes, so that a pull cut short is known too. */
function notePulled(folder: string) {
  mkdirSync(stateDir(), { recursive: true, mode: 0o700 });
  appendFileSync(pulledFile(), `${idOf(folder)}\n`, { mode: 0o600 });
}

/** `path`'s folders up to the disk's root, itself first. */
const above = (path: string): string[] =>
  dirname(path) === path ? [path] : [path, ...above(dirname(path))];

/**
 * Refuses `what` of a file or folder that an app on a device wrote, or that a tool made: nothing asks before a project
 * is built, and what a screen talked a model into copying here must not become what this Mac runs or trusts.
 */
export function refusePulled(path: string, what: string) {
  if (!existsSync(path)) return;
  const at = above(realpathSync(path));
  const pulled = existsSync(pulledFile())
    ? new Set(readFileSync(pulledFile(), 'utf8').split('\n'))
    : undefined;
  const made = OUTPUT_FOLDERS.map((f) => join(stateDir(), f)).filter((f) => existsSync(f));
  const from = at.some((f) => pulled?.has(idOf(f)))
    ? 'holds what an app on a device wrote'
    : at.some((f) => made.some((m) => realpathSync(m) === f))
      ? "is in appdyno's own folders for what its tools make"
      : undefined;
  if (from)
    throw new ToolError(
      `${path} ${from}: ${what}`,
      'POLICY_DENIED',
      "give the project's own, from a folder no tool wrote",
    );
}
