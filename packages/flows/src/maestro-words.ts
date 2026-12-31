import { escapeLiteral } from './format.js';
import { MARK } from './maestro-yaml.js';

/** Why a command has no step here, and what to write instead where there is an answer. */
export class NoForm extends Error {
  constructor(
    why: string,
    readonly instead?: string,
  ) {
    super(why);
  }
}

/** A name of the flow's in a text still being read: in a flow's own form, `${NAME}`, a literal one could not be told from it. */
export const marked = (name: string) => `${MARK}${name}${MARK}`;
const PARTS = new RegExp(`${MARK}([A-Z0-9_]+)${MARK}`);

/** A text that was read, as a flow writes it: a literal `${` escaped, each name in its place. */
export function flowString(read: string) {
  const parts = read.split(PARTS);
  // `$${` is a flow's literal `${`, so a dollar that stands right before a name cannot be written
  if (parts.some((p, i) => i % 2 === 0 && i < parts.length - 1 && p.endsWith('$')))
    throw new NoForm(
      'a $ right before a name cannot be written in a flow',
      'the $ put in the value',
    );
  return parts.map((p, i) => (i % 2 === 1 ? `\${${p}}` : escapeLiteral(p))).join('');
}

/** Whether a name is of what a flow keeps out of its file: it is declared `secret`, and hidden from all a run shows. */
export const isSecretName = (name: string) =>
  /(^|_)(PASS|PASSWORD|PASSCODE|PASSPHRASE|PWD|SECRET|TOKEN|PIN|OTP|TOTP|MFA|CREDENTIALS?|API_?KEY)(_|$)/.test(
    name,
  );

/** Maestro's `userName` as a flow's name, `USER_NAME`. */
const nameLike = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^(?=\d)/, '_')
    .toUpperCase();

/**
 * The names an import gives, one meaning each over all its files, as a run gives each name one value: a value of the
 * run's own, and each secret a file holds, which no flow may, by its value.
 */
export class NameBook {
  private readonly names = new Map<string, string>();
  /** Names written as their defaults, which a run of Maestro's could be given another value for. */
  readonly defaulted = new Set<string>();
  /** The file and line each secret's value stands at, by the name it has here. */
  readonly heldAt = new Map<string, string>();

  private take(key: string, like: string) {
    const known = this.names.get(key);
    if (known) return known;
    const taken = new Set(this.names.values());
    let name = like;
    for (let i = 2; taken.has(name); i++) name = `${like}_${i}`;
    this.names.set(key, name);
    return name;
  }

  /** A name whose value a run is given. */
  of = (name: string) => this.take(name, nameLike(name));

  /** A constant as a text: one named as a secret is no text of a flow's, but a name whose value the run is given. */
  constant(name: string, value: string, where: string): string {
    if (!value || value.includes(MARK) || !isSecretName(nameLike(name))) return value;
    const own = this.take(`${name}=${value}`, nameLike(name));
    this.heldAt.set(own, where);
    return marked(own);
  }
}

/** What a name in `${}` stands for: a text that was read, or why it has none. */
export type Value = string | NoForm;

/** What a file's texts are read with. */
export type Scope = {
  book: NameBook;
  /** The constants of the file's `env` and of the commands that run it. */
  values: ReadonlyMap<string, Value>;
  /** Says a difference of the command being read. */
  say: (why: string) => void;
  /** Each name read that `values` does not have: a command that runs this file with it changes what is read. */
  free?: (name: string) => void;
};

const PLACEHOLDER = /(\\?)\$\{([^}]*)\}/g;
const NAME = /^[A-Za-z_$][\w$]*$/;
const OUTPUT = /^output((?:\.[A-Za-z_$][\w$]*)+)$/;
const QUOTED = /^(['"])([^'"\\]*)\1$/;
const OR_ELSE = /^([A-Za-z_$][\w$]*)\s*(?:\|\||\?\?)\s*(['"])([^'"\\]*)\2$/;

export const COPIED = 'maestro.copiedText';

const BY_PREPARE =
  'prepare <name> gives=<NAME>: a command the project names in .appdyno/test.json works it out and prints NAME=value';

export const NO_JAVASCRIPT = (what: string) => new NoForm(`a flow runs no ${what}`, BY_PREPARE);

function given(name: string, { book, values, say, free }: Scope): string {
  const value = values.get(name);
  if (value instanceof NoForm) throw value;
  if (value !== undefined) return value;
  free?.(name);
  const own = book.of(name);
  if (own !== name) say(`\${${name}} is \${${own}} here: a flow's names are capitals`);
  return marked(own);
}

/** One `${…}`: a name, a value a script gave, a constant, or JavaScript, which a flow does not run. */
function placeholder(code: string, scope: Scope): string {
  if (NAME.test(code)) return given(code, scope);
  const constant = QUOTED.exec(code)?.[2];
  if (constant !== undefined) return constant;
  const [, name, , otherwise] = OR_ELSE.exec(code) ?? [];
  if (name !== undefined && otherwise !== undefined) {
    if (scope.values.has(name)) return given(name, scope) || otherwise;
    if (isSecretName(nameLike(name))) {
      scope.say(
        `\${${name}} is a secret here, given by an env file or the environment: its default stays in the YAML`,
      );
      return given(name, scope);
    }
    scope.free?.(name);
    scope.say(
      `\${${name}} is written as its default: a flow's name has none. To give it at a run, declare param and write \${NAME} in its place`,
    );
    return otherwise;
  }
  const path = OUTPUT.exec(code)?.[1];
  if (path !== undefined) {
    const own = scope.book.of(`output${path}`);
    scope.say(
      `a script's ${code} is \${${own}} here, which a prepare step gives or a run is given`,
    );
    return marked(own);
  }
  if (code.includes(COPIED))
    throw new NoForm(
      'a flow keeps no copied text',
      'assert <selector> check=text equals="…", where the text is known',
    );
  throw NO_JAVASCRIPT('JavaScript');
}

/** A text of Maestro's with each `${…}` in it read. */
export const wordsOf = (raw: string, scope: Scope) =>
  raw.replace(PLACEHOLDER, (whole, escaped: string, code: string) =>
    escaped ? whole.slice(1) : placeholder(code.trim(), scope),
  );

/** What of a pattern's ends is any text: `.*` in one of the ways it is written. */
const ANY = String.raw`(?:\.\*\??|\(\.\*\)|\[\\s\\S\]\*)`;
const LEADS = new RegExp(`^${ANY}`);
const TRAILS = new RegExp(String.raw`(?<!\\)${ANY}$`);

const pattern = (what: 'text' | 'id') =>
  what === 'id'
    ? new NoForm(
        'id= takes a whole id, and this is a pattern',
        'the id as read_screen shows it, or text=',
      )
    : new NoForm(
        'text= takes words, and this is a pattern',
        'the words the screen shows, a part of them, or an id; words that differ by platform are two lines, only ios and only android',
      );

/** Whether a class or a group at `i` of a pattern is a text's own brackets, as in `[Ad 1]`, and not a choice of letters. */
function ownBrackets(p: string, i: number, end: number) {
  const inside = p.slice(i + 1, end);
  const [before, after] = [p[i - 1] ?? ' ', p[end + 1] ?? ' '];
  if (/[*+?{]/.test(after) || /[|\\]/.test(inside) || inside === '') return false;
  if (p[i] === '(') return !inside.startsWith('?');
  return !/^\^|\w-\w/.test(inside) && !/\w/.test(before) && !/\w/.test(after);
}

/** What follows an apostrophe in English, at the letter before it. */
const APOSTROPHE = /^\p{L}\.(s|t|d|m|re|ll|ve)(?!\p{L})/u;

/**
 * The words of a pattern that is no more than words, or a refusal of one that is more. Maestro takes a text's pattern as
 * the text itself too, so `Are you sure?` and `Total (3)` are what they say; an id's it takes as a pattern alone.
 */
function wordsIn(p: string, what: 'text' | 'id'): string {
  let out = '';
  for (let i = 0; i < p.length; i++) {
    const c = p.charAt(i);
    const next = p.charAt(i + 1);
    if (c === '\\' && next) {
      if (next === 'Q') {
        const end = p.indexOf('\\E', i);
        out += p.slice(i + 2, end < 0 ? undefined : end);
        i = end < 0 ? p.length : end + 1;
        continue;
      }
      if (/[A-Za-z0-9]/.test(next) && next !== 'n') throw pattern(what);
      out += next === 'n' ? '\n' : next;
      i++;
      continue;
    }
    if (c === '|' || (c === '.' && /[*+?{]/.test(next)) || /^\{\d+(,\d*)?\}/.test(p.slice(i)))
      throw pattern(what);
    if (what === 'id' && /[*+?()[\]^$]/.test(c)) throw pattern(what);
    if (c === '[' || c === '(') {
      const end = p.indexOf(c === '[' ? ']' : ')', i);
      if (end >= 0 && !ownBrackets(p, i, end)) throw pattern(what);
    }
    // Don.t, for whichever apostrophe the app has: as a dot, a check that it is absent would pass on it
    if (c === '.' && what === 'text' && APOSTROPHE.test(p.slice(i - 1)))
      throw new NoForm(
        'a dot stands for any character there',
        "the mark the screen shows in its place, ' or \u2019",
      );
    out += c;
  }
  return out;
}

/**
 * A pattern whose match is to be gone, without the marks that are no words, as `(Error)` and `Error$` are Error: with
 * them in it, a check that it is gone passes while Error shows. One of which a letter may be missing is refused.
 */
function goneOf(p: string, say: (why: string) => void): string {
  const bare = p.replace(/(?<!\\)\$$/, '').replace(/^\((?!\?)([^()|]*)\)$/, '$1');
  if (/\p{L}[?*+](?=\p{L})|^\S*\p{L}[?*+]$/u.test(bare))
    throw new NoForm(
      'its ? * or + is of a pattern, and a check that the words are gone would pass on what it fits',
      'the words the screen shows',
    );
  if (/\p{L}\.(?=\p{L})/u.test(bare))
    say('a dot is a dot here, where there it stands for any character: gone is what has the dot');
  return bare;
}

/**
 * A selector's text or id as words: where they are only a part of the label, `text=` takes them as it does any. `gone`:
 * for a check that passes where they are not, see `goneOf`.
 */
export function literalOf(
  read: string,
  what: 'text' | 'id',
  say: (why: string) => void,
  gone = false,
): string {
  // both are how Maestro matches anyway
  let p = read.replace(/^\(\?[is]+\)/, '');
  // a package's name before an id, which a flow's id leaves out
  if (what === 'id') p = p.replace(/^\.\*:id\//, '');
  const [leads, trails] = [LEADS.test(p), TRAILS.test(p)];
  if (what === 'id' && (leads || trails)) throw pattern(what);
  p = p.replace(LEADS, '').replace(TRAILS, '');
  if (p.startsWith('^')) p = p.replace(/^\^/, '').replace(/(?<!\\)\$$/, '');
  if (leads) p = p.replace(/(?<!\\)\$$/, '');
  if (gone && what === 'text') p = goneOf(p, say);
  const words = wordsIn(p, what);
  if (!words.trim())
    throw new NoForm('it fits any element', 'the words or the id of the one meant');
  if (leads !== trails) say('text= takes a label that holds the words anywhere in it');
  // with .* beside it a pattern is no longer the text itself too
  if ((leads || trails) && /(?<!\\)[?+*()[\]]/.test(p)) say('its ( ) [ ] ? * + are read as text');
  return words;
}
