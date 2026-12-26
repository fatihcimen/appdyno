import { PLATFORMS, type Only } from './format.js';
import { Options, type Cx } from './maestro-options.js';
import { NO_JAVASCRIPT, NoForm } from './maestro-words.js';
import { MARK, type Y } from './maestro-yaml.js';

const PLATFORM = /^maestro\.platform\s*===?\s*(['"])([a-z]+)\1$/i;
const ONE_WAY = new NoForm(
  'a flow takes one way, whatever the screen shows',
  'a start from cleared data, which shows the same screens each time, then the lines below kept or deleted; alert allow answers a prompt of the system',
);
const COMPARED = /^([A-Za-z_$][\w$]*)\s*(===?|!==?)\s*(['"])([^'"\\]*)\3$/;

/** What a condition in JavaScript comes to, where the platform or a constant decides it. */
function known(text: string, { values, free, book, say }: Cx): boolean | Only | undefined {
  const code = /^\s*\$\{([^}]*)\}\s*$/.exec(text)?.[1]?.trim() ?? text.trim();
  if (code === 'true' || code === 'false') return code === 'true';
  const on = code.split('||').map((part) => PLATFORM.exec(part.trim())?.[2]?.toLowerCase());
  if (on.every((p) => p !== undefined)) {
    const here = PLATFORMS.filter((p) => on.includes(p));
    if (here.length < 2) return here[0] ?? false;
    return here.length === PLATFORMS.length || undefined;
  }
  const [, name, sign, , value] = COMPARED.exec(code) ?? [];
  if (name === undefined || sign === undefined) return undefined;
  const held = values.get(name);
  if (held === undefined) free?.(name);
  if (typeof held !== 'string' || held.includes(MARK)) return undefined;
  const holds = (held === value) === sign.startsWith('=');
  if (book.defaulted.has(name))
    say(
      `its condition is told by the default of ${name}, "${held}": it ${holds ? 'holds' : 'never holds'} here`,
    );
  return holds;
}

/** Where a `when` can be told before a run: the platform it is for, or never; a look at the screen has no form. */
export function conditionOf(y: Y, cx: Cx): { by?: Only | 'never' | undefined; hole?: NoForm } {
  const o = new Options(y, cx);
  const named = o.text('platform')?.toLowerCase();
  let by: Only | 'never' | undefined =
    named === undefined ? undefined : (PLATFORMS.find((p) => p === named) ?? 'never');
  const code = o.at('true');
  if (code) {
    const said = code.kind === 'word' ? known(code.text, cx) : undefined;
    if (said === undefined) throw NO_JAVASCRIPT('JavaScript, so no condition either');
    if (said === false || (said !== true && by && by !== said)) by = 'never';
    else if (said !== true) by = said;
  }
  const looks = o.has('visible') || o.has('notVisible');
  for (const key of ['visible', 'notVisible']) o.at(key);
  o.done();
  return { by, ...(looks && { hole: ONE_WAY }) };
}
