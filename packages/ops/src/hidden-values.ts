import { credentialKey } from './hidden-json.js';

/** What hides a text's parts by a pattern, each with what it leaves in their place. */
export type Hidden = [RegExp, string][];
/** What hides what a project lists, and its names among a credential's own as a body that is JSON has them. */
export type Named = Hidden & { key?: RegExp };

/**
 * The first digits a payment card's number has at each length, as the schemes hold their ranges. Without them one run
 * of digits in ten would pass the check digit by chance: a count of microseconds or nanoseconds since 1970 is 16 or 19
 * digits that start with 1 until 2033, and no card does. No length under 14: no card of 13 digits has been issued in
 * decades, and a count of milliseconds is 13 long. None over 19, the longest a card's number may be.
 */
const CARD_START: Record<number, RegExp> = {
  14: /^3[068]/,
  15: /^3[47]/,
  16: /^(?:2[2-7]|3[0568]|[456]|9792)/,
  17: /^(?:35|5[06-9]|6)/,
  18: /^(?:35|5[06-9]|6)/,
  19: /^(?:35|4|5[06-9]|6)/,
};

/**
 * A run of 14 to 19 digits that stands alone. Not after a letter, a digit or `_`, as an identifier holds one
 * (`ORD5500…`, `row_5500…`); not after `+`, a phone number's; not after `.`, a fraction's digits; not after `/`, an
 * id in a path; not after `#`, an order's number; not after `-`, nor before `-` or a `.` and a digit, a part of a
 * longer number.
 */
const CARD_SOLID = /(?<![\w.+/#-])\d{14,19}(?![\w-])(?!\.\d)/g;

/** A space between two groups of digits: one that keeps them on a line too, and as a form and an address write it. */
const GAP = '(?:[ +\\u00a0\\u202f]|%20)';

/**
 * A card's number as it is printed and typed: in fours, with three more for one of 19, or as four, six and four or
 * five, by spaces or by hyphens and never both. No other grouping: digits in other groups are a phone number, a date
 * or a list. Not as a part of a longer row of groups either, as an account number's fours are.
 */
const CARD_GROUPED = new RegExp(
  `(?<![\\w.+/#-])(?<!\\d${GAP})(?:\\d{4}(${GAP}|-)\\d{4}\\1\\d{4}\\1\\d{4}(?:\\1\\d{3})?|\\d{4}(${GAP}|-)\\d{6}\\2\\d{4,5})(?![\\w-])(?!\\.\\d)(?!${GAP}\\d)`,
  'g',
);

/** The check digit a card's number ends with: each second digit from the right doubled, the sum a multiple of 10. */
function checkDigitHolds(digits: string) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const d = digits.charCodeAt(digits.length - 1 - i) - 48;
    sum += i % 2 === 0 ? d : d < 5 ? d * 2 : d * 2 - 9;
  }
  return sum % 10 === 0;
}

/** A run of digits hidden where it is a card's number by its length, its first digits and its check digit. */
const cardHidden = (run: string) => {
  const digits = run.replace(/%20|\D/g, '');
  return CARD_START[digits.length]?.test(digits) && checkDigitHolds(digits) ? '•••' : run;
};

/**
 * A letter of an e-mail address, of the Latin, the Greek or the Cyrillic alphabet, and a mark written after one. Of no
 * other: in a script that puts no space between words, all that is said before an address would be taken for its name.
 */
const LETTER = 'A-Za-z\\p{Script=Latin}\\p{Script=Greek}\\p{Script=Cyrillic}\\p{M}';

/**
 * An e-mail address, its `@` as it is or as a query and a form's body write it, `%40`.
 *
 * Its name is 64 characters at the most, an address's own limit, and starts where a run of its characters starts: so
 * a body of 64 kB with no `@` is read once and not once from each character. Not after `://`, where it is a link's
 * user and what follows its host.
 *
 * Its domain is labels of letters, digits and hyphens that end in letters alone, so a package's version
 * (`react@18.3.1`) and an object's address in memory (`Main@7f3a2b1`) are none. Nor is a picture's scale
 * (`icon@2x.png`, `icon@1.5x.png`), nor a version with a file's ending after it (`pkg@1.2.3.tgz`), nor a repository's
 * address, whose host a `:` and a path follow (`git@host.example:team/app.git`).
 */
const EMAIL = new RegExp(
  `(?<![\\w${LETTER}.+%\\-]|://)[\\w${LETTER}.+%\\-]{1,64}(?:@|%40)(?!\\d+(?:\\.\\d+)?x[.~]|\\d+\\.\\d+\\.)(?:[${LETTER}0-9\\-]{1,63}\\.){1,8}[${LETTER}]{2,24}(?![\\w${LETTER}\\-])(?!:[A-Za-z~/.])`,
  'gu',
);

/**
 * A text with what is a secret by its own shape hidden, whatever names it: a payment card's number and an e-mail
 * address. Run after what hides a link's password, whose `user:•••@host` is then no address.
 */
export function shapesHidden(text: string) {
  const cards = text.replace(CARD_SOLID, cardHidden).replace(CARD_GROUPED, cardHidden);
  return cards.replace(EMAIL, '•••');
}

/** A header's or a field's name as a project may list one: no space, no quote, of a pattern's own marks `.` alone. */
const NAME = /^[\w.-]{1,64}$/;

/** The most names a project's list counts: every address, header and body a capture shows is read against them all. */
const MAX_NAMES = 100;

/**
 * What hides the value of each header and field a project lists, the name whole and in any case: `x-user` is not
 * `x-user-agent`. At the start of a line, as a header is written, its value is hidden to the line's end, spaces and
 * all; elsewhere as a credential's is, a quoted value to its closing quote, an object or a list to its closing bracket,
 * and a bare one to the next space or separator; its value is on its own line, as the next line is another's. A line
 * of the list that is no name names nothing.
 */
export function namedHidden(names: string[]): Named {
  const listed = [...new Set(names.filter((n) => NAME.test(n)).map((n) => n.toLowerCase()))];
  if (listed.length === 0) return [];
  const escaped = listed.slice(0, MAX_NAMES).map((n) => n.replaceAll('.', '\\.'));
  const any = escaped.join('|');
  const rules: Hidden = [
    [new RegExp(`^([ \\t]*(?:${any})[ \\t]*:[ \\t]*)[^\\r\\n]+`, 'gim'), '$1•••'],
    [
      new RegExp(
        `((?<![\\w.-])(?:${any})["']?[ \\t]*[:=][ \\t]*)(?:(["'])(?:\\\\.|(?!\\2)[^\\r\\n])*\\2?|\\{[^{}\\r\\n]*\\}|\\[[^[\\]\\r\\n]*\\]|[^\\s,;&"'}\\])]+)`,
        'gi',
      ),
      '$1$2•••$2',
    ],
  ];
  return Object.assign(rules, { key: credentialKey(any) });
}
