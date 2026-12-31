import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { parse, relative, sep } from 'node:path';
import type { Policy } from './policy.js';
import { ToolError } from './tool.js';
import { inside, writeFolders } from './writes.js';

/** appdyno's own folders of a project, whose sources it builds; `ios` and `mac` themselves hold them. */
const OWN_FOLDERS = ['ios/SimHelper', 'ios/Appdyno.xcodeproj', 'mac'];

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
    at.split(sep).some((name) => name.startsWith('.')) ||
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
      `${to}: a copy of an app's data goes in no folder whose name starts with a dot, nor in ${OWN_FOLDERS.join(', ')}, which tools read as the project's own`,
      'POLICY_DENIED',
      'give a folder of another name',
    );
  if (existsSync(to) && (!statSync(to).isDirectory() || readdirSync(to).length > 0))
    throw new ToolError(`${to} must be a new or empty folder`, 'INVALID_ARGUMENT');
  mkdirSync(to, { recursive: true, mode: 0o700 });
  return to;
}
