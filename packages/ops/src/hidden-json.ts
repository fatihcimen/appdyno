/**
 * A word that names a credential, which may end a longer key, all but a bare `pass`, `otp` or `pin`, which `bypass`,
 * `spin` end too; `pwd` with a path is a working directory.
 */
export const CREDENTIAL =
  '(?<![a-z])(?:pass|otp|pin)|pass(?:word|wd|phrase)|pwd(?!\\W*/)|secret(?:[_-]?key(?:[_-]?base)?)?|token|credentials?|signature|api[_ -]?key|access[_-]?key|private[_-]?key|session[_-]?id|jwt';

/** What such a key may hold that is none: a literal, a fetch's `credentials` mode, a count of three digits at most. */
export const NO_CREDENTIAL = 'true|false|null|undefined|include|omit|same-origin|\\d{1,3}';

/** A value long, mixed and undotted as a credential is, and no error's name: all a key that ends in `code` hides. */
export const MIXED =
  '(?![A-Z0-9_]*_[A-Z0-9_]*(?![\\w~+/-]))(?=[\\w~+/-]*\\d)(?=[\\w~+/-]*[A-Za-z])[\\w~+/-]{16,}=*';

/** The space between two parts of JSON, as it is or as a string that holds the JSON writes it. */
const SPACE = '(?:\\s|\\\\+[nrt])*';
/** A quote of JSON, as it is or as the strings that hold the JSON write it: `\"`, and `\u0022` by some. */
const QUOTED = '\\\\*"|\\\\+u0022';

/**
 * A credential's key in JSON, to where its value starts, and its closing quote as it is written. The first group is a
 * key whose every value is hidden, a header's or one of `names`, where another may hold what is none (`NO_CREDENTIAL`).
 */
export const credentialKey = (names?: string) =>
  new RegExp(
    `(?:(authorization|cookie${names ? `|(?<![\\w.-])(?:${names})` : ''})|${CREDENTIAL})(${QUOTED})${SPACE}:${SPACE}`,
    'gi',
  );

/** A key of JSON in a string that ends in `code` or `sig`, and a value of it that is a credential's by its shape. */
const CODE_IN_STRING = new RegExp(
  `((?<![\\w-])(?:[Cc]ode|CODE|[Ss]ig|SIG)(\\\\+(?:"|u0022))${SPACE}:${SPACE}\\2)${MIXED}(?=\\2)`,
  'g',
);

/** A text that reads as JSON from its first bracket on, which little may come before: a socket's event has a number. */
const READS_AS_JSON = /^[^[{"]{0,200}(?:\{\s*(?:"|$)|\[\s*(?:[[{"\d-]|null|true|false|$))|^\s*"/;
/** A stream of events, whose lines each name what they hold, and where one of them ends. */
const EVENTS = /^(?:data|event|id|retry)?:/;
const EVENT_END = /(\r?\n\r?\n|\r\r)/;

const BARE = /[^\s,\]}\\"]*/y;
/** What a credential's key may hold that is none, and no more. */
export const ORDINARY = new RegExp(`^(?:${NO_CREDENTIAL})$`);
const [QUOTE, BACKSLASH, U] = [34, 92, 117];
const [OPENS, CLOSES] = [new Set([91, 123]), new Set([93, 125])];

/**
 * How many strings, one in another, a quote with `n` backslashes before it stands in: each writes a quote as `\"`, or as
 * `\u0022` where it is `named` so, and a backslash as `\\`.
 */
function depthOf(n: number, named: boolean) {
  let deep = 0;
  for (let [left, by] = [n, named]; by ? left > 0 : left % 2 === 1; deep++) {
    by &&= left % 2 === 0;
    left = Math.floor(left / 2);
  }
  return deep;
}

/**
 * Where the value ends that starts at `at` of JSON `depth` strings deep: a text's or a bracket's own end, or where the
 * string that holds the JSON ends before it, or the text does, as in a body that was cut.
 */
function valueEnd(text: string, at: number, depth: number) {
  let open = 0;
  let quoted = false;
  for (let i = at; i < text.length; i++) {
    const from = i;
    while (text.charCodeAt(i) === BACKSLASH) i++;
    const c = text.charCodeAt(i);
    const named = c === U && i > from && text.startsWith('0022', i + 1);
    if (c === QUOTE || named) {
      const deep = depthOf(i - from, named);
      if (deep < depth) return from;
      if (named) i += 4;
      if (deep === depth) quoted = !quoted;
      else continue;
    } else if (quoted) continue;
    else if (OPENS.has(c)) open++;
    else if (CLOSES.has(c)) open--;
    if (!quoted && open <= 0) return i + 1;
  }
  return text.length;
}

/**
 * A body that reads as JSON with each value under a credential's key as `"•••"`, whatever it is, an object over many
 * lines or a list, and in JSON that a string holds too. All else of it stays as it was written, and it still reads as
 * JSON. Of one that was cut, a value that is open is hidden to the end. `key`: as `credentialKey` makes it.
 */
export function credentialsHidden(text: string, key: RegExp): string {
  if (EVENTS.test(text) && EVENT_END.test(text))
    return text
      .split(EVENT_END)
      .map((event) => credentialsHidden(event, key))
      .join('');
  if (!READS_AS_JSON.test(text)) return text;
  let shown = '';
  let done = 0;
  key.lastIndex = 0;
  for (let m = key.exec(text); m; m = key.exec(text)) {
    const at = key.lastIndex;
    const [, whole, quote = '"'] = m;
    BARE.lastIndex = at;
    const bare = BARE.exec(text)?.[0] ?? '';
    const plain = bare !== '' && !OPENS.has(bare.charCodeAt(0));
    if (plain && !whole && ORDINARY.test(bare)) continue;
    const named = quote.endsWith('2');
    const depth = depthOf(quote.length - (named ? 5 : 1), named);
    const end = plain ? at + bare.length : valueEnd(text, at, depth);
    // a key with no value
    if (end === at || ',]}'.includes(text.charAt(at))) continue;
    shown += `${text.slice(done, at)}${quote}•••${quote}`;
    done = end;
    key.lastIndex = end;
  }
  return (shown + text.slice(done)).replace(CODE_IN_STRING, '$1•••');
}
