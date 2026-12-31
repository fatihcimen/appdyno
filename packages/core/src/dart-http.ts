import { DeviceError } from '@appdyno/protocol';
import type { DartVm, DartVmReach } from './dart-vm.js';
import type {
  NetworkAnswer,
  NetworkDetail,
  NetworkEntry,
  NetworkHandle,
  NetworkMessage,
  NetworkPath,
} from './device-network.js';
import { BODY_CAP, isText, LONG_CAP } from './network-folder-write.js';
import { isProto, protoRows } from './proto-body.js';

/** What the way sees, as `capture_network paths` says it. */
export const DART_SEES =
  "a Flutter debug or profile build's dart:io requests (package:http's and Dio's too) from its Dart VM service, with headers, and bodies with bodies; nothing restarted. Not a release build, another isolate's requests, or those before the start";

/** A request as `ext.dart.io.getHttpProfile` lists it, times in µs since 1970 on the device's clock. */
type Profiled = {
  id: string;
  isolateId?: string;
  method: string;
  uri: string;
  startTime: number;
  endTime?: number;
  events?: { timestamp: number; event: string }[];
  request?: { headers?: Record<string, string[]>; error?: string; contentLength?: number };
  response?: {
    startTime?: number;
    endTime?: number;
    statusCode?: number;
    headers?: Record<string, string[]>;
    error?: string;
    contentLength?: number;
    compressionState?: string;
  };
  requestBody?: number[];
  responseBody?: number[];
};

const ms = (us: number) => Math.round(us / 1000);
/** A VM that started this much apart from the one a capture began in is a process started again. */
const RESTARTED_MS = 1_000;
const LOGGING = 'ext.dart.io.httpEnableTimelineLogging';
const PROFILE = 'ext.dart.io.getHttpProfile';
const ONE = 'ext.dart.io.getHttpProfileRequest';
/** What reaching a Dart VM service fails with where there is none: any other failure says nothing of it. */
const NOT_THERE: ReadonlySet<string> = new Set(['APP_NOT_RUNNING', 'NOT_FOUND', 'UNSUPPORTED']);
/** Requests whose full record a save reads at once. */
const AT_ONCE = 8;

/** The requests every isolate has profiled since `since`, oldest first, and the device's clock as it listed them. */
async function profiled(vm: DartVm, since: number) {
  const { isolates } = await vm.about();
  const lists = await Promise.all(
    isolates.map(async (isolateId) => {
      // an isolate started since is told to keep its requests from now on
      await vm.call(LOGGING, { isolateId, enabled: 'true' });
      const p = (await vm.call(PROFILE, { isolateId })) as {
        timestamp?: number;
        requests?: Profiled[];
      };
      return {
        now: p.timestamp ?? 0,
        requests: (p.requests ?? []).map((r) => ({ ...r, isolateId })),
      };
    }),
  );
  return {
    now: Math.max(0, ...lists.map((l) => l.now)),
    requests: lists
      .flatMap((l) => l.requests)
      .filter((r) => r.startTime >= since)
      .toSorted((a, b) => a.startTime - b.startTime),
  };
}

/**
 * A request as a capture lists it, by its place among those since the start: its time when it ended, and one in
 * flight's when it began, as every other capture's, which a HAR's start and a timeline's place are read back from.
 */
function entryOf(r: Profiled, id: number, now: number): NetworkEntry {
  const error = r.request?.error ?? r.response?.error;
  const end = error ? (r.response?.endTime ?? r.endTime) : r.response?.endTime;
  return {
    id,
    at: new Date(Math.floor((end ?? r.startTime) / 1000)).toISOString(),
    method: r.method,
    url: r.uri,
    ...(r.response?.statusCode !== undefined && { status: r.response.statusCode }),
    ms: ms((end ?? now) - r.startTime),
    ...(error && { error }),
    ...(end === undefined && { inFlight: true }),
  };
}

const headersOf = (h: Record<string, string[]> = {}) =>
  Object.fromEntries(Object.entries(h).map(([k, v]) => [k, v.join(', ')]));

const typeOf = (h: Record<string, string[]> = {}) =>
  Object.entries(h)
    .find(([k]) => k.toLowerCase() === 'content-type')?.[1]
    .join(', ');

/**
 * A body's text to the cap, where its type is text; its size either way. One the client left in an encoding has none,
 * unless its bytes read as text, as those of one that says `utf-8` do.
 */
function bodyOf(
  bytes: number[] | undefined,
  side: { headers?: Record<string, string[]>; compressionState?: string } = {},
): { size?: number; text?: string } {
  if (!bytes?.length) return {};
  const text = isText(typeOf(side.headers))
    ? new TextDecoder().decode(Uint8Array.from(bytes.slice(0, LONG_CAP))).replace(/�+$/, '')
    : undefined;
  const left =
    side.headers?.['content-encoding'] !== undefined &&
    !side.compressionState?.endsWith('.decompressed') &&
    text?.includes('\uFFFD');
  return { size: bytes.length, ...(text !== undefined && !left && { text }) };
}

/** A body's size as the list says it, where that is the body's own: none where it came compressed or in chunks. */
const sizeOf = (side?: { contentLength?: number; compressionState?: string }) =>
  side?.contentLength !== undefined &&
  side.contentLength > 0 &&
  (side.compressionState ?? 'notCompressed').endsWith('notCompressed')
    ? { size: side.contentLength }
    : {};

/** A protobuf body as its rows, printed from the bytes its full record holds, to the cap a text has. */
function rowsOf(
  bytes: number[] | undefined,
  type: string | undefined,
  dir: NetworkMessage['dir'],
  at: string,
) {
  if (!bytes?.length || type === undefined || !isProto(type)) return [];
  const whole = { size: bytes.length, cut: bytes.length > BODY_CAP };
  return protoRows(type, Uint8Array.from(bytes.slice(0, BODY_CAP)), whole, { dir, at });
}

/** Whether a side of the request has a body kept as text or read as protobuf, which only its full record holds. */
const textual = (r: Profiled) =>
  [typeOf(r.request?.headers), typeOf(r.response?.headers)].some((t) => isText(t) || isProto(t));

/** A type that holds no words to look for, whose size is none a check needs. */
const WORDLESS = /^(image|audio|video|font)\//i;

/** Whether a side's body may hold words and the list does not say how long it is. */
const unsized = (side: Profiled['request' | 'response']) =>
  side?.contentLength !== undefined &&
  side.contentLength !== 0 &&
  sizeOf(side).size === undefined &&
  !WORDLESS.test(typeOf(side.headers) ?? '');

/** Whether an answer of no stated length is told apart from none: its status, or its method, says where it has none. */
const answered = (r: Profiled) =>
  unsized(r.response) && r.method !== 'HEAD' && ![204, 304].includes(r.response?.statusCode ?? 0);

/** When each phase the app's client marked came, after the request began. */
function phasesOf(r: Profiled) {
  const after = (us: number) => `+${String(ms(us - r.startTime))} ms`;
  const marks = (r.events ?? []).map((e) => `${e.event} ${after(e.timestamp)}`);
  if (r.response?.endTime) marks.push(`done ${after(r.response.endTime)}`);
  return marks.length ? `by the app's client: ${marks.join(', ')}` : undefined;
}

/** A request whole: its headers and phases, and its bodies from its full record where that was read, else their sizes. */
function detailOf(r: Profiled, one?: Profiled): NetworkDetail {
  const of = one ?? r;
  const sent = one ? bodyOf(one.requestBody, one.request) : sizeOf(r.request);
  const got = one ? bodyOf(one.responseBody, one.response) : sizeOf(r.response);
  const note = phasesOf(of);
  const at = new Date(Math.floor(r.startTime / 1000)).toISOString();
  const messages = [
    ...rowsOf(one?.requestBody, typeOf(one?.request?.headers), 'out', at),
    ...rowsOf(one?.responseBody, typeOf(one?.response?.headers), 'in', at),
  ];
  return {
    requestHeaders: headersOf(of.request?.headers),
    responseHeaders: headersOf(of.response?.headers),
    ...('text' in sent && sent.text !== undefined && { requestBody: sent.text }),
    ...(sent.size !== undefined && { requestBodySize: sent.size }),
    ...('text' in got && got.text !== undefined && { responseBody: got.text }),
    ...(got.size !== undefined && { responseBodySize: got.size }),
    ...(note && { note }),
    ...(messages.length > 0 && { messages }),
  };
}

/**
 * A Flutter app's requests as its own Dart VM service profiles them, in `dart:io`: started with the app's profiling of
 * its requests on, and put back as it was at the stop. Each read asks it again, so a capture holds nothing on this Mac.
 */
export class DartHttp {
  constructor(private readonly reach: DartVmReach) {}

  path(): NetworkPath {
    return { via: 'dart', sees: DART_SEES };
  }

  /** Whether `app`'s Dart VM service is there now: a release build has none, nor has an app that does not run. */
  there(app: string): Promise<boolean> {
    return this.reach(app, () => Promise.resolve(true)).catch((e: unknown) => {
      if (e instanceof DeviceError && NOT_THERE.has(e.code)) return false;
      throw e;
    });
  }

  /** `bodies`: each request's bodies are read with it, as the probe keeps them; without, none is read. */
  start(app: string | undefined, bodies = false): Promise<NetworkHandle> {
    if (!app) throw new DeviceError('INVALID_ARGUMENT', 'dart is about one app: give app');
    return this.reach(app, async (vm) => {
      const { isolates, startTime } = await vm.about();
      const [isolateId] = isolates;
      if (!isolateId) throw new DeviceError('NOT_FOUND', 'the Dart VM service runs no isolate');
      const was = (await vm.call(LOGGING, { isolateId })).enabled === true;
      await vm.call(LOGGING, { isolateId, enabled: 'true' });
      // its clock now, with nothing listed: what began before it is another's
      const { timestamp } = await vm.call(PROFILE, {
        isolateId,
        updatedSince: String(Number.MAX_SAFE_INTEGER),
      });
      return {
        via: 'dart',
        app,
        since: Number(timestamp),
        vm: startTime,
        ...(was && { was: 1 }),
        ...(bodies && { bodies: 1 }),
      };
    });
  }

  read(h: NetworkHandle): Promise<NetworkAnswer> {
    return this.reach(String(h.app), async (vm) => {
      const { startTime } = await vm.about();
      const { now, requests } = await profiled(vm, Number(h.since));
      // the VM gives its start as its clock less its uptime, a millisecond either way from one call to the next
      const again =
        Math.abs(startTime - Number(h.vm)) > RESTARTED_MS
          ? `the app started again at ${new Date(startTime).toISOString()}: what it sent before went with its process, and what it sent until this read is not seen`
          : undefined;
      return {
        entries: requests.map((r, i) => entryOf(r, i, now)),
        ...(again && { note: again, lacks: again }),
      };
    });
  }

  detail(h: NetworkHandle, id: number): Promise<NetworkDetail | undefined> {
    return this.reach(String(h.app), async (vm) => {
      const r = (await profiled(vm, Number(h.since))).requests[id];
      if (!r || !h.bodies) return r && detailOf(r);
      return detailOf(r, (await vm.call(ONE, { isolateId: r.isolateId, id: r.id })) as Profiled);
    });
  }

  /**
   * Many at once, as a save takes them: one reach and one list, whose headers and phases they take, and the full record,
   * a call each, read only for one with a body kept as text or sent in a length the list leaves out, `AT_ONCE` at a time.
   */
  detailMany(h: NetworkHandle, ids: number[]): Promise<Map<number, NetworkDetail>> {
    return this.reach(String(h.app), async (vm) => {
      const { requests } = await profiled(vm, Number(h.since));
      const got = new Map<number, NetworkDetail>();
      const left = ids.filter((id) => requests[id]);
      const work = async () => {
        for (let id = left.shift(); id !== undefined; id = left.shift()) {
          const r = requests[id];
          if (!r) continue;
          const one =
            h.bodies && (textual(r) || unsized(r.request))
              ? ((await vm.call(ONE, { isolateId: r.isolateId, id: r.id })) as Profiled)
              : undefined;
          // an answer that is no text may be a long download: it is said not to be kept, and not read to know its size
          const unread = h.bodies && !one && answered(r);
          got.set(id, { ...detailOf(r, one), ...(unread && { unsaid: ['response'] }) });
        }
      };
      await Promise.all(Array.from({ length: AT_ONCE }, work));
      return got;
    });
  }

  /** What it saw, with the app's profiling of its requests put back off where it was off before the start. */
  async stop(h: NetworkHandle): Promise<NetworkAnswer> {
    // an app that has gone took its requests with it: the stop ends the capture all the same
    const answer = await this.read(h).catch((e: unknown): NetworkAnswer => ({
      entries: [],
      unread: e instanceof Error ? e.message : String(e),
    }));
    if (!h.was)
      await this.reach(String(h.app), async (vm) => {
        for (const isolateId of (await vm.about()).isolates)
          await vm.call(LOGGING, { isolateId, enabled: 'false' });
      }).catch(() => undefined);
    return answer;
  }
}
