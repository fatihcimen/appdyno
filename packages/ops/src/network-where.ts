import {
  fold,
  type NetworkColumn,
  type NetworkCondition,
  type NetworkDetail,
  type NetworkEntry,
  type NetworkWhere,
} from '@appdyno/core';
import { exactJsonOf, jsonOf, valueText, type PathKey } from '@appdyno/flows';
import { keyed } from './network-has.js';
import { cleanHeaders } from './network-har.js';
import { lacking } from './network-kept.js';
import { shownEntry } from './network-line.js';
import { textsOf } from './network-messages.js';

type Clean = (text: string) => string;

/** A step of a path: a key, an index, or each of what a list or an object holds. */
type Step = PathKey | { each: true };

/** A plain key's letters are those of any language, as the window's own reader of a path takes them. */
const STEP =
  /\.?(?:\[(\d+)\]|\[(?:'([^']*)'|("(?:[^"\\]|\\.)*"))\]|(\[\*\]|(?<=\.)\*)|(?<![\p{L}\p{M}\p{Nd}_$-])([\p{L}\p{M}\p{Nd}_$-]+))/uy;

/** A key in double quotes as JSON writes it, escapes and all; none where one is no escape. */
const unquoted = (written: string) =>
  written.includes('\\') ? (jsonOf(written)?.value as string | undefined) : written.slice(1, -1);

/** A path's steps, `$.items[*]['a b'].id`, with or without its `$`; none where the words are no path. */
export function pathSteps(path: string): Step[] | undefined {
  const words = path.trim().replace(/^\$(?=$|[.[])/, '');
  if (path.trim() === '') return undefined;
  const steps: Step[] = [];
  STEP.lastIndex = 0;
  while (STEP.lastIndex < words.length) {
    const m = STEP.exec(words);
    if (!m) return undefined;
    const [, index, single, double, each, key] = m;
    const named = double === undefined ? (single ?? key ?? '') : unquoted(double);
    if (named === undefined) return undefined;
    steps.push(index ? Number(index) : each ? { each: true } : named);
  }
  return steps;
}

/** Every value a path leads to, in their order; none where the words are no path. */
export function valuesAt(json: unknown, path: string): unknown[] | undefined {
  return pathSteps(path)?.reduce<unknown[]>(
    (at, step) =>
      at.flatMap((v) => {
        if (v === null || typeof v !== 'object') return [];
        if (typeof step === 'object') return Object.values(v) as unknown[];
        if (Array.isArray(v))
          return typeof step === 'number' && step in v ? [(v as unknown[])[step]] : [];
        return Object.hasOwn(v, String(step)) ? [(v as Record<string, unknown>)[step]] : [];
      }),
    [json],
  );
}

/** What the units a person writes are worth, in ms and in bytes. */
const UNITS: Partial<Record<NetworkCondition['field'], Record<string, number>>> = {
  ms: { '': 1, ms: 1, s: 1_000, sn: 1_000, min: 60_000, dk: 60_000 },
  bytes: { '': 1, b: 1, kb: 1e3, mb: 1e6, gb: 1e9 },
};

/** A figure as a person writes it, `1.5 s`, `1,5 sn`, `20 KB`, in what the field is counted in. */
function figureOf(text: string, field: NetworkCondition['field']) {
  const m = /^\s*(-?\d[\d.,]*)\s*([a-z]*)\s*$/i.exec(text);
  const unit = (UNITS[field] ?? { '': 1 })[m?.[2]?.toLowerCase() ?? ''];
  if (!m?.[1] || unit === undefined) return NaN;
  const digits = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(m[1])
    ? m[1].replaceAll(',', '')
    : m[1].replace(',', '.');
  return Number(digits) * unit;
}

const DEEP: ReadonlySet<NetworkCondition['field']> = new Set([
  'type',
  'header',
  'sent',
  'got',
  'json',
]);
/** What is known of a request only once it was answered. */
const ANSWERED: ReadonlySet<NetworkCondition['field']> = new Set(['status', 'ms', 'bytes']);

/** An address by its host, with its port and without, and its path. */
function placeOf(url: string) {
  const [, host = '', path = ''] =
    /^(?:[a-z][a-z\d+.-]*:\/\/)?(?:[^@/?#]*@)?([^/?#]*)([^?#]*)/i.exec(url) ?? [];
  return { hosts: [host, host.replace(/:\d+$/, '')], path: path || '/' };
}

const typesOf = (d: NetworkDetail | undefined, url: string) => {
  const said = Object.entries(d?.responseHeaders ?? {}).find(([name]) =>
    /^content-type$/i.test(name),
  );
  const type = said?.[1].split(';')[0]?.trim();
  if (type) return [type, type.slice(type.indexOf('/') + 1)];
  const ending = /\.([a-z\d]{2,5})$/i.exec(placeOf(url).path)?.[1];
  return ending ? [ending] : d ? [] : undefined;
};

const BOTH = ['response', 'request'] as const;

/** The values of a request's JSON bodies at a path, as they are shown: what is hidden there is hidden here. */
function jsonAt(
  e: NetworkEntry,
  d: NetworkDetail,
  path: string,
  clean: Clean,
  sides: readonly (typeof BOTH)[number][] = BOTH,
) {
  return sides
    .flatMap((side) => textsOf(e, d, side))
    .flatMap((text) => {
      // read as it is first: a body with nothing there is not cleaned to say so
      if (!valuesAt(exactJsonOf(text)?.value, path)?.length) return [];
      return valuesAt(exactJsonOf(clean(text))?.value, path) ?? ['•••'];
    })
    .map(valueText);
}

/** The values of a header by its name, of the answer's and then of the request's, as they are shown. */
const headerOf = (d: NetworkDetail, name: string, clean: Clean) =>
  [d.responseHeaders, d.requestHeaders]
    .flatMap((of) => cleanHeaders(clean, of))
    .filter((h) => h.name.toLowerCase() === name.trim().toLowerCase())
    .map((h) => h.value);

/** The most of a value that a list's cell holds. */
const CELL = 200;
/**
 * What a request has in a column a person added to the list, as its card shows it with nothing revealed: of a header or
 * a path that both sides have, the answer's. None where it has nothing there.
 */
export function cellOf(
  c: NetworkColumn,
  e: NetworkEntry,
  d: NetworkDetail | undefined,
  clean: Clean,
) {
  if (!d) return undefined;
  const said =
    c.field === 'header'
      ? headerOf(d, c.name, clean).slice(0, 1)
      : BOTH.map((side) => jsonAt(e, d, c.name, clean, [side])).find((of) => of.length > 0);
  const text = said?.join(', ').replace(/\s+/g, ' ');
  return text && text.length > CELL ? `${text.slice(0, CELL - 1)}…` : text || undefined;
}

/**
 * What a request has in the field a condition is of, each as text and as its card shows it; undefined where that is not
 * known, as nothing of it was kept or it was not answered yet.
 */
function saidIn(c: NetworkCondition, e: NetworkEntry, d: NetworkDetail | undefined, clean: Clean) {
  if (ANSWERED.has(c.field) && e.inFlight) return undefined;
  const shown = shownEntry(e, clean);
  const figure = (n: number | undefined) => (n === undefined ? [] : [String(n)]);
  switch (c.field) {
    case 'url':
      return [shown.url ?? shown.host ?? ''];
    case 'host':
      return placeOf(shown.url ?? shown.host ?? '').hosts;
    case 'path':
      return [placeOf(shown.url ?? '').path];
    case 'method':
      return [e.method ?? 'GET'];
    case 'status':
      return figure(e.status === 0 ? undefined : e.status);
    case 'ms':
      return figure(e.ms);
    case 'bytes':
      return figure(e.bytes);
    case 'type':
      return typesOf(d, shown.url ?? '');
    case 'header':
      return d && headerOf(d, c.name ?? '', clean);
    case 'json':
      return d && jsonAt(e, d, c.name ?? '', clean);
    case 'sent':
    case 'got': {
      const texts = d && textsOf(e, d, c.field === 'sent' ? 'request' : 'response');
      const word = fold(c.value ?? '');
      // what is hidden finds nothing, and a body is cleaned only where it has the words
      return texts?.map((t) => (fold(t).includes(word) ? clean(t) : ''));
    }
  }
}

/** The bodies a condition is of, by their sides: what was not kept of one may have what it says is not there. */
const SIDES: Partial<Record<NetworkCondition['field'], readonly ('request' | 'response')[]>> = {
  sent: ['request'],
  got: ['response'],
  json: ['response', 'request'],
};
const mayHave = (c: NetworkCondition, e: NetworkEntry, d: NetworkDetail | undefined) =>
  (c.is === 'not' || c.is === 'lacks' || c.is === 'gone') &&
  !!SIDES[c.field]?.some((side) => lacking(e, d, side));

/** Whether what a request has in a field is as a condition asks. */
function holds(c: NetworkCondition, said: string[]) {
  const asked = fold(c.value ?? '').trim();
  const some = (fits: (text: string) => boolean) => said.some((text) => fits(fold(text)));
  const same = (text: string) =>
    c.field === 'status' && /^\dxx$/.test(asked)
      ? text.startsWith(asked.charAt(0))
      : UNITS[c.field]
        ? Number(text) === figureOf(asked, c.field)
        : text === asked;
  const figure = figureOf(asked, c.field);
  switch (c.is) {
    case 'is':
      return some(same);
    case 'not':
      return !some(same);
    case 'has':
      return some((text) => text.includes(asked));
    case 'lacks':
      return !some((text) => text.includes(asked));
    case 'starts':
      return some((text) => text.startsWith(asked));
    case 'ends':
      return some((text) => text.endsWith(asked));
    case 'over':
      return some((text) => text !== '' && Number(text) > figure);
    case 'under':
      return some((text) => text !== '' && Number(text) < figure);
    case 'there':
      return said.length > 0;
    case 'gone':
      return said.length === 0;
  }
}

/**
 * Which requests fit what a person asks by conditions, each judged once by what it ended with. `deep`: a condition is of
 * the headers or the bodies, and `take` is given them, as they are read, before `fits` is asked; of a request it was not
 * given, what is asked of those is not known, and does not hold. All of it is judged by what a card shows with nothing
 * revealed, so that no answer says what a hidden value is.
 */
export function whereLook(where: NetworkWhere, clean: Clean) {
  const { of, any = false, from = -Infinity, to = Infinity } = where;
  const deep = of.some((c) => DEEP.has(c.field));
  const known = new Map<number, boolean>();
  const judge = (e: NetworkEntry, d?: NetworkDetail) => {
    const at = from === -Infinity && to === Infinity ? 0 : Date.parse(e.at ?? '');
    if (!(at >= from && at <= to)) return false;
    const fits = (c: NetworkCondition) => {
      const said = saidIn(c, e, d, clean);
      return said !== undefined && holds(c, said) && !mayHave(c, e, d);
    };
    return of.length === 0 || (any ? of.some(fits) : of.every(fits));
  };
  return {
    deep,
    /** A request with what was kept of it, as it is read. */
    take: (e: NetworkEntry, d: NetworkDetail | undefined) => {
      known.set(e.id ?? 0, judge(e, d));
    },
    fits: (e: NetworkEntry) => {
      const was = known.get(e.id ?? 0);
      if (was !== undefined && (deep || !e.inFlight)) return was;
      const fits = judge(e);
      if (!deep && !e.inFlight) known.set(e.id ?? 0, fits);
      return fits;
    },
  };
}
export type WhereLook = ReturnType<typeof whereLook>;

/** Conditions as a window may keep them past this capture: a value one is hidden by goes, its field stays. */
export const cleanConditions = (of: NetworkCondition[], clean: Clean): NetworkCondition[] =>
  of.map((c) => {
    if (!c.value) return c;
    const key = c.field === 'json' ? pathSteps(c.name ?? '')?.at(-1) : undefined;
    const said =
      c.field === 'header'
        ? cleanHeaders(clean, { [c.name ?? '']: c.value })[0]?.value
        : clean(typeof key === 'string' ? keyed(key, c.value) : c.value);
    return said?.includes('•••') ? { ...c, value: '•••' } : c;
  });
