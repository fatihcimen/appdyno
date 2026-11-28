import { readdirSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ToolError } from './tool.js';

/**
 * Refuses a copy of an app's data that holds a `.appdyno`, a link by that name too, and keeps none of it: a test run
 * of a folder above takes the nearest one for a project's own, and runs the commands its `test.json` names.
 */
export function refuseOwnInside(pkg: string, to: string) {
  let own: string | undefined;
  try {
    own = ownIn(to, to);
    if (!own) return;
  } catch {
    // what could not be looked through is not known to hold none
  }
  for (const f of readdirSync(to)) rmSync(join(to, f), { recursive: true, force: true });
  throw new ToolError(
    `${pkg}'s data ${own ? `holds ${own}` : 'could not be looked through for a .appdyno'}, which a test run reads as a project's own, with the commands it names: a copy of an app's data goes in no folder with one, and none of it is kept`,
    'POLICY_DENIED',
  );
}

/**
 * The first `.appdyno` under a folder, in any case as a Mac's disk takes a name, a link by that name too. Each entry is
 * looked at as its own kind, so a link is never followed: Node's recursive readdir goes into a linked folder.
 */
function ownIn(top: string, dir: string): string | undefined {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const at = join(dir, e.name);
    if (e.name.toLowerCase() === '.appdyno') return relative(top, at);
    const below = e.isDirectory() ? ownIn(top, at) : undefined;
    if (below) return below;
  }
  return undefined;
}
