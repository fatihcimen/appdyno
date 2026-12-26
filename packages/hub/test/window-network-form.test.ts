import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mockRule, stepLine, type FlowStep } from '@appdyno/flows';
import { ruleId, ruleLine, ruleStep } from '@appdyno/ops';
import { describe, expect, it } from 'vitest';
import { formLine, ruleForm, type RuleForm } from '../src/window-network-form.js';

const root = join(import.meta.dirname, '../../..');

type Args = FlowStep['args'];
type Option = { word: string; args: Args };

/** A rule's words as its line, as a client or a command line writes it. */
const lineOf = (args: Args) =>
  stepLine({ action: 'mock', line: 0, flags: [], args }).replace(/^mock /, '');
const argsOf = (line: string) => ruleStep(line).args;
const reads = (args: Args) => {
  try {
    ruleId(lineOf(args));
    return true;
  } catch {
    return false;
  }
};
/** What a rule does and takes, by whatever words: its id is of the words themselves. */
const means = (line: string) => ({ ...mockRule(ruleStep(line)), id: undefined });
/** A form as it goes to a window and comes back. */
const sent = (form: RuleForm) => JSON.parse(JSON.stringify(form)) as RuleForm;

const options = (word: string, values: Args[string][]): Option[] =>
  values.map((v) => ({ word, args: { [word]: v } }));

/** Each word a rule has, with values as a client writes them: those that ask, and those that say what is done. */
const ASKS: Option[] = [
  ...options('request', ['API.test', 'api.test:8080/v1/items*', '*/my path/ı?x=1', '*']),
  ...options('method', ['post', 'GET', 'PROPFIND']),
  ...options('query', ['page=2', 'a=1&b=two%20words&a=3&c=', 'q=a%26b%3Dc+d', '', '&x=1&&y=2&']),
  ...options('regex', ['/v\\d+/[a-z ]+"?']),
  ...options('op', ['GetCart']),
  ...options('has', [['name=Ada'], ['plain "text"', 'items[0].id=7', 'a b=c', 'data.on=', '=x']]),
  ...options('when', [['X-Api: 2*'], ['accept:*json*', 'X-Empty:', 'accept: a:b']]),
  ...options('times', [1, 3]),
  ...options('turn', [2]),
  ...options('off', [true]),
];
const DOES: Option[] = [
  ...options('status', [503]),
  ...options('type', ['text/html; charset=utf-8', '']),
  ...options('header', [
    ['X-A: 1', 'Set-Cookie:a=b; c'],
    ['content-type: a/b', 'X-A: 1', 'X-A: 2'],
    ['Content-Type: a/b', 'My Header: x'],
  ]),
  ...options('body', [
    '{"a":1,"b":[true]}',
    'text with "quotes", \\ and\nlines \t# = é ı',
    '',
    '@',
    '@cart.json',
    '@/tmp/my file.json',
  ]),
  ...options('set', [
    ['data.items[0].name=Tea'],
    ['n=12', 't="12"', 'o={"a": 1}', 'e=', 'X-A: b=c ', 'request X-B: 2', 'request  X-C:3'],
  ]),
  ...options('fail', ['offline', 'timeout', 'reset', 'dns', 'tls', 'stall', 'cut']),
  ...options('to', ['localhost', 'http://127.0.0.1:8080', 'staging.test:444']),
  ...options('hold', [true, 'request', 'answer']),
  ...options('holdMs', [1000, 45_500]),
  ...options('delayMs', [0, 300]),
];

/** What makes a rule of words that say nothing by themselves. */
const LEAST: Args[] = [{}, { status: 404 }, { hold: 'answer' }, { set: ['a=1'] }];

/** The rules of each option alone, on a request and with something to do where it has none, and of each two together. */
const rulesOf = (all: Option[]): Args[] => {
  const some = new Map<string, Args>();
  const add = (...of: Option[]) => {
    const own = Object.assign({}, ...of.map((o) => o.args)) as Args;
    // a word that says nothing by itself stands with the least that makes a rule of it
    for (const with_ of LEAST) {
      const args = { request: 'api.test', ...with_, ...own };
      if (!reads(args)) continue;
      some.set(JSON.stringify(args), args);
      return;
    }
  };
  for (const one of all) add(one);
  all.forEach((one, i) => {
    for (const other of all.slice(i + 1)) if (other.word !== one.word) add(one, other);
  });
  return [...some.values()];
};
const RULES = rulesOf([...ASKS, ...DOES]);

describe("a rule as a form's fields", () => {
  it('is tried with every word a rule has', () => {
    const specs = readFileSync(join(root, 'packages/flows/src/specs.ts'), 'utf8');
    const own = /\n {2}mock: \{(.*?)\n {2}\},/s.exec(specs)?.[1] ?? '';
    const words = new Set([...own.matchAll(/'(\w+)\??'/g)].map((m) => String(m[1])));
    // these two are a step's that is no rule: a file's rules, and what becomes of the rest
    for (const no of ['from', 'unmatched']) expect(words.delete(no)).toBe(true);
    expect([...new Set(RULES.flatMap((args) => Object.keys(args)))].sort()).toEqual(
      [...words].sort(),
    );
    expect(RULES.length).toBeGreaterThan(900);
  });

  it('goes to a form and back with each of its words as it was written, alone and in pairs', () => {
    for (const args of RULES) {
      const line = lineOf(args);
      const back = formLine(sent(ruleForm(line)), line);
      expect(back).toBe(ruleLine(line));
      expect(ruleId(back), line).toBe(ruleId(line));
    }
  });

  it("is what the window's own test takes to its form and back", async () => {
    // each word alone with each of its values, and each two words together
    const all = [...ASKS, ...DOES];
    const first = all.filter((o, i) => all.findIndex((other) => other.word === o.word) === i);
    const alone = all.flatMap((o) => rulesOf([o]));
    const lines = new Set([...alone, ...rulesOf(first)].map(lineOf));
    const forms = [...lines].map((line) => JSON.stringify({ line, form: ruleForm(line) }));
    await expect(`${forms.join('\n')}\n`).toMatchFileSnapshot(
      join(root, 'mac/Viewer/fixtures/rule-forms.jsonl'),
    );
  });

  it('means the same as a new rule made of the form', () => {
    for (const args of RULES) {
      const line = lineOf(args);
      const { off: _, ...on } = means(line);
      expect(means(formLine(sent(ruleForm(line)))), line).toEqual({ ...on, id: undefined });
    }
  });

  it('keeps every other word where one field changes', () => {
    /** A field changed as a person changes it, and the words of the line that are its own. */
    const edits: [string, string[], (f: RuleForm) => RuleForm][] = [
      ['host', ['request'], (f) => ({ ...f, host: 'other.test' })],
      ['method', ['method'], (f) => ({ ...f, method: 'PATCH' })],
      ['times', ['times'], (f) => ({ ...f, times: '7' })],
      ['delay', ['delayMs'], (f) => ({ ...f, delayMs: '1234' })],
      [
        'a query item',
        ['query'],
        (f) => ({
          ...f,
          conditions: [...(f.conditions ?? []), { is: 'query', name: 'k&', value: 'v+ =' }],
        }),
      ],
      [
        'a header asked for',
        ['when'],
        (f) => ({
          ...f,
          conditions: [{ is: 'header', name: 'X-K', value: 'v*' }, ...(f.conditions ?? [])],
        }),
      ],
      [
        'a text asked for',
        ['has'],
        (f) => ({ ...f, conditions: [...(f.conditions ?? []), { is: 'text', value: 'more' }] }),
      ],
    ];
    for (const args of RULES) {
      const line = lineOf(args);
      for (const [field, own, edit] of edits) {
        const now = argsOf(formLine(sent(edit(ruleForm(line))), line));
        const rest = (of: Args) =>
          Object.fromEntries(Object.entries(of).filter(([k]) => !own.includes(k)));
        expect(rest(now), `${field}: ${line}`).toEqual(rest(argsOf(line)));
        for (const word of own) expect(now[word], `${field}: ${line}`).not.toEqual(args[word]);
      }
    }
  });

  it('refuses a text that a rule would read as the value at a path', () => {
    const form = (value: string): RuleForm => ({
      host: 'api.test',
      does: 'answer',
      status: '500',
      conditions: [{ is: 'text', value }],
    });
    expect(() => formLine(form('status=ok'))).toThrow(
      'status=ok asks for a value of the body, not for a text',
    );
    // one that is no path is a text whatever it holds
    expect(argsOf(formLine(form('"status":"a=b"'))).has).toEqual(['"status":"a=b"']);
  });

  it('changes what a rule answers in one place and keeps the rest of its answer', () => {
    const line =
      'api.test/a query="q=a%26b" status=200 type=application/json header="X-A: 1" body="{\\"a\\":1}" turn=2 off';
    const was = means(line);
    const form = ruleForm(line);
    expect(form).toEqual({
      host: 'api.test',
      path: '/a',
      conditions: [{ is: 'query', name: 'q', value: 'a&b' }],
      does: 'answer',
      status: '200',
      headers: [
        { name: 'Content-Type', value: 'application/json' },
        { name: 'X-A', value: '1' },
      ],
      body: '{"a":1}',
      also: ['turn=2'],
    });
    const more = formLine(
      { ...form, headers: [...(form.headers ?? []), { name: 'X-B', value: '2' }] },
      line,
    );
    expect(means(more)).toEqual({ ...was, headers: { ...was.headers, 'X-B': '2' } });
    expect(means(formLine({ ...form, body: '{"a":2}' }, line))).toEqual({
      ...was,
      body: '{"a":2}',
    });
    // and its file, or its text in a file's place
    expect(argsOf(formLine({ ...form, body: undefined, file: 'cart one.json' }, line)).body).toBe(
      '@cart one.json',
    );
  });

  it('turns to another deed with what it asks for kept, and what the old deed said left out', () => {
    const line = 'api.test/a method=POST when="X-Api:2*" status=503 body=x times=2 turn=1';
    const { host, path, method, conditions, times, also } = ruleForm(line);
    const form: RuleForm = {
      host,
      path,
      method,
      conditions,
      times,
      also,
      does: 'fail',
      fail: 'dns',
    };
    expect(argsOf(formLine(form, line))).toEqual({
      request: 'api.test/a',
      method: 'POST',
      when: ['X-Api:2*'],
      fail: 'dns',
      times: 2,
      turn: 1,
    });
    // a type no answer of its own is left to have goes with that answer
    const typed = 'a.test header="Content-Type: a/b" type=c/d';
    expect(ruleForm(typed).also).toEqual(['type=c/d']);
    expect(argsOf(formLine({ ...ruleForm(typed), does: 'fail', fail: 'tls' }, typed))).toEqual({
      request: 'a.test',
      fail: 'tls',
    });
  });

  it('says what is no rule in a word a person reads, and never writes another rule in its place', () => {
    const say = (form: RuleForm) => () => formLine(form);
    expect(say({ host: 'a.test', does: 'answer' })).toThrow('say what it does');
    expect(say({ host: 'a.test', does: 'answer', status: 'two' })).toThrow(/status/);
    expect(say({ host: '', path: '/x', does: 'answer', status: '200' })).toThrow(/request/);
    // a text that would be read as a file's name, and a word that would be read as another
    expect(say({ host: 'a.test', does: 'answer', body: '@home' })).toThrow('starts with @');
    expect(say({ host: 'a/b', path: '/x', does: 'answer', status: '200' })).toThrow('host');
    expect(say({ host: 'a.test', path: 'x', does: 'answer', status: '200' })).toThrow(
      'starts with /',
    );
    const twice = [
      { is: 'operation' as const, value: 'A' },
      { is: 'operation' as const, value: 'B' },
    ];
    expect(say({ host: 'a.test', conditions: twice, does: 'fail', fail: 'dns' })).toThrow('one');
    expect(
      say({ host: 'a.test', does: 'change', changes: [{ is: 'value', name: 'a b', value: '1' }] }),
    ).toThrow('a b');
    expect(
      say({ host: 'a.test', does: 'change', changes: [{ is: 'answer', name: 'a=b', value: '1' }] }),
    ).toThrow('a=b');
    expect(say({ host: 'a.test', does: 'wait', delayMs: '5', also: ['status=200'] })).toThrow(
      'status=200',
    );
  });
});
