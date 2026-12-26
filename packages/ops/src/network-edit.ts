import { readFileSync } from 'node:fs';
import { callClient, NETWORK_FAILS, type NetworkFail } from '@appdyno/core';
import { changeOf, setIn, type BodySet } from '@appdyno/flows';
import { WINDOW } from './context-options.js';
import { fileInside } from './network-rules.js';
import type { Policy } from './policy.js';
import { ToolError } from './tool.js';

/**
 * The most edits one call makes, of an agent's and of a window's, where each header a person pasted is one; and the
 * longest: a body's text to the cap a hold keeps.
 */
const MAX_EDITS = 20;
const MAX_WRITTEN = 200;
const MAX_EDIT = 4 * 1024 * 1024;

export const EDIT_FORMS =
  'method=PUT, path=/v2/items?page=2, query=page=2, status=503, body=text or body=@file, "Name: value" (a header; "Name:" takes it out), data.items[0].id=7 (a value of a JSON body), fail=offline|timeout|reset|dns|tls|stall|cut';

/** What one call's edits change: by name, a header given no value taken out. */
export type Edits = {
  method?: string;
  path?: string;
  query?: string;
  status?: number;
  body?: string;
  fail?: NetworkFail;
  headers: Record<string, string>;
  fields: BodySet[];
};

/** A request or an answer as an edit changes it: an address, a status, headers, and its body's text where it has one. */
export type Edited = {
  method?: string;
  url?: string;
  status?: number;
  headers: Record<string, string>;
  body?: string;
  /** Its body's size, which says there is one where its text was not kept. */
  size: number;
};

const TOKEN = /^[!#$%&'*+.^_`|~\w-]+$/;

/**
 * Headers an edit does not set: the host a request goes to, which would send its credentials to another site on the
 * same address, its length, which follows its body, and those of one hop.
 */
const FIXED =
  /^(host|content-length|connection|keep-alive|proxy-connection|proxy-authorization|proxy-authenticate|te|trailer|transfer-encoding|upgrade)$/i;

const wrong = (what: string) => new ToolError(what, 'INVALID_ARGUMENT', `an edit is ${EDIT_FORMS}`);

/** Refuses a text that holds a value as an answer hides it, which a server would get as those three dots. */
export function noneHidden(text: string) {
  if (!text.includes('•••')) return text;
  throw new ToolError(
    '••• stands for a value that an answer hides, and is no value to send',
    'INVALID_ARGUMENT',
    'leave it out of edit: what is not edited goes as the app sent it',
  );
}

/**
 * The words of `edit` as what they change. `body=@file` reads that file where a tool reads; a word of none of the forms
 * is refused, naming them.
 */
export function editsOf(policy: Policy, words: string[] = []): Edits {
  const most = callClient() === WINDOW ? MAX_WRITTEN : MAX_EDITS;
  if (words.length > most) throw wrong(`${words.length} edits: at most ${most}`);
  const e: Edits = { headers: {}, fields: [] };
  for (const word of words) {
    if (word.length > MAX_EDIT) throw wrong('an edit is at most 4 MB');
    noneHidden(word);
    const [, key, value = ''] = /^(method|path|query|status|body|fail)=([\s\S]*)$/.exec(word) ?? [];
    if (key === 'method') {
      if (!TOKEN.test(value)) throw wrong(`method is a word: ${value}`);
      e.method = value.toUpperCase();
    } else if (key === 'path') {
      if (!value.startsWith('/') || value.startsWith('//'))
        throw wrong(`path starts with one /, on the same host: ${value}`);
      e.path = value;
    } else if (key === 'query') e.query = value.replace(/^\?/, '');
    else if (key === 'status') {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 100 || n > 599)
        throw wrong(`status is from 100 to 599: ${value}`);
      e.status = n;
    } else if (key === 'body')
      e.body = value.startsWith('@')
        ? noneHidden(readFileSync(fileInside(policy, value.slice(1)), 'utf8'))
        : value;
    else if (key === 'fail') {
      const f = NETWORK_FAILS.find((w) => w === value);
      if (!f) throw wrong(`fail is ${NETWORK_FAILS.join(', ')}: ${value}`);
      e.fail = f;
    } else {
      const change = changeOf([word]);
      if ('wrong' in change || change.request) throw wrong(`not an edit: ${word}`);
      const fixed = Object.keys(change.headers ?? {}).find((h) => FIXED.test(h));
      if (fixed)
        throw wrong(
          `${fixed} is not edited: it follows the request's own host, body and connection`,
        );
      Object.assign(e.headers, change.headers);
      e.fields.push(...(change.fields ?? []));
    }
  }
  return e;
}

/** What the edits change, by name, as a line says it. */
export function editNames(e: Edits) {
  return [
    ...(['method', 'path', 'query', 'status'] as const).filter((k) => e[k] !== undefined),
    ...Object.keys(e.headers).map((h) => (e.headers[h] === '' ? `${h} taken out` : h)),
    ...(e.body !== undefined || e.fields.length > 0 ? ['body'] : []),
  ];
}

/**
 * A request, or an answer with `answer`, with the edits made; refused where an edit is not of it, or where its body is
 * to change and cannot be: not text, not JSON, or with no such path. A path or query stays on the request's own host.
 */
export function edited(side: Edited, e: Edits, answer = false): Edited {
  const of = answer ? ['method', 'path', 'query'] : ['status'];
  const stray = of.filter((k) => e[k as keyof Edits] !== undefined);
  if (stray.length > 0)
    throw wrong(
      `${stray.join(', ')} ${answer ? "are a request's" : "is an answer's"}, not this one's`,
    );
  // a body given in its place goes as it is, under no header that says it is compressed
  const kept = Object.entries(side.headers).filter(
    ([k]) => e.body === undefined || !/^content-encoding$/i.test(k),
  );
  const out: Edited = { ...side, headers: Object.fromEntries(kept) };
  if (e.method) out.method = e.method;
  if (e.status !== undefined) out.status = e.status;
  if ((e.path !== undefined || e.query !== undefined) && side.url) {
    const was = new URL(side.url);
    const url = new URL(e.path ?? `${was.pathname}${was.search}`, was);
    if (e.query !== undefined) url.search = e.query;
    if (url.origin !== was.origin) throw wrong(`path stays on ${was.host}`);
    out.url = url.href;
  }
  for (const [name, value] of Object.entries(e.headers))
    out.headers = {
      ...Object.fromEntries(
        Object.entries(out.headers).filter(([k]) => k.toLowerCase() !== name.toLowerCase()),
      ),
      ...(value !== '' && { [name]: value }),
    };
  if (e.body !== undefined) out.body = e.body;
  if (e.fields.length > 0) {
    if (out.body === undefined)
      throw wrong(
        side.size > 0
          ? 'its body is not text, or over what is kept: give it whole with body='
          : 'it has no body: give one with body=',
      );
    const made = setIn(out.body, e.fields);
    if ('unset' in made) throw wrong(`${made.unset}: give it whole with body=`);
    out.body = made.body;
  }
  if (out.body !== undefined) out.size = Buffer.byteLength(out.body);
  return out;
}
