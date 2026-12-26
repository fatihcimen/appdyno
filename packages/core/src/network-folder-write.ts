import { appendFileSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync, constants, gunzipSync, inflateSync } from 'node:zlib';
import type { NetworkControl, NetworkMessage } from './device-network.js';
import { isProto, type KeptProto } from './proto-body.js';

/** A text body is kept to here, and all the bodies of a capture to there: the probe's own caps, which every writer keeps. */
export const BODY_CAP = 64 * 1024;
const CAPTURE_CAP = 20 * 1024 * 1024;
/**
 * The text an app sends is kept to here, as a check or a rule asks for a value anywhere in it: the long ones have
 * `CAPTURE_CAP` of their own, past which each is kept to `BODY_CAP` as an answer is.
 */
export const SENT_CAP = 4 * 1024 * 1024;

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

/** A body as it came, read as the app reads it: what a server compressed, opened, as far as the part kept goes. */
export function opened(body: Buffer, encoding: string | undefined) {
  // shortcut: a body that opens past 4 MB is not kept as text; read it by a stream to the cap where that matters
  const most = 4 * 1024 * 1024;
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
        return body;
    }
  } catch {
    return undefined;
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
  private long = 0;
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

  /** The most of an app's own body that is kept: all of a long one while those have room, else as much as of an answer. */
  private roomFor(body: Buffer) {
    const long = Math.min(body.length, SENT_CAP);
    if (long <= BODY_CAP || this.long + long > CAPTURE_CAP) return BODY_CAP;
    this.long += long;
    return SENT_CAP;
  }

  /** A request's headers and bodies kept, within the caps; the name its last line gives them by. */
  keep(request: Side, response: Side & { encoding?: string | undefined }) {
    const detail: Record<string, unknown> = {
      requestHeaders: request.headers,
      responseHeaders: response.headers,
    };
    const body = (key: string, side: Side, body: Buffer | undefined) => {
      detail[`${key}BodySize`] = side.size;
      // a picture whole, or none: what was cut at the cap would not draw. Pictures have 20 MB of their own, so that an
      // app's many leave its text bodies, which an agent reads, as they were; past it one is left with no note
      if (
        body?.length &&
        isImage(side.type) &&
        side.body?.length === side.size &&
        body.length <= BODY_CAP
      ) {
        if (this.pictured + body.length > CAPTURE_CAP) return;
        this.pictured += body.length;
        detail[`${key}Image`] = body.toString('base64');
        return;
      }
      const proto = isProto(side.type);
      if (!body?.length || !(proto || isText(side.type))) return;
      const cap = key === 'request' && !proto ? this.roomFor(body) : BODY_CAP;
      const counted = cap === SENT_CAP ? 0 : Math.min(body.length, cap);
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
    body('response', response, response.body && opened(response.body, response.encoding));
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
