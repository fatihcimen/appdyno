import { DeviceError } from '@appdyno/protocol';
import type { DartVm, DartVmReach } from './dart-vm.js';
import type {
  NetworkAnswer,
  NetworkDetail,
  NetworkEntry,
  NetworkHandle,
  NetworkPath,
} from './device-network.js';
import { BODY_CAP, isText } from './network-folder-write.js';

/** What the way sees, as `capture_network paths` says it. */
export const DART_SEES =
  "a Flutter debug or profile build's dart:io requests (its HttpClient's, which package:http's and Dio's go through) from its Dart VM service, with headers and bodies as the app read them: no proxy, no certificate, nothing restarted. Not a release build, nor what another isolate (compute, Isolate.run) sends, nor what went before the start";

/** A request as `ext.dart.io.getHttpProfile` lists it, times in µs since 1970 on the device's clock. */
type Profiled = {
  id: string;
  isolateId?: string;
  method: string;
  uri: string;
  startTime: number;
  endTime?: number;
  events?: { timestamp: number; event: string }[];
  request?: { headers?: Record<string, string[]>; error?: string };
  response?: {
    startTime?: number;
    endTime?: number;
    statusCode?: number;
    headers?: Record<string, string[]>;
    error?: string;
  };
  requestBody?: number[];
  responseBody?: number[];
};

const ms = (us: number) => Math.round(us / 1000);
/** A VM that started this much apart from the one a capture began in is a process started again. */
const RESTARTED_MS = 1_000;
const LOGGING = 'ext.dart.io.httpEnableTimelineLogging';
const PROFILE = 'ext.dart.io.getHttpProfile';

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

/** A request as a capture lists it, by its place among those since the start. */
function entryOf(r: Profiled, id: number, now: number): NetworkEntry {
  const error = r.request?.error ?? r.response?.error;
  const end = error ? (r.response?.endTime ?? r.endTime) : r.response?.endTime;
  return {
    id,
    at: new Date(Math.floor(r.startTime / 1000)).toISOString(),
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

/** A body's text to the cap, where its type is text; its size either way. */
function bodyOf(
  bytes: number[] | undefined,
  type: string | undefined,
): { size?: number; text?: string } {
  if (!bytes?.length) return {};
  const text = isText(type)
    ? new TextDecoder().decode(Uint8Array.from(bytes.slice(0, BODY_CAP))).replace(/�+$/, '')
    : undefined;
  return { size: bytes.length, ...(text !== undefined && { text }) };
}

/** When each phase the app's client marked came, after the request began. */
function phasesOf(r: Profiled) {
  const after = (us: number) => `+${String(ms(us - r.startTime))} ms`;
  const marks = (r.events ?? []).map((e) => `${e.event} ${after(e.timestamp)}`);
  if (r.response?.endTime) marks.push(`done ${after(r.response.endTime)}`);
  return marks.length ? `by the app's client: ${marks.join(', ')}` : undefined;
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

  start(app: string | undefined): Promise<NetworkHandle> {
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
      return { entries: requests.map((r, i) => entryOf(r, i, now)), ...(again && { note: again }) };
    });
  }

  detail(h: NetworkHandle, id: number): Promise<NetworkDetail | undefined> {
    return this.reach(String(h.app), async (vm) => {
      const r = (await profiled(vm, Number(h.since))).requests[id];
      if (!r) return undefined;
      const one = (await vm.call('ext.dart.io.getHttpProfileRequest', {
        isolateId: r.isolateId,
        id: r.id,
      })) as Profiled;
      const sent = bodyOf(one.requestBody, typeOf(one.request?.headers));
      const got = bodyOf(one.responseBody, typeOf(one.response?.headers));
      const note = phasesOf(one);
      return {
        requestHeaders: headersOf(one.request?.headers),
        responseHeaders: headersOf(one.response?.headers),
        ...(sent.text !== undefined && { requestBody: sent.text }),
        ...(sent.size !== undefined && { requestBodySize: sent.size }),
        ...(got.text !== undefined && { responseBody: got.text }),
        ...(got.size !== undefined && { responseBodySize: got.size }),
        ...(note && { note }),
      };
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
