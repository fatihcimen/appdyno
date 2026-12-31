import { nextStep } from '@appdyno/core';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { mockRule, stepLine } from '@appdyno/flows';
import { mockLine } from './flow/op-call.js';
import { defined } from './flow/shared.js';
import { fits, type Filter } from './network-answer.js';
import { isCut, keptOf } from './network-kept.js';
import { HAR_DIR } from './network-save.js';
import { bodyOperation } from './network-graphql.js';
import { answersOf, firstOf, inTurnSaid, wordsOf, type Answered } from './network-har-keys.js';
import type { HarEntry } from './network-har.js';
import { headersGiven } from './network-har-given.js';
import { eachEntry } from './network-har-walk.js';
import { fileInside, MAX_RULES, placed, ruleStep } from './network-rules.js';
import type { Policy } from './policy.js';
import { ToolError } from './tool.js';
import { inside, writeInside } from './writes.js';

/** A HAR read whole to make rules of: past this it is a proxy's session, and a part of it is what a run replays. */
const MAX_HAR_BYTES = 64 * 1024 * 1024;

/**
 * The requests of a HAR to make rules of, each once and in its order, as `read` lists them, so that both give one the
 * same place. A file past `MAX_HAR_BYTES` is refused with none of it read, as is one that is no HAR, and one whose list
 * is not all there.
 */
export async function requestsOf(file: string): Promise<HarEntry[]> {
  if ((await stat(file)).size > MAX_HAR_BYTES)
    throw new ToolError(
      `${file} is over ${MAX_HAR_BYTES / 1024 / 1024} MB: save the part to replay`,
      'UNSUPPORTED',
    );
  const entries: HarEntry[] = [];
  const lacks = await eachEntry(file, (e) => {
    entries.push(e);
    return false;
  }).catch((e: unknown) => {
    const why = /^not a HAR file: (.*)/s.exec((e as Error).message)?.[1];
    throw why === undefined ? e : new ToolError(`${file} is no HAR: ${why}`, 'INVALID_ARGUMENT');
  });
  if (lacks)
    throw new ToolError(`not all requests of ${file} can be read: ${lacks}`, 'INVALID_ARGUMENT');
  return entries;
}

/** Rules made of answers, each as its line, and what is to be known of them. */
export type Made = { lines: string[]; notes: string[] };

const slug = (text: string) =>
  text
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'root';

const extension = (type = '') =>
  /json/i.test(type) ? 'json' : /xml/i.test(type) ? 'xml' : /html/i.test(type) ? 'html' : 'txt';

/**
 * A body's file, where one with the same bytes is not there already: a replay that runs a file again writes nothing,
 * and an app reading it meanwhile, on another device of a parallel run, never reads it half written.
 */
function bodyFile(policy: Policy, file: string, body: string, overwrite: boolean | undefined) {
  const same = overwrite && existsSync(file) && readFileSync(file, 'utf8') === body;
  return same ? inside(policy, file) : writeInside(policy, file, body, overwrite);
}

/** The charset a type names, where it is another than a rule's file is written in. */
const CHARSET = /(;\s*charset\s*=\s*)(?!"?utf-8\b)("[^"]*"|[^;\s]*)/i;

/**
 * The line of a rule that answers a request as it was answered: by its method, host and path, the pairs of its query
 * and what its body held that tell it apart where it has them, and the GraphQL operation it named; the answer's status
 * and type, the headers `headersGiven` keeps, and its body in a file of that name, which the rule reads at each request.
 */
function ruleOf(
  policy: Policy,
  r: Omit<Answered, 'method'> & { method: string | undefined },
  file: string,
  overwrite: boolean | undefined,
) {
  const body =
    r.body === undefined || r.body === ''
      ? undefined
      : bodyFile(policy, `${file}.${extension(r.type)}`, r.body, overwrite);
  return stepLine({
    action: 'mock',
    line: 0,
    flags: [],
    args: defined({
      ...wordsOf(new URL(r.url)),
      // GET too: a rule with no method takes every one, so a POST would get what a GET was answered
      method: r.method,
      query: r.query,
      op: r.op,
      has: r.has,
      status: r.status,
      type: body ? r.type?.replace(CHARSET, '$1utf-8') : r.type,
      header: r.header,
      body: body && `@${body}`,
      times: r.times,
      turn: r.turn,
    }),
  }).replace(/^mock /, '');
}

const typeOf = (headers: Record<string, string> = {}) =>
  Object.entries(headers).find(([name]) => /^content-type$/i.test(name))?.[1];

/**
 * A rule of one captured request's answer. Its body goes to a file cleaned as an answer is, so that a credential the
 * server sent is in no file of the project; one kept only in part makes no rule, as half an answer is none.
 */
export function ruleFromRequest(
  policy: Policy,
  e: NetworkEntry,
  d: NetworkDetail | undefined,
  clean: (text: string) => string,
  overwrite: boolean | undefined,
): Made {
  const id = e.id ?? 0;
  if (e.inFlight || !e.status || !e.url)
    throw new ToolError(`request ${id} got no answer to make a rule of`, 'INVALID_ARGUMENT');
  const body = d?.responseBody;
  const size = d?.responseBodySize ?? 0;
  if (body !== undefined && isCut(body, size))
    throw new ToolError(
      `request ${id} answered ${keptOf(body, size)}: half an answer makes no rule`,
      'UNSUPPORTED',
      'save the whole answer to a file and give a rule with body=@file',
    );
  const cleaned = body === undefined ? undefined : clean(body);
  const u = new URL(e.url);
  const line = ruleOf(
    policy,
    {
      method: e.method,
      url: e.url,
      status: e.status,
      type: typeOf(d?.responseHeaders),
      header: headersGiven(e.status, d?.responseHeaders ?? {}, clean),
      body: cleaned,
      op: e.method === 'GET' ? undefined : bodyOperation(d?.requestBody),
    },
    join(HAR_DIR, `mock-${slug(`${u.host}${u.pathname}`)}-${id}`),
    overwrite,
  );
  return {
    lines: [line],
    notes: [
      ...(!d
        ? [
            `its body was not kept (${nextStep('capture_network', { action: 'start', bodies: true })}): the rule answers with none`,
          ]
        : body === undefined && size > 0
          ? ['its body is no text and was not kept: the rule answers with none']
          : []),
      ...(e.error ? ['it broke on its way: the rule answers with as much as came'] : []),
      ...(cleaned !== body
        ? ['what names a credential in the body is hidden in the file (•••)']
        : []),
    ],
  };
}

/** A HAR or a scenario's rules by the name a client gave: by a bare name it is where `save` puts a HAR by a bare name. */
const harName = (name: string) => {
  const saved = join(HAR_DIR, name);
  return !existsSync(resolve(name)) && existsSync(resolve(saved)) ? saved : name;
};

/** That HAR's file, its links followed, as a flow's step names one a call read already. */
export const harFile = (name: string) => placed(harName(name));

/**
 * Where the bodies of a HAR's rules are written: a folder of its name, by its path from the folder the run started in,
 * so that two `smoke.har` in two folders write two. A long one keeps its end, where two paths differ, and a hash of it
 * whole.
 */
export const bodiesOf = (file: string) => {
  const from = relative(process.cwd(), file).replace(/\.har$/i, '');
  const own = from.startsWith(`${HAR_DIR}${sep}`) ? from.slice(HAR_DIR.length + 1) : from;
  const name = from.startsWith('..') ? file.replace(/\.har$/i, '') : own;
  const whole = name.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'root';
  const hash = createHash('sha256').update(name).digest('hex').slice(0, 8);
  return join(HAR_DIR, whole.length <= 60 ? whole : `${whole.slice(-51)}-${hash}`);
};

/**
 * A rule for each answer of a HAR file a replay tells apart (`answersOf`), the ones asked for where a part of an
 * address, a method or a status narrows them: a request answered in turn is answered in that order, one asked with
 * several queries has a rule for each, as has each GraphQL operation sent to one address, by the name its body gave,
 * and each body that held other values where a request was sent with several. Where what no rule takes fails
 * (`unmatched`), a body such a request was never sent with has none. The bodies go to a folder of the file's name,
 * written where they changed, as a flow that replays it runs more than once.
 */
export async function rulesFromHar(
  policy: Policy,
  name: string,
  asked: Filter,
  clean: (text: string) => string,
  unmatched?: 'pass' | 'fail',
): Promise<Made> {
  const file = fileInside(policy, harName(name));
  const entries = await requestsOf(file);
  // words copied from an answer hold `•••` where the file may have the value: they are looked for as it was shown
  const shown = asked.contains?.includes('•••');
  const { answers, binary, silent, astray, part, bare, inOrder, blind, inTurn, lent } = answersOf(
    entries,
    clean,
    (r) =>
      fits(shown ? { ...r, url: clean(r.url) } : r, {
        contains: asked.contains,
        method: asked.method,
        status: asked.status,
      }),
    unmatched === 'fail',
    MAX_RULES,
  );
  if (answers.length === 0)
    throw new ToolError(
      `${file} has no answered request${(asked.contains ?? asked.method ?? asked.status) ? ' that fits' : ''}`,
      'NOT_FOUND',
    );
  if (answers.length > MAX_RULES) {
    // with a rule for each answer in turn, the request that has the most of them is what to leave out
    const [longest] = inOrder.toSorted((a, b) => b.answers.length - a.answers.length);
    const of = longest ? 'answers to give' : 'different requests';
    throw new ToolError(
      `${file} has ${answers.length} ${of}${longest ? `, ${longest.answers.length} of them to ${longest.request} in turn` : ''}, and a capture holds ${MAX_RULES} rules: contains, method or status narrows them`,
      'INVALID_ARGUMENT',
    );
  }
  const dir = bodiesOf(file);
  const lines = answers.map((r, i) =>
    ruleOf(policy, r, join(dir, `${i + 1}-${slug(new URL(r.url).pathname)}`), true),
  );
  return {
    lines,
    notes: [
      `${lines.length} ${lines.length === 1 ? 'rule' : 'rules'} from ${file}, their bodies in ${dir}`,
      ...(binary > 0 ? [`${binary} bodies are no text: those rules answer with none`] : []),
      ...(part.length > 0
        ? [
            `the file holds only a part of what these were answered, given as it is: ${firstOf(part)}`,
          ]
        : []),
      ...(bare.length > 0
        ? [`the file does not hold what these were answered, given with no body: ${firstOf(bare)}`]
        : []),
      ...(answers.some((r) => [r.body, ...(r.header ?? [])].some((t) => t?.includes('•••')))
        ? ['what was hidden when it was saved (•••) is answered as it is written']
        : []),
      ...(inOrder.length > 0
        ? [
            `answered in the file's order, ${unmatched === 'fail' ? 'each once' : 'the last from there on'}: ${inTurnSaid(inOrder)}`,
          ]
        : []),
      ...(blind.length > 0
        ? [
            `no rule can tell these apart, though their bodies or queries differ, so they are answered in that order whichever comes: ${firstOf(blind.map((b) => b.request))}`,
          ]
        : []),
      ...(inTurn.length > 0
        ? [
            `a rule gives one answer, the last, and these got others before it: ${inTurnSaid(inTurn)}`,
          ]
        : []),
      ...(lent.length > 0
        ? [
            `a body the file does not have is answered as the last one was: ${firstOf(lent)}; with unmatched=fail it is answered by no rule`,
          ]
        : []),
      ...(silent > 0
        ? [
            `${silent} request${silent === 1 ? '' : 's'} got no answer and ha${silent === 1 ? 's' : 've'} no rule`,
          ]
        : []),
      ...(astray > 0
        ? [
            `${astray} request${astray === 1 ? ' has an address that cannot be read and has' : 's have addresses that cannot be read and have'} no rule`,
          ]
        : []),
    ],
  };
}

/** The most bytes of a scenario's file: it is the lines of its rules. */
const MAX_RULES_BYTES = 256 * 1024;

/**
 * The rules of a scenario's file, `.rules`: a rule's line each, as a `mock` step's words after `mock`, a blank line and
 * one that starts with `#` passed over. A file a rule answers with (`body=@file`) is found from the file's folder, as a
 * flow's is from its own.
 */
export function rulesFromFile(policy: Policy, name: string): Made {
  const file = fileInside(policy, harName(name));
  if (statSync(file).size > MAX_RULES_BYTES)
    throw new ToolError(
      `${file} is over ${MAX_RULES_BYTES / 1024} kB: a scenario is its rules' lines`,
      'UNSUPPORTED',
    );
  const lines = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .flatMap((text, i) =>
      text.trim() && !text.trim().startsWith('#') ? [{ text, n: i + 1 }] : [],
    );
  if (lines.length === 0) throw new ToolError(`${file} holds no rule`, 'NOT_FOUND');
  if (lines.length > MAX_RULES)
    throw new ToolError(
      `${file} has ${lines.length} rules, and a capture holds ${MAX_RULES}`,
      'INVALID_ARGUMENT',
    );
  const made = lines.map(({ text, n }) => {
    try {
      const st = { ...ruleStep(text), file, line: n };
      mockRule(st);
      return mockLine(st, { file });
    } catch (e) {
      const own = e instanceof ToolError ? e : undefined;
      throw new ToolError(
        `${file}:${n}: ${(e as Error).message}`,
        own?.code ?? 'INVALID_ARGUMENT',
        own?.hint,
      );
    }
  });
  return {
    lines: made,
    notes: [`${made.length} ${made.length === 1 ? 'rule' : 'rules'} from ${file}`],
  };
}
