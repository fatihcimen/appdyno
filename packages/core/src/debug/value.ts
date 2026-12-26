/** A variable as the protocol gives it: what it holds is asked for by its reference. */
export type DapVariable = {
  name: string;
  value: string;
  type?: string;
  variablesReference: number;
  indexedVariables?: number;
};

/** What a value holds, as many as `count` of them. */
export type FieldsOf = (reference: number, count: number) => Promise<DapVariable[]>;

/** How far into a value its text goes, and how much of each level it shows: enough to see it, and to ask for more. */
const DEPTH = 3;
const FIELDS = 10;
const LETTERS = 300;
/** And of the whole of it: a SwiftUI view holds all of its screen's state. */
const WHOLE = 600;

/** A type without the module before its name, as its source has it. */
export const typeText = (type: string) =>
  type.replace(/\b[A-Za-z_]\w*\.((?:[A-Za-z_]\w*\.)*[A-Za-z_]\w*)/g, '$1');

const short = (text: string, most = LETTERS) =>
  text.length > most ? `${text.slice(0, most)}… (${text.length - most} more characters)` : text;

/** An optional's own words around what it holds: `some "Ada"`, and `3 3` or `nil nil`, the value and its summary. */
function unwrapped(value: string) {
  const held = value.replace(/^some /, '');
  const half = (held.length - 1) / 2;
  return held[half] === ' ' && held.slice(0, half) === held.slice(half + 1)
    ? held.slice(0, half)
    : held;
}

const isCount = (value: string) => /^\d+ (values?|key\/value pairs?|elements?)$/.test(value);
const isAddress = (value: string) => /^0x[0-9a-f]+$/i.test(value);

/**
 * A value as its source would write it: `Item(name: "Tea", price: 4.5)` for what the debugger tells as a type's name
 * and fields to ask for. One too deep or too long ends in `…`, and is asked for by its own name.
 */
export const valueText = async (v: DapVariable, fieldsOf: FieldsOf) =>
  short(await textOf(v, fieldsOf, DEPTH), WHOLE);

async function textOf(v: DapVariable, fieldsOf: FieldsOf, depth: number): Promise<string> {
  const full = v.type ?? '';
  const value = full.endsWith('?') ? unwrapped(v.value) : v.value;
  const type = typeText(full.replace(/\?+$/, ''));
  const listed = isCount(value);
  const pairs = value.includes('key/value') || /^\[.* : .*\]$/.test(type);
  // a type's name in place of a value, or where it lies: it is what it holds that says something
  const bare = value === full.replace(/\?+$/, '') || value.includes(' @ 0x') || isAddress(value);
  const enumerated = /^[a-z_]\w*$/i.test(value) && !/^(true|false|nil|null)$/.test(value) && !bare;
  if (listed && value.startsWith('0 ')) return pairs ? '[:]' : '[]';
  if (v.variablesReference === 0 || !(listed || bare || enumerated))
    return enumerated ? `.${value}` : short(value);
  const name = value.startsWith('(') ? '' : type;
  const cut = listed ? '[…]' : enumerated ? `.${value}` : `${name}(…)`;
  if (depth === 0) return cut;
  const held = await fieldsOf(v.variablesReference, FIELDS + 1).catch(() => undefined);
  if (!held) return cut;
  const said = await Promise.all(
    held.slice(0, FIELDS).map(async (f) => {
      if (listed && pairs) return pairText(f, fieldsOf, depth - 1);
      const text = await textOf(f, fieldsOf, depth - 1);
      return listed || enumerated || /^\.?\d+$/.test(f.name) ? text : `${f.name}: ${text}`;
    }),
  );
  const left = (v.indexedVariables ?? held.length) - FIELDS;
  if (left > 0) said.push(listed ? `… ${left} more` : '…');
  const inner = said.join(', ');
  if (listed) return `[${inner}]`;
  if (enumerated) return inner ? `.${value}(${inner})` : `.${value}`;
  return `${name}(${inner})`;
}

/** A dictionary's entry, `key: value`. */
async function pairText(entry: DapVariable, fieldsOf: FieldsOf, depth: number) {
  const held = await fieldsOf(entry.variablesReference, 2).catch(() => []);
  const said = await Promise.all(held.map((f) => textOf(f, fieldsOf, depth)));
  return said.join(': ');
}
