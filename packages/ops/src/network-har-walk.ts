import { hash } from 'node:crypto';
import { createReadStream, statSync, type BigIntStats } from 'node:fs';
import { open } from 'node:fs/promises';
import type { HarEntry } from './network-har.js';
import { ToolError } from './tool.js';

/** Above this one entry is not parsed: a string cannot hold much more, and it is a body anyway. */
const MAX_ENTRY_BYTES = 256 * 1024 * 1024;
const OPEN = 0x7b;
const CLOSE = 0x7d;
const BEGIN = 0x5b;
const END = 0x5d;
const QUOTE = 0x22;
const BACKSLASH = 0x5c;
const COLON = 0x3a;
const COMMA = 0x2c;

/** The names on the way to a HAR's list of requests, and the most bytes either has: each letter escaped, and its end. */
const LOG = 'log';
const ENTRIES = 'entries';
const LONGEST_NAME = ENTRIES.length * '\\u0065'.length + 1;

/** Whether a byte is in a string, told by each byte before it: what looks like a bracket there is a word's. */
function strings() {
  let inside = false;
  let escaped = false;
  return (c: number): boolean => {
    if (!inside) {
      inside = c === QUOTE;
      return inside;
    }
    if (escaped) escaped = false;
    else if (c === BACKSLASH) escaped = true;
    else if (c === QUOTE) inside = false;
    return true;
  };
}

/** A name of an object as JSON means it: any letter of it may be written by its number. */
function nameOf(bytes: number[]) {
  try {
    return JSON.parse(`"${Buffer.from(bytes).toString('utf8')}"`) as string;
  } catch {
    return undefined;
  }
}

/**
 * Finds a HAR's list of requests in its bytes as they come: true at the bracket that opens `log.entries`. The word
 * stands elsewhere too, as a comment, or as a list in a program's own part before it, whose end was taken for the
 * list's: a file with a payment in it was said to have none.
 */
function listFinder() {
  const inString = strings();
  /** How deep the byte is, and whether by way of `log`: names count in the file's own object and in that one alone. */
  let depth = 0;
  let inLog = false;
  let isObject = false;
  /** The name whose value comes next; none where a name does. */
  let name: string | undefined;
  let letters: number[] | undefined;
  let isValue = false;
  return (c: number) => {
    const counts = isObject && (depth === 1 || (depth === 2 && inLog));
    if (inString(c)) {
      if (!counts || isValue) return false;
      if (letters === undefined) letters = [];
      else if (letters.length <= LONGEST_NAME) letters.push(c);
      return false;
    }
    if (letters !== undefined) {
      // its closing quote was the last byte of it
      name = letters.length <= LONGEST_NAME ? nameOf(letters.slice(0, -1)) : undefined;
      letters = undefined;
    }
    if (c === OPEN || c === BEGIN) {
      if (counts && isValue && depth === 2 && name === ENTRIES && c === BEGIN) {
        // whole as it is read by who asked: its closing bracket never comes here
        return true;
      }
      if (depth === 0) isObject = c === OPEN;
      if (depth === 1) inLog = counts && isValue && name === LOG && c === OPEN;
      depth++;
      if (depth <= 2) isValue = false;
    } else if (c === CLOSE || c === END) {
      depth--;
      if (depth <= 2) isValue = true;
    } else if (counts && c === COLON) isValue = true;
    else if (counts && c === COMMA) isValue = false;
    return false;
  };
}

/** A request's parts without those a file says there are none of by a null: some programs write that, and some nothing. */
function parsed(bytes: Buffer) {
  const e = JSON.parse(bytes.toString('utf8')) as HarEntry;
  const { request, response } = e;
  for (const part of [e, request, response, request?.postData, response?.content])
    for (const [key, value] of Object.entries(part ?? {}))
      if (value === null) Reflect.deleteProperty(part ?? {}, key);
  return e;
}

/** One request of a HAR by its bytes: what does not parse there is a file that is no HAR, and is called so. */
function entryOf(bytes: Buffer) {
  try {
    return parsed(bytes);
  } catch (e) {
    throw new ToolError(`not a HAR file: ${(e as Error).message}`, 'INVALID_ARGUMENT');
  }
}

/**
 * A file's bytes, in the chunks it is read in: what fails in the reading says the file could not be read, and why, and
 * nothing a reader of the chunks does is taken for it.
 */
async function* chunksOf(file: string) {
  try {
    for await (const chunk of createReadStream(file) as AsyncIterable<Buffer>) yield chunk;
  } catch (e) {
    throw new ToolError(`${file} could not be read: ${(e as Error).message}`, 'INVALID_ARGUMENT');
  }
}

/** What is said of a file whose end is missing. */
export const CUT_SHORT = 'the file ends before its list of requests does';
/** What is said of one with a second list: some programs read the first, and some the last. */
export const TWO_LISTS = 'the file has more than one list of them';

/** The bytes of a file one of its requests lies in. */
export type Lies = readonly [from: number, to: number];

/** What says that a file is the one it was: which file its name leads to, its size, and when it was written last. */
const stampOf = ({ dev, ino, size, mtimeNs }: BigIntStats) => `${dev} ${ino} ${size} ${mtimeNs}`;
/** The file as it stands, by its stamp; none where there is none. */
export const fileStamp = (file: string) => {
  const s = statSync(file, { bigint: true, throwIfNoEntry: false });
  return s && stampOf(s);
};

/** The request those bytes of a file hold; none where they hold none, or where the file is no more as `stamp` has it. */
export async function entryAt(file: string, [from, to]: Lies, stamp: string | undefined) {
  const held = await open(file).catch(() => undefined);
  if (!held) return undefined;
  try {
    const bytes = Buffer.alloc(to - from);
    await held.read(bytes, 0, bytes.length, from);
    // after the bytes were read: one written over as they were has another by now
    if (stampOf(await held.stat({ bigint: true })) !== stamp) return undefined;
    return parsed(bytes);
  } catch {
    return undefined;
  } finally {
    await held.close();
  }
}

/** All a request sent and got, with why it failed and what a rule did to it, as a short word for it. */
const wholeWord = ({
  time,
  request,
  response,
  _webSocketMessages: said,
  _messageCount: count,
  _error: why,
  _how: how,
}: HarEntry) => hash('sha1', JSON.stringify([time, request, response, said, count, why, how]));

/**
 * Tells a request written again from another of its number: a proxy's whole-session export lists one once for each group
 * it falls in, and two files put together give two requests one number, which may share their time and address too. Only
 * two that share all of those are compared whole, the first read again for it: hundreds of megabytes are not, for none.
 */
function writtenAgain(file: string, stamp: string | undefined) {
  const seen = new Map<string, { lies: Lies; words?: Set<string> }>();
  return async (e: HarEntry, lies: Lies) => {
    if (e._id === undefined) return false;
    const key = JSON.stringify([e._id, e.startedDateTime, e.request?.method, e.request?.url]);
    const was = seen.get(key);
    if (!was) {
      seen.set(key, { lies });
      return false;
    }
    if (!was.words) {
      const first = await entryAt(file, was.lies, stamp);
      was.words = new Set(first && [wholeWord(first)]);
    }
    const word = wholeWord(e);
    if (was.words.has(word)) return true;
    was.words.add(word);
    return false;
  };
}

/**
 * Each request of a HAR file once, in its order, parsed one at a time: a proxy's session reaches hundreds of megabytes,
 * past what a string may hold. `take` has each with the bytes of the file it lies in, and ends the walk by answering
 * true. Why its list is not whole, where the file ends before the list does, holds a request too long to read, or has
 * another list; nothing where all of it was read.
 */
export async function eachEntry(
  file: string,
  take: (e: HarEntry, from: number, to: number) => boolean,
): Promise<string | undefined> {
  const opensList = listFinder();
  const stamp = fileStamp(file);
  const again = writtenAgain(file, stamp);
  let inString = false;
  let escaped = false;
  /** Whether the walk is in the list, and whether it has been. */
  let inList = false;
  let found = false;
  let depth = 0;
  let parts: Buffer[] = [];
  let size = 0;
  let tooLong = 0;
  let read = 0;
  const finish = async (end: number) => {
    if (size > MAX_ENTRY_BYTES) {
      tooLong++;
      return false;
    }
    const e = entryOf(Buffer.concat(parts));
    const from = end - size;
    return !(await again(e, [from, end])) && take(e, from, end);
  };
  for await (const b of chunksOf(file)) {
    let from = depth > 0 ? 0 : -1;
    for (let i = 0; i < b.length; i++) {
      // within the bounds the loop keeps to: a call for each byte would be one for each of hundreds of millions
      const c = b[i] ?? 0;
      if (!inList) {
        if (!opensList(c)) continue;
        if (found) return TWO_LISTS;
        inList = found = true;
      } else if (inString) {
        // told here and by no call, as each of hundreds of millions of bytes comes by
        if (escaped) escaped = false;
        else if (c === BACKSLASH) escaped = true;
        else if (c === QUOTE) inString = false;
      } else if (c === QUOTE) inString = true;
      else if (c === OPEN) {
        if (depth++ === 0) from = i;
      } else if (c === CLOSE) {
        if (--depth === 0) {
          parts.push(b.subarray(from, i + 1));
          size += i + 1 - from;
          const done = await finish(read + i + 1);
          parts = [];
          size = 0;
          from = -1;
          if (done) return undefined;
        }
      } else if (depth > 0) continue;
      else if (c === END) inList = false;
      else if (c === BEGIN)
        throw new ToolError(
          'not a HAR file: its list of requests holds a list',
          'INVALID_ARGUMENT',
        );
    }
    read += b.length;
    if (depth > 0 && from >= 0 && (size += b.length - from) <= MAX_ENTRY_BYTES)
      parts.push(b.subarray(from));
  }
  if (!found) throw new ToolError('not a HAR file: it has no log.entries', 'INVALID_ARGUMENT');
  if (inList) return CUT_SHORT;
  return tooLong > 0
    ? `${tooLong} of its requests ${tooLong === 1 ? 'is' : 'are'} too long to read`
    : undefined;
}
