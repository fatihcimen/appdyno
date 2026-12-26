import { isDeepStrictEqual } from 'node:util';
import { bodyMatch, changeOf, mockRule, stepLine, type FlowStep } from '@appdyno/flows';
import { ruleLine, ruleStep, ToolError } from '@appdyno/ops';

/**
 * What a rule asks of a request past its address: a pair of its query, a header (`*` in its value is any part), a text its
 * body holds or the value at a path of it, and the GraphQL operation it names.
 */
export type RuleCondition = {
  is: 'query' | 'header' | 'text' | 'value' | 'operation';
  name?: string | undefined;
  value: string;
};

/** What a rule changes of the real answer, its `status`, a `value` of its body or a header, and of the `request`. */
export type RuleChange = {
  is: 'status' | 'value' | 'answer' | 'request';
  name?: string | undefined;
  value: string;
};

/**
 * A rule as the fields of a window's form, each a text as a person types it. Only the fields of what it does are read.
 * `also` has the words a form has no field for, as a line has them, which it shows and hands back; `byPattern` says that
 * one of them is the path's.
 */
export type RuleForm = {
  method?: string | undefined;
  host: string;
  path?: string | undefined;
  conditions?: RuleCondition[] | undefined;
  does: 'answer' | 'change' | 'fail' | 'send' | 'pause' | 'wait';
  status?: string | undefined;
  headers?: { name: string; value: string }[] | undefined;
  /** Its own body: a text, or the name of the file it is read from. */
  body?: string | undefined;
  file?: string | undefined;
  changes?: RuleChange[] | undefined;
  fail?: string | undefined;
  to?: string | undefined;
  at?: 'request' | 'answer' | undefined;
  holdMs?: string | undefined;
  delayMs?: string | undefined;
  times?: string | undefined;
  also?: string[] | undefined;
  byPattern?: true | undefined;
};

type Args = FlowStep['args'];

/** The words of a rule that have a field; what else a line may have is told in `also`. */
const FIELDS = [
  ...['request', 'method', 'query', 'op', 'has', 'when', 'status', 'type', 'header', 'body'],
  ...['set', 'fail', 'to', 'hold', 'holdMs', 'delayMs', 'times', 'off'],
];
/** Of those, the two a form may have to hand back all the same: a type a header hides, and a query that asks nothing. */
const SPARE = ['type', 'query'];
const TYPE = 'Content-Type';

const lineOf = (args: Args) =>
  stepLine({ action: 'mock', line: 0, flags: [], args }).replace(/^mock ?/, '');
const listOf = (v: Args[string] | undefined) => (Array.isArray(v) ? v : []);
const textOf = (v: Args[string] | undefined) => (v === undefined ? undefined : String(v));
const wrong = (what: string) => new ToolError(`not a rule: ${what}`, 'INVALID_ARGUMENT');

/** A header as `Name: value`, read as a rule reads one of `header=` and `when=`. */
const pairOf = (word: string) => {
  const colon = word.indexOf(':');
  return { name: word.slice(0, colon).trim(), value: word.slice(colon + 1).trim() };
};

/** What is told over the wire, which has no word for what is not there. */
const told = (of: unknown): unknown => JSON.parse(JSON.stringify(of ?? null));

const deedOf = (a: Args): RuleForm['does'] => {
  if (a.set !== undefined) return 'change';
  if (a.fail !== undefined) return 'fail';
  if (a.to !== undefined) return 'send';
  if (a.hold !== undefined) return 'pause';
  const answers = ['status', 'type', 'header', 'body'].some((k) => a[k] !== undefined);
  return answers ? 'answer' : 'wait';
};

function conditionsOf(a: Args): RuleCondition[] {
  return [
    ...[...new URLSearchParams(textOf(a.query) ?? '')].map(([name, value]) => ({
      is: 'query' as const,
      name,
      value,
    })),
    ...listOf(a.when).map((word) => ({ is: 'header' as const, ...pairOf(word) })),
    ...listOf(a.has).map((word) => {
      const { path, equals = '' } = bodyMatch(word);
      return path
        ? { is: 'value' as const, name: word.slice(0, word.indexOf('=')), value: equals }
        : { is: 'text' as const, value: word };
    }),
    ...(a.op === undefined ? [] : [{ is: 'operation' as const, value: String(a.op) }]),
  ];
}

/** One word of `set=` as what it changes, read by the parser itself; none where it is no such word. */
function changed(word: string): RuleChange | undefined {
  const one = changeOf([word]);
  if ('wrong' in one) return undefined;
  if (one.fields) {
    const at = word.indexOf('=');
    return { is: 'value', name: word.slice(0, at), value: word.slice(at + 1) };
  }
  const [header] = Object.entries(one.request ?? one.headers ?? {});
  return header && { is: one.request ? 'request' : 'answer', name: header[0], value: header[1] };
}

const changesOf = (a: Args): RuleChange[] => [
  ...(a.status === undefined ? [] : [{ is: 'status' as const, value: String(a.status) }]),
  ...listOf(a.set).flatMap((word) => changed(word) ?? []),
  ...listOf(a.header).map((word) => ({ is: 'answer' as const, ...pairOf(word) })),
];

/** What a rule answers with by itself; its type is a header of it, as a person knows it. */
function answerOf(a: Args) {
  const body = textOf(a.body);
  const named = listOf(a.header).map(pairOf);
  const headers = [
    ...(a.type === undefined || hidesType(a) ? [] : [{ name: TYPE, value: String(a.type) }]),
    ...named,
  ];
  return {
    status: textOf(a.status),
    headers: headers.length > 0 ? headers : undefined,
    ...(body !== undefined && body.length > 1 && body.startsWith('@')
      ? { file: body.slice(1) }
      : { body }),
  };
}

/** A header of an answer names its type, which `type=` beside it then says nothing of. */
const hidesType = (a: Args) =>
  listOf(a.header).some((word) => /^content-type$/i.test(pairOf(word).name));

/** A rule's line as the fields of a form: refused as the op refuses it where it is none. */
export function ruleForm(line: string): RuleForm {
  const st = ruleStep(line);
  mockRule(st);
  const a = st.args;
  const request = String(a.request);
  const slash = request.indexOf('/');
  const does = deedOf(a);
  const conditions = conditionsOf(a);
  const also = Object.entries(a).filter(
    ([k]) =>
      !FIELDS.includes(k) ||
      (k === 'type' && hidesType(a)) ||
      (k === 'query' && !conditions.some((c) => c.is === 'query')),
  );
  const form = {
    method: textOf(a.method)?.toUpperCase(),
    host: slash < 0 ? request : request.slice(0, slash),
    path: slash < 0 ? undefined : request.slice(slash),
    conditions: conditions.length > 0 ? conditions : undefined,
    does,
    ...(does === 'answer' && answerOf(a)),
    ...(does === 'change' && { changes: changesOf(a) }),
    fail: textOf(a.fail),
    to: textOf(a.to),
    at: a.hold === undefined ? undefined : a.hold === 'answer' ? 'answer' : 'request',
    holdMs: textOf(a.holdMs),
    delayMs: textOf(a.delayMs),
    times: textOf(a.times),
    also: also.length > 0 ? also.map(([k, v]) => lineOf({ [k]: v })) : undefined,
    byPattern: a.regex === undefined ? undefined : true,
  };
  return told(form) as RuleForm;
}

/** Of a query's name or value, what would end it or read as another letter; the rest stands as it is typed. */
const inQuery = (text: string) => text.replace(/[%&+=?]/g, (c) => encodeURIComponent(c));

/** A word with what it says, where it says something. */
const wordOf = (word: string, v: string | undefined): Args => (v ? { [word]: v } : {});

const noHeader = (name = '') => `${name} is no header's name`;
const noPath = (name: string) => `${name} is no path of a value, as data.items[0].name`;

/** The words of a header's row, where its name reads back as it is written. */
function headerWord({ name = '', value }: { name?: string | undefined; value: string }) {
  const word = `${name.trim()}: ${value}`;
  if (!name.trim() || pairOf(word).name !== name.trim()) throw wrong(noHeader(name));
  return word;
}

/**
 * Each row that asks for a value of a body or for a text of it. A text that reads as a value at a path is refused: a rule
 * would ask a body that is JSON for that value alone, and not for the text.
 */
const holdsWord = ({ is, name = '', value }: RuleCondition) => {
  if (is === 'text') {
    if (bodyMatch(value).path) throw wrong(`${value} asks for a value of the body, not for a text`);
    return value;
  }
  const word = `${name.trim()}=${value}`;
  if (!bodyMatch(word).path) throw wrong(noPath(name));
  return word;
};

/**
 * The words a form's changes are: `set=` for each, a header of the answer as well. One that reads as no header of a
 * `set=`, as with a space in its name, stands in `header=` with each after it: the later of two wins, there as here.
 */
function changeWords(rows: RuleChange[]): Args {
  const set: string[] = [];
  const header: string[] = [];
  for (const row of rows) {
    const name = (row.name ?? '').trim();
    const start = {
      value: `${name}=`,
      request: `request ${name}: `,
      answer: `${name}: `,
      status: '',
    };
    const word = `${start[row.is]}${row.value}`;
    const read = changed(word);
    const reads = read?.is === row.is && read.name === name;
    if (row.is === 'answer' && (!reads || header.length > 0)) header.push(headerWord(row));
    else if (reads) set.push(word);
    else throw wrong(row.is === 'value' ? noPath(name) : noHeader(name));
  }
  // with no `set=` beside them they are an answer of the rule's own, and its request would reach no server
  if (set.length === 0)
    throw wrong(
      header.length > 0
        ? noHeader(rows.at(-1)?.name)
        : 'say what it changes: a value of the body, or a header',
    );
  return { set, ...(header.length > 0 && { header }) };
}

/** A rule's own headers, the one that names its type as `type=` where no other word says it. */
function answerHeaders(rows: { name: string; value: string }[], spare: boolean): Args {
  const types = rows.filter((r) => /^content-type$/i.test(r.name.trim()));
  const type =
    !spare && types.length === 1 && types[0]?.name.trim() === TYPE ? types[0] : undefined;
  const rest = rows.filter((r) => r !== type).map(headerWord);
  return { ...(type && { type: type.value }), ...(rest.length > 0 && { header: rest }) };
}

function bodyWord({ body, file }: RuleForm): Args {
  if (file !== undefined) return { body: `@${file}` };
  if (body === undefined) return {};
  if (body.length > 1 && body.startsWith('@'))
    throw wrong('a body that starts with @ is read as the name of a file');
  return { body };
}

/** The words with no field, as a line has them: refused where one has a field, as two would then say one thing. */
function alsoWords(form: RuleForm): Args {
  if (!form.also?.length) return {};
  // with something to do, as they are no rule by themselves
  const { request: _, delayMs: __, ...words } = ruleStep(`* delayMs=0 ${form.also.join(' ')}`).args;
  const twice = Object.entries(words).find(([k]) => FIELDS.includes(k) && !SPARE.includes(k));
  if (twice) throw wrong(`${lineOf(Object.fromEntries([twice]))} has a field of its own`);
  // a type is an answer's own
  return Object.fromEntries(
    Object.entries(words).filter(([k]) => k !== 'type' || form.does === 'answer'),
  );
}

/** A part of a form with the words that say it: what of the form they are made from, and the words made anew. */
type Part = { of: unknown; words: string[]; make: () => Args };

function partsOf(form: RuleForm): Part[] {
  const { does, conditions = [] } = form;
  const host = form.host.trim();
  const typed = (k: 'method' | 'fail' | 'to' | 'holdMs' | 'delayMs' | 'times' | 'status'): Part => {
    const v = form[k]?.trim();
    return { of: v, words: [k], make: () => wordOf(k, v) };
  };
  const rows = (
    is: RuleCondition['is'][],
    word: string,
    make: (c: RuleCondition[]) => Args,
  ): Part => {
    // in the order they stand
    const of = conditions.filter((c) => is.includes(c.is));
    return { of, words: [word], make: () => (of.length > 0 ? make(of) : {}) };
  };
  const changes = form.changes ?? [];
  const status = changes
    .filter((c) => c.is === 'status')
    .at(-1)
    ?.value.trim();
  const rest = changes.filter((c) => c.is !== 'status');
  const deed: Record<RuleForm['does'], Part[]> = {
    answer: [
      typed('status'),
      {
        of: form.headers ?? [],
        words: ['type', 'header'],
        make: () => answerHeaders(form.headers ?? [], 'type' in alsoWords(form)),
      },
      { of: [form.body, form.file], words: ['body'], make: () => bodyWord(form) },
    ],
    change: [
      { of: status, words: ['status'], make: () => wordOf('status', status) },
      { of: rest, words: ['set', 'header'], make: () => changeWords(rest) },
    ],
    fail: [typed('fail')],
    send: [typed('to')],
    pause: [
      {
        of: form.at,
        words: ['hold'],
        make: () => ({ hold: form.at === 'answer' ? 'answer' : true }),
      },
      typed('holdMs'),
    ],
    wait: [],
  };
  return [
    {
      of: [host, form.path],
      words: ['request'],
      make: () => {
        const path = form.path?.trim() ?? '';
        if (host.includes('/')) throw wrong(`${host} is no host: its path has a field of its own`);
        // one after the other in a line, a path with no / would be the end of the host
        if (path && !path.startsWith('/')) throw wrong(`a path starts with /: ${path}`);
        return { request: `${host}${path}` };
      },
    },
    typed('method'),
    rows(['query'], 'query', (of) => ({
      query: of.map((c) => `${inQuery(c.name ?? '')}=${inQuery(c.value)}`).join('&'),
    })),
    rows(['header'], 'when', (of) => ({ when: of.map(headerWord) })),
    rows(['text', 'value'], 'has', (of) => ({ has: of.map(holdsWord) })),
    rows(['operation'], 'op', ([one, ...more]) => {
      if (more.length > 0) throw wrong('a request names one GraphQL operation');
      return { op: one?.value.trim() ?? '' };
    }),
    ...deed[does],
    typed('delayMs'),
    typed('times'),
  ];
}

/**
 * The line of the rule a form's fields make, as the op writes it; refused in the op's words where they make none. With
 * `was`, the line of the rule the form was opened on, each part that says what it said there keeps that rule's own words:
 * a rule changed in one place is the same in every other, and one not changed is that rule, its id and its count with it.
 */
export function formLine(form: RuleForm, was?: string): string {
  const before = was === undefined ? {} : ruleStep(was).args;
  const old = was === undefined ? [] : partsOf(ruleForm(was));
  const words = partsOf(form).map((part) => {
    const same = old.find((o) => isDeepStrictEqual(o.words, part.words));
    if (!same || !isDeepStrictEqual(told(same.of), told(part.of))) return part.make();
    return Object.fromEntries(
      part.words.flatMap((w) => (before[w] === undefined ? [] : [[w, before[w]]])),
    );
  });
  const own = Object.assign({}, ...words) as Args;
  // what its fields say stands, whatever a word with none says of the same
  const args: Args = { ...alsoWords(form), ...own, ...(before.off === true && { off: true }) };
  // in the order the rule had them, and what is new to it after
  const order = [...new Set([...Object.keys(before), ...Object.keys(args)])];
  const line = lineOf(
    Object.fromEntries(order.flatMap((k) => (args[k] === undefined ? [] : [[k, args[k]]]))),
  );
  mockRule(ruleStep(line));
  return ruleLine(line);
}
