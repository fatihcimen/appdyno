import { cleanHeaders, detailOf, reasonOf, type HarEntry } from './network-har.js';
import { queryKeys } from './network-har-tells.js';
import { isCut } from './network-kept.js';

type Clean = (text: string) => string;

/**
 * The headers of an answer that a rule gives beside its type, as `header=` takes each: where a redirect leads, and which
 * part of a file a part of it is, without which either is read wrongly. What names a credential in one is hidden.
 */
export function headersGiven(status: number, headers: Record<string, string>, clean: Clean) {
  const name =
    status >= 300 && status < 400 ? 'Location' : status === 206 ? 'Content-Range' : undefined;
  const value = Object.entries(headers).find(([k]) => k.toLowerCase() === name?.toLowerCase())?.[1];
  if (!name || !value) return undefined;
  return cleanHeaders(clean, { [name]: value }).map((h) => `${h.name}: ${h.value}`);
}

/** Where a redirect leads without what is new in each, as two that differ in no more lead to one place. */
function leadsTo(header: string[] | undefined, url: string, clean: Clean) {
  const to = /^Location: (.*)$/.exec(header?.[0] ?? '')?.[1];
  if (to === undefined || !URL.canParse(to, url)) return to;
  const u = new URL(to, url);
  return `${u.origin}${u.pathname}?${queryKeys(u, clean) ?? ''}`;
}

/**
 * The text of an answer in a HAR as a read shows it: one in base64 opened, where its type is a text's and its bytes are
 * one. `wordless`: the file holds a body, and none that a rule's file may have.
 */
function textIn(content: NonNullable<HarEntry['response']>['content']) {
  const { size, text: held } = content ?? {};
  if (content?.encoding !== 'base64') return { text: held, size };
  const { responseBody: text, responseBodySize } = detailOf({ response: { content } }, Infinity);
  // what a byte that is none of its charset reads as
  return text === undefined || text.includes('\ufffd')
    ? { text: undefined, size, wordless: !!held }
    : { text, size: responseBodySize };
}

/** What a HAR holds of an answer: its text, its headers a rule gives, and whether that is a `part` of it or none. */
export function givenIn(e: HarEntry, clean: Clean) {
  const { url = '' } = e.request ?? {};
  const { status = 0, content, headers = [], redirectURL } = e.response ?? {};
  const { text, size, wordless } = textIn(content);
  const broke = reasonOf(e) !== undefined;
  // a size below 0 is one the file does not know, and these two have no body
  const some = (size ?? 0) > 0 || (((size ?? 0) < 0 || broke) && ![204, 304].includes(status));
  const header = headersGiven(
    status,
    Object.fromEntries([
      ...headers.map(({ name = '', value = '' }) => [name, value]),
      ...(redirectURL ? [['Location', redirectURL]] : []),
    ]) as Record<string, string>,
    clean,
  );
  return {
    text,
    header,
    to: leadsTo(header, url, clean),
    wordless,
    part: !!text && (isCut(text, size) || broke),
    bare: !content?.text && some,
  };
}
