import { gunzipSync } from 'node:zlib';
import type { NetworkDetail, NetworkMessage } from './device-network.js';
import { protoText } from './protobuf.js';

/** The types whose body is protobuf: gRPC-Web's, Connect's, and a message alone. */
const PROTO =
  /^application\/(grpc-web(-text)?(\+proto)?|connect\+proto|proto(buf)?|x-protobuf|vnd\.google\.protobuf)\s*(;|$)/i;
/** Those whose body is messages one after another, each behind its five bytes. */
const FRAMED = /^application\/(grpc-web|connect\+)/i;
/** gRPC-Web as a browser with no binary body takes it: the same bytes in base64. */
const BASE64 = /^application\/grpc-web-text/i;
/** A message's printed form to here, as a body's text is kept. */
const TEXT_CAP = 64 * 1024;
/** A compressed message is opened to here. */
const OPENED_CAP = 4 * 1024 * 1024;

export const isProto = (type: string | undefined) => !!type && PROTO.test(type.trim());

/** One message of a gRPC body: its flags, the length it states, and its bytes, fewer where the body was cut in it. */
export type GrpcFrame = { flags: number; size: number; data: Uint8Array };

/**
 * A gRPC body taken apart: each message is a byte of flags, its length in four bytes, the first the highest, and its
 * bytes. gRPC, gRPC-Web and Connect all frame so. A last message the bytes end inside is given with what there is of
 * it; fewer than five bytes left over are no message.
 */
export function grpcFrames(bytes: Uint8Array): GrpcFrame[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const frames: GrpcFrame[] = [];
  for (let at = 0; at + 5 <= bytes.length;) {
    const size = view.getUint32(at + 1);
    frames.push({ flags: view.getUint8(at), size, data: bytes.subarray(at + 5, at + 5 + size) });
    at += 5 + size;
  }
  return frames;
}

/** A message's flags: it is compressed; it is Connect's last, JSON that ends the stream; it is gRPC-Web's trailers. */
const COMPRESSED = 0x01;
const END = 0x02;
const TRAILERS = 0x80;

const words = (bytes: Uint8Array) => new TextDecoder().decode(bytes).slice(0, TEXT_CAP);

/** A compressed message opened, as gzip, which is what a client sends unless both sides agreed on another. */
function opened(data: Uint8Array) {
  try {
    return gunzipSync(data, { maxOutputLength: OPENED_CAP });
  } catch {
    return undefined;
  }
}

/** Base64 as gRPC-Web's text form writes it: each part the server flushed padded by itself, one after another. */
const fromBase64 = (body: Uint8Array) =>
  Buffer.concat(
    Buffer.from(body)
      .toString('latin1')
      .split(/(?<==)(?!=)/)
      .map((part) => Buffer.from(part, 'base64')),
  );

type Told = { dir: NetworkMessage['dir']; at: string };

/** One message of a framed body as a row: its trailers and Connect's last as the text they are, a message printed. */
function frameRow(f: GrpcFrame, { dir, at }: Told): NetworkMessage {
  if (f.flags & TRAILERS) {
    const text = words(f.data).trim().replace(/\r?\n/g, '; ');
    return { at, dir, type: 'event', event: 'trailers', bytes: f.size, text };
  }
  if (f.flags & END)
    return { at, dir, type: 'event', event: 'end', bytes: f.size, text: words(f.data) };
  const data = f.flags & COMPRESSED ? opened(f.data) : f.data;
  const text = data ? protoText(data, f.data.length < f.size)?.slice(0, TEXT_CAP) : undefined;
  return { at, dir, type: 'binary', bytes: f.size, ...(text !== undefined && { text }) };
}

/**
 * A protobuf body as rows, the way a socket's messages are: each message of a gRPC-Web or a Connect stream a row, and
 * a body that is one message one row, printed with no schema where its bytes read as a message and by its size where
 * they do not. `size` is the body's own, and `cut` says the bytes are only its first.
 */
export function protoRows(
  type: string,
  body: Uint8Array,
  { size, cut }: { size: number; cut?: boolean | undefined },
  told: Told,
): NetworkMessage[] {
  const bytes = BASE64.test(type.trim()) ? fromBase64(body) : body;
  if (FRAMED.test(type.trim())) return grpcFrames(bytes).map((f) => frameRow(f, told));
  const text = protoText(bytes, cut)?.slice(0, TEXT_CAP);
  return [{ ...told, type: 'binary', bytes: size, ...(text !== undefined && { text }) }];
}

/** A protobuf body's bytes as a capture's folder keeps them, in base64 to the cap a text body has. */
export type KeptProto = { data: string; cut?: boolean };
/** A request's detail as it is kept: the bytes of a protobuf body beside it, for whoever reads it to print. */
export type KeptDetail = NetworkDetail & { requestProto?: KeptProto; responseProto?: KeptProto };

const typeIn = (headers: Record<string, string>) =>
  Object.entries(headers).find(([name]) => /^content-type$/i.test(name))?.[1] ?? '';

/**
 * A kept detail as an answer reads it: a protobuf body's bytes become its rows, the request's sent and the answer's
 * received, at the time the request has in the list. Read here, not as it was written, so that what stands between
 * an app and its server decodes nothing, and what was kept can be read again with more known of it.
 */
export function protoDetail(kept: KeptDetail, at: string): NetworkDetail {
  const { requestProto, responseProto, ...detail } = kept;
  const rows = (
    proto: KeptProto | undefined,
    headers: Record<string, string>,
    size: number | undefined,
    dir: NetworkMessage['dir'],
  ) => {
    if (!proto) return [];
    const body = Buffer.from(proto.data, 'base64');
    const whole = { size: size ?? body.length, cut: proto.cut };
    return protoRows(typeIn(headers), body, whole, { dir, at });
  };
  const sent = rows(requestProto, detail.requestHeaders, detail.requestBodySize, 'out');
  const got = rows(responseProto, detail.responseHeaders, detail.responseBodySize, 'in');
  const messages = [...sent, ...got];
  /** Whether the rows are not all of it: its bytes were cut, or what they print to is. */
  const part = (proto: KeptProto | undefined, of: NetworkMessage[]) =>
    !!proto?.cut || of.some((m) => (m.text?.length ?? 0) >= TEXT_CAP);
  const unsaid = [
    ...(detail.unsaid ?? []),
    ...(part(requestProto, sent) ? (['request'] as const) : []),
    ...(part(responseProto, got) ? (['response'] as const) : []),
  ];
  return {
    ...detail,
    ...(messages.length > 0 && { messages }),
    ...(unsaid.length > 0 && { unsaid }),
  };
}
