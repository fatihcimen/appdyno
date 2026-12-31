import { barred, type NetworkTimings } from '@appdyno/core';
import { jsonOf } from '@appdyno/flows';
import { isCut } from './network-kept.js';

/** A body in an answer to here: the rest is in the export. */
const BODY_CHARS = 4_000;

/** Where the rest of a body is that an answer cuts: past what was kept there is none to read. */
function restOf(text: string, size: number | undefined) {
  const kept = Buffer.byteLength(text);
  if (isCut(text, size)) return ` of the ${kept} B kept; save has those`;
  return jsonOf(text) ? '; path gives a value past them, save has it all' : '; save has it all';
}

/** A body as it was kept, in an answer: its size, then its text to a bound, or that none was kept. */
export const bodyLines = (
  what: string,
  text: string | undefined,
  size: number | undefined,
  rows = false,
) =>
  text === undefined
    ? size
      ? [
          `${what} body: ${size} B, ${rows ? 'protobuf, read as the messages below' : 'not text or not kept'}`,
        ]
      : []
    : [
        `${what} body (${size ?? text.length} B${text.length > BODY_CHARS ? `, its first ${BODY_CHARS} characters${restOf(text, size)}` : ''}):`,
        `  | ${barred(text.slice(0, BODY_CHARS))}`,
      ];

const phase = (name: string, ms: number) => (ms >= 0 ? [`${name} ${Math.round(ms)} ms`] : []);

type Phases = Pick<NetworkTimings, 'dns' | 'connect' | 'tls' | 'wait' | 'receive'>;
const phases = (t: Phases) => [
  ...phase('dns', t.dns),
  ...phase('connect', t.connect),
  ...phase('tls', t.tls),
  ...phase('wait', t.wait),
  ...phase('receive', t.receive),
];

/** What a HAR file says of a request's time, in a line, of whatever wrote it; none where it says nothing. */
export function fileTimingLine(t: (Phases & { proto?: string; ip?: string }) | undefined) {
  const parts = t ? [...phases(t), ...[t.proto, t.ip].filter((x) => x !== undefined)] : [];
  return parts.length > 0 ? [`${parts.join(', ')}, as the file has them`] : [];
}

/**
 * What the session measured of a request, in a line. Its connection and protocol are the probe's session's, and say
 * nothing of how the app keeps its own connections: the line says so.
 */
export function timingLine(t: NetworkTimings | undefined) {
  if (!t) return [];
  if (t.cache) return ['from the cache'];
  const parts = [
    ...(t.proto ? [t.proto] : []),
    `connection ${t.reused ? 'reused' : 'new'}`,
    ...phases(t),
    ...(t.wire > 0 ? [`${t.wire} B on the wire`] : []),
    ...(t.ip ? [t.ip] : []),
  ];
  return [`${parts.join(', ')} (the probe's own connection, not the app's)`];
}
