import { statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { harLog } from './network-har.js';
import type { Policy } from './policy.js';
import { ToolError } from './tool.js';
import { inside, writeNew } from './writes.js';

/** Where a HAR named with no folder is written, under the folder this server runs in: one line keeps it out of git. */
export const HAR_DIR = 'appdyno-network';

/** Where a save goes and whether it may replace what is there, as a call asks. */
export type Save = { save?: string | undefined; overwrite?: boolean | undefined };

/** Whether two paths lead to one file, by a link or by a name in another case too. */
function sameFile(a: string, b: string) {
  const [x, y] = [a, b].map((p) => statSync(p, { throwIfNoEntry: false }));
  return !!x && !!y && x.ino === y.ino && x.dev === y.dev;
}

/** The file a save writes; refused where that is `from`, the HAR it reads, with `overwrite` too. */
export function savePath(policy: Policy, save: string, from?: string) {
  const name = /\.har$/i.test(save) ? save : `${save}.har`;
  const to = inside(policy, isAbsolute(name) ? name : join(HAR_DIR, name));
  if (from !== undefined && sameFile(to, from))
    throw new ToolError(
      `${to} is the file being read: a save never writes over it`,
      'INVALID_ARGUMENT',
      'give save another name',
    );
  return to;
}

type Written = { response: { content: { text?: string } } };

/** Writes requests as a HAR file, and what an answer says of it; `left`: how many lost a body that is no text. */
export function saveHar(to: string, entries: Written[], overwrite: boolean | undefined, left = 0) {
  const n = entries.length;
  const bodies = entries.filter((e) => e.response.content.text).length;
  const file = writeNew(to, textOf(entries), overwrite);
  // cleaned of what names a credential, and still what a server said of a person
  return [
    `saved ${n} request${n === 1 ? '' : 's'} as HAR 1.2 in ${file}`,
    ...(bodies > 0
      ? [`it holds ${bodies} response ${bodies === 1 ? 'body' : 'bodies'}: keep it out of git`]
      : []),
    ...(left > 0
      ? [`${left} response ${left === 1 ? 'body is' : 'bodies are'} no text and left out`]
      : []),
  ].join('; ');
}

/** A HAR's text: one past what a string holds is refused, as no part of it is a file to open. */
function textOf(entries: Written[]) {
  try {
    return JSON.stringify(harLog(entries));
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    throw new ToolError(
      `${entries.length} requests are too much for one HAR file`,
      'INVALID_ARGUMENT',
      'contains, method, status, after or id saves a part of them',
    );
  }
}
