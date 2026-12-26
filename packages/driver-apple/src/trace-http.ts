import type { NetworkEntry, NetworkTimings, Side } from '@appdyno/core';
import { unescape } from './trace-parse.js';

/** The HTTP Traffic instrument's table that has each request whole: its headers and bodies beside its phases. */
export const HTTP_TABLE = 'com-apple-cfnetwork-transaction-intervals-full-info';

/** One element of an export: what it holds, and the attributes read here. */
type Node = { tag: string; id?: string; ref?: string; fmt?: string; text: string; kids: Node[] };

const attr = (attrs: string, name: string) => {
  const m = new RegExp(`\\b${name}=(?:"([^"]*)"|'([^']*)')`).exec(attrs);
  return m ? (m[1] ?? m[2]) : undefined;
};

/**
 * The export as a tree, each `ref` read as the element of its id: a value the tool wrote once, even in another row, is
 * a reference from then on. An attribute's value may hold `>` (a body's text is also its `fmt`).
 */
function tree(xml: string) {
  const root: Node = { tag: '', text: '', kids: [] };
  const open: Node[] = [root];
  const ids = new Map<string, Node>();
  const token = /<(\/?)([\w-]+)((?:\s+[\w-]+=(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (const [, close, tag = '', attrs = '', alone, text] of xml.matchAll(token)) {
    const top = open.at(-1) ?? root;
    if (text !== undefined) top.text += text;
    else if (close) open.pop();
    else {
      const id = attr(attrs, 'id');
      const ref = attr(attrs, 'ref');
      const fmt = attr(attrs, 'fmt');
      const node: Node = {
        tag,
        text: '',
        kids: [],
        ...(id !== undefined && { id }),
        ...(ref !== undefined && { ref }),
        ...(fmt !== undefined && { fmt }),
      };
      if (id !== undefined) ids.set(id, node);
      top.kids.push(node);
      if (!alone) open.push(node);
    }
  }
  const resolved = (n: Node): Node => (n.ref !== undefined ? (ids.get(n.ref) ?? n) : n);
  return { root, resolved };
}

const all = (n: Node, tag: string): Node[] =>
  n.tag === tag ? [n] : n.kids.flatMap((k) => all(k, tag));

/** Each row of the table by its columns' names; a column the tool left empty (`sentinel`) is not there. */
function rowsOf(xml: string) {
  const { root, resolved } = tree(xml);
  const columns = all(root, 'col').map((c) => c.kids.find((k) => k.tag === 'mnemonic')?.text ?? '');
  const rows = all(root, 'row').map((row): Record<string, Node> =>
    Object.fromEntries(
      row.kids.flatMap((cell, i) => {
        const n = resolved(cell);
        return n.tag === 'sentinel' ? [] : [[columns[i] ?? '', n]];
      }),
    ),
  );
  return { rows, resolved };
}

const textOf = (n: Node | undefined) => (n ? unescape(n.text) : undefined);
const numberOf = (n: Node | undefined) =>
  n && n.text.trim() !== '' && Number.isFinite(Number(n.text)) ? Number(n.text) : undefined;
/** A phase in milliseconds, -1 where the request had none, as a connection that was there already has no connect. */
const phase = (n: Node | undefined) => {
  const ns = numberOf(n);
  return ns === undefined ? -1 : ns / 1e6;
};

/** A row's headers: the tool's list of strings, a name then its value. */
function headersOf(n: Node | undefined, resolved: (k: Node) => Node) {
  const strings = (n?.kids ?? []).map((k) => unescape(resolved(k).text));
  const headers: Record<string, string> = {};
  for (let i = 0; i + 1 < strings.length; i += 2) headers[strings[i] ?? ''] = strings[i + 1] ?? '';
  return headers;
}

const headerOf = (headers: Record<string, string>, name: string) =>
  Object.entries(headers).find(([k]) => k.toLowerCase() === name)?.[1];

/**
 * A side of a request as the trace has it: its headers, and its body's text whole, as bytes. The tool leaves a body's
 * cell empty where it shows none of it, as where there was none: `may` says that there may have been one, whose size is
 * then what the headers say, or is not known.
 */
const sideOf = (
  headers: Record<string, string>,
  body: string | undefined,
  may: boolean,
  type = headerOf(headers, 'content-type'),
): Side => {
  const bytes = body ? Buffer.from(body) : undefined;
  const length = body === undefined && may ? headerOf(headers, 'content-length') : '0';
  const size = bytes?.length ?? (Number(length ?? 0) || 0);
  return { headers, type, body: bytes, size, ...(length === undefined && { part: true }) };
};

/** A request as the trace recorded it: its line in the capture's log, its time on this Mac's clock; its two sides. */
export type TracedRequest = {
  entry: Omit<NetworkEntry, 'at'> & { at: number };
  request: Side;
  response: Side;
};

/**
 * The requests of one process in the table, oldest first: `startedAt` is when the trace began, which each row's start
 * counts from. The tool says only that a request failed, never why. Its phases are the app's own connection's: one
 * named before in the trace is reused, and an answer from the cache has none. One the recording ended before has no end
 * reason, and is in flight, as the probe lists one at its stop.
 */
export function tracedRequests(xml: string, startedAt: number, pid?: number): TracedRequest[] {
  const { rows, resolved } = rowsOf(xml);
  const ofProcess = (r: Record<string, Node>) =>
    pid === undefined ||
    numberOf(r.process?.kids.map(resolved).find((k) => k.tag === 'pid')) === pid;
  const seen = new Set<string>();
  return rows
    .filter(ofProcess)
    .sort((a, b) => (numberOf(a.start) ?? 0) - (numberOf(b.start) ?? 0))
    .map((r) => {
      const reason = textOf(r['end-reason-string']);
      const connection = reason ? textOf(r.connection) : undefined;
      const ip = reason ? textOf(r['server-ip']) : undefined;
      const cache = ip === 'Local Cache' || textOf(r['fetch-type']) === 'Local Cache';
      const reused = !!connection && !cache && seen.has(connection);
      if (connection) seen.add(connection);
      const ms = (numberOf(r.duration) ?? 0) / 1e6;
      const response = textOf(r['response-body']);
      const proto = textOf(r['http-version']);
      const timings: NetworkTimings = {
        dns: phase(r['dns-lookup']),
        connect: phase(r['tcp-connection']),
        tls: phase(r['secure-connection']),
        wait: phase(r['waiting-for-server']),
        receive: phase(r['response-duration']),
        reused,
        cache,
        wire: 0,
        ...(proto && { proto }),
        ...(ip && !cache && { ip }),
      };
      const status = numberOf(r['http-status-code']);
      const method = textOf(r['http-method']) ?? 'GET';
      const answers = (status ?? 0) >= 200 && status !== 204 && status !== 304 && method !== 'HEAD';
      const sent = headersOf(r['request-headers'], resolved);
      const sends =
        headerOf(sent, 'content-length') !== undefined ||
        (Object.keys(sent).length > 0 && /^(POST|PUT|PATCH)$/.test(method));
      return {
        entry: {
          // a request's time is when it ended, and one in flight's when it began, as the probe's
          at: Math.round(startedAt + (numberOf(r.start) ?? 0) / 1e6 + (reason ? ms : 0)),
          method,
          url: textOf(r.url) ?? '',
          ...(status !== undefined && { status }),
          ms: Math.round(ms),
          ...(response && { bytes: Buffer.byteLength(response) }),
          ...(reason && reason !== 'Success' && { error: reason.toLowerCase() }),
          ...(reason ? { timings } : { inFlight: true }),
        },
        request: sideOf(sent, textOf(r['request-body']), sends),
        response: sideOf(
          headersOf(r['response-headers'], resolved),
          response,
          answers && !!reason,
          textOf(r['response-mime-type']),
        ),
      };
    });
}
