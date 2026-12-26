import { appendFileSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync, constants, gunzipSync, inflateSync } from 'node:zlib';
import type { NetworkControl, NetworkMessage } from './device-network.js';
import { isProto, type KeptProto } from './proto-body.js';

const MB = 1024 * 1024;
/** A body this long or shorter is kept while those of a capture come to less than there: the probe's own caps too. */
export const BODY_CAP = 64 * 1024;
const CAPTURE_CAP = 20 * MB;
/**
 * A longer one is kept to here, as a person reads it whole and a check or a rule asks for a value anywhere in it. The
 * long ones have room of their own, so that a few of them leave the short ones theirs: past it a text is kept to
 * `BODY_CAP`, and a picture not at all.
 */
export const LONG_CAP = 4 * MB;
const LONG_ROOM = { request: 20 * MB, response: 40 * MB, picture: 40 * MB };

/** A type whose body is kept as text: the probe's own list. */
export const isText = (type: string | undefined) =>
  !!type && /^text\/|json|xml|javascript|x-www-form-urlencoded|graphql/i.test(type);

/** A type whose body is kept whole for a window to draw: a picture, but for one written as text, which is kept as text. */
export const isImage = (type: string | undefined) =>
  !!type && /^image\//i.test(type) && !isText(type);

/** What a body says it was compressed by; none where it was sent as it is. */
export function packedAs(headers: Record<string, string | string[] | undefined>) {
  const [, by] = Object.entries(headers).find(([k]) => /^content-encoding$/i.test(k)) ?? [];
  const said = String(by ?? '').trim();
  return said && !/^identity$/i.test(said) ? said : undefined;
}

/** What a request was sent with, whole, as its text: opened where it was compressed; none where that cannot be opened. */
export function openedSent(body: Buffer, by: string | undefined) {
  if (by === undefined) return body;
  return /^(gzip|deflate|br)$/i.test(by) ? opened(body, by) : undefined;
}

/** A body whose encoding is not known here: as it came where it reads as text, as one that says `utf-8` does; else none. */
const unopened = (body: Buffer) =>
  textOf(body, body.length).includes('\uFFFD') ? undefined : body;

/** What a body was compressed by, opened, of a part of it as far as that goes: none past `most`, or where it is not that. */
function opened(body: Buffer, encoding: string | undefined, most = LONG_CAP) {
  const partial = { finishFlush: constants.Z_SYNC_FLUSH, maxOutputLength: most };
  try {
    switch (encoding?.trim().toLowerCase()) {
      case 'gzip':
        return gunzipSync(body, partial);
      case 'deflate':
        return inflateSync(body, partial);
      case 'br':
        return brotliDecompressSync(body, {
          finishFlush: constants.BROTLI_OPERATION_FLUSH,
          maxOutputLength: most,
        });
      default:
        return unopened(body);
    }
  } catch {
    return undefined;
  }
}

/** The most a part of an answer may open to: past it none of its text is kept, as none that small says so much. */
const OPENS_TO = 64 * MB;

/**
 * An answer as the app reads it, or as much of a long one as is kept: opened from its first bytes, and from more of
 * them only where those are not enough.
 */
function openedAnswer(body: Buffer, encoding: string | undefined) {
  if (packedAs({ 'content-encoding': encoding }) === undefined) return body;
  for (let some = BODY_CAP; ; some *= 4) {
    const text = opened(body.subarray(0, some), encoding, OPENS_TO);
    if (!text || text.length >= LONG_CAP || some >= body.length) return text;
  }
}

/** A body's text to the cap: a cut may fall inside a character, and the decoder then ends with the one before. */
const textOf = (body: Buffer, cap = BODY_CAP) =>
  new TextDecoder().decode(body.subarray(0, cap)).replace(/\uFFFD+$/, '');

/** One side of a request as the detail keeps it: its headers, and its body's text where its type is one. */
export type Side = {
  headers: Record<string, string>;
  type?: string | undefined;
  body?: Buffer | undefined;
  size: number;
  /** It had a body of no stated length, not read to its end, or may have had one: `size` is what came of it here. */
  part?: boolean | undefined;
};

/**
 * The capture's folder, written as the simulator's probe writes it, so that one reader reads it whoever wrote it (appdyno's
 * proxy, an iPhone's trace): `log.jsonl`, a line
 * as each request starts and one as it ends, by its number; `bodies/<pid>-<n>.json` for what is kept; and
 * `control.json` read again whenever it changes, until it is gone, from when on the capture does nothing more.
 */
export class Folder {
  private changed = '';
  private told: NetworkControl | undefined;
  private kept = 0;
  private pictured = 0;
  private readonly long = { request: 0, response: 0, picture: 0 };
  private details = 0;

  /** `by` names what it keeps, as `<by>-<n>`: the process's id, unless two writers in one process share the folder. */
  constructor(
    readonly dir: string,
    private readonly by = String(process.pid),
  ) {}

  /** What it is told now; nothing once its control file is gone. A file half written: what held before holds. */
  control(): NetworkControl | undefined {
    const file = join(this.dir, 'control.json');
    let at: string;
    try {
      // a new file moved into place, or one written again within a millisecond, is another
      const s = statSync(file, { bigint: true });
      at = `${s.ino}-${s.mtimeNs}`;
    } catch {
      return (this.told = undefined);
    }
    if (at === this.changed && this.told) return this.told;
    try {
      this.told = JSON.parse(readFileSync(file, 'utf8')) as NetworkControl;
      this.changed = at;
    } catch {
      this.told ??= { bodies: false, rules: [] };
    }
    return this.told;
  }

  /** A line of the log, in one write of a file opened to append: the lines of requests at once do not mix. */
  line(entry: object) {
    try {
      appendFileSync(join(this.dir, 'log.jsonl'), `${JSON.stringify(entry)}\n`, { mode: 0o600 });
    } catch {
      // the folder went with a stop: what is under way ends with nothing more written
    }
  }

  /**
   * A message of the socket or stream of number `n`, a line of the log that counts it; with `keep`, its text beside it
   * in a file of that connection's, to 64 kB, within the capture's 20 MB, named in the line. A binary one by its size.
   */
  said(
    n: number,
    m: Omit<NetworkMessage, 'at' | 'text'> & { text?: Buffer | undefined },
    keep: boolean,
  ) {
    const at = Date.now();
    const text = m.type === 'binary' || !m.text ? undefined : m.text.subarray(0, BODY_CAP);
    const name = `${process.pid}-${n}`;
    let kept = keep && this.kept + (text?.length ?? 0) <= CAPTURE_CAP;
    if (kept) {
      this.kept += text?.length ?? 0;
      const { text: _, ...rest } = m;
      const record = { at, ...rest, ...(text && { text: textOf(text) }) };
      try {
        appendFileSync(
          join(this.dir, 'bodies', `${name}.messages.jsonl`),
          `${JSON.stringify(record)}\n`,
          { mode: 0o600 },
        );
      } catch {
        kept = false;
      }
    }
    this.line({ msg: n, at, dir: m.dir, type: m.type, ...(kept && { said: name }) });
  }

  /** The most of a body that is kept: all of a long one while those of its kind have room, else as much as of a short one. */
  private roomFor(kind: keyof typeof LONG_ROOM, body: Buffer) {
    const long = Math.min(body.length, LONG_CAP);
    if (long <= BODY_CAP || this.long[kind] + long > LONG_ROOM[kind]) return BODY_CAP;
    this.long[kind] += long;
    return LONG_CAP;
  }

  /** A request's headers and bodies kept, within the caps; the name its last line gives them by. */
  keep(request: Side, response: Side & { encoding?: string | undefined }) {
    const detail: Record<string, unknown> = {
      requestHeaders: request.headers,
      responseHeaders: response.headers,
    };
    const unsaid = [...(request.part ? ['request'] : []), ...(response.part ? ['response'] : [])];
    if (unsaid.length > 0) detail.unsaid = unsaid;
    const body = (key: 'request' | 'response', side: Side, body: Buffer | undefined) => {
      detail[`${key}BodySize`] = side.size;
      // a picture whole, or none: what was cut at the cap would not draw. Pictures have room of their own, so that an
      // app's many leave its text bodies, which an agent reads, as they were; past it one is left with no note
      if (body?.length && isImage(side.type)) {
        if (side.body?.length !== side.size || body.length > this.roomFor('picture', body)) return;
        const short = body.length <= BODY_CAP ? body.length : 0;
        if (this.pictured + short > CAPTURE_CAP) return;
        this.pictured += short;
        detail[`${key}Image`] = body.toString('base64');
        return;
      }
      const proto = isProto(side.type);
      if (!body?.length || !(proto || isText(side.type))) return;
      const cap = proto ? BODY_CAP : this.roomFor(key, body);
      const counted = cap === LONG_CAP ? 0 : Math.min(body.length, cap);
      if (this.kept + counted > CAPTURE_CAP) {
        detail.note = "over the capture's 20 MB of bodies: not kept";
        return;
      }
      this.kept += counted;
      if (!proto) {
        detail[`${key}Body`] = textOf(body, cap);
        return;
      }
      // protobuf is kept as its bytes, to the cap a text has: whoever reads the detail prints them, and nothing
      // is decoded here, between an app and its server
      const cut = body.length > BODY_CAP || (side.body?.length ?? 0) < side.size;
      const bytes: KeptProto = {
        data: body.subarray(0, BODY_CAP).toString('base64'),
        ...(cut && { cut }),
      };
      detail[`${key}Proto`] = bytes;
    };
    const packed = packedAs(request.headers);
    const text = request.body && openedSent(request.body, packed);
    body('request', request, text);
    // said to be its whole text only where every byte came, was opened and is kept
    const all = text?.toString('utf8') === detail.requestBody;
    if (packed && text?.length && request.body?.length === request.size && all)
      detail.requestOpened = true;
    body('response', response, response.body && openedAnswer(response.body, response.encoding));
    const name = `${this.by}-${++this.details}`;
    try {
      writeFileSync(join(this.dir, 'bodies', `${name}.json`), JSON.stringify(detail), {
        mode: 0o600,
        flag: 'wx',
      });
      return name;
    } catch {
      return undefined;
    }
  }
}
