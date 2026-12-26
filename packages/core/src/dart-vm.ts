import { DeviceError } from '@appdyno/protocol';
import { must } from './must.js';

/** A paused isolate, as one stopped at a breakpoint, never answers: no call waits long for it. */
const CALL_MS = 5_000;
/** What the service answers for a method it does not have: a profile build's widget inspector, for one. */
const METHOD_NOT_FOUND = -32601;

/** A call that got no answer it could read: none in time, no connection, or a body that is not JSON. */
const unreached = (method: string) => (e: unknown) => {
  const late = e instanceof Error && e.name === 'TimeoutError';
  throw new DeviceError(
    late ? 'TIMEOUT' : 'AGENT_UNAVAILABLE',
    late
      ? `the Dart VM service did not answer ${method} in ${String(CALL_MS / 1000)} s: an isolate paused in a debugger answers nothing`
      : `the Dart VM service gave no answer to ${method}: ${e instanceof Error ? e.message : String(e)}`,
  );
};

/**
 * The line a Flutter debug or profile build logs as its Dart VM service starts, in Android's log and a simulator's alike:
 * its port on the device's loopback and the code its address holds, which the service asks of every client. A release
 * build has no VM service, and logs none.
 */
const LISTENING = /Dart VM service is listening on http:\/\/127\.0\.0\.1:(\d+)\/([\w-]+=*)\//g;

export type VmAddress = { port: number; code: string };

/** The last address a log names, as an app started again within it has a new one. Nothing else of the line is taken. */
export function vmAddressIn(log: string): VmAddress | undefined {
  const m = [...log.matchAll(LISTENING)].at(-1);
  return m ? { port: Number(m[1]), code: must(m[2], 'its code') } : undefined;
}

/**
 * Why an app's VM service was not reached: a build that is not debuggable has none, and one that is had its address
 * logged once, as it started.
 */
export function noVmService(app: string, debuggable: boolean) {
  return debuggable
    ? new DeviceError(
        'NOT_FOUND',
        `${app}'s log names no Dart VM service: a Flutter debug or profile build logs one as it starts, and that line goes as the log fills`,
        'if it is a Flutter build, launch_app restart:true starts it again',
      )
    : new DeviceError(
        'UNSUPPORTED',
        `${app} is not debuggable, so it is no Flutter debug or profile build and has no Dart VM service: a release build has none`,
      );
}

/**
 * One app's Dart VM service, called over HTTP GET on this Mac's loopback. The service serves that beside its WebSocket,
 * and still does while the Flutter tool's DDS (`flutter run`) holds the WebSocket and sends a new one there.
 */
export class DartVm {
  constructor(private readonly base: string) {}

  static at({ port, code }: VmAddress) {
    return new DartVm(`http://127.0.0.1:${String(port)}/${code}`);
  }

  /** A method's result; a method the service does not have is `UNSUPPORTED`. */
  async call(
    method: string,
    params: Record<string, string> = {},
  ): Promise<Record<string, unknown>> {
    const url = new URL(`${this.base}/${method}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const res = await fetch(url, {
      // a connection kept for a next call outlives a port forwarded for this one alone
      headers: { connection: 'close' },
      redirect: 'manual',
      signal: AbortSignal.timeout(CALL_MS),
    }).catch(unreached(method));
    if (!res.ok)
      throw new DeviceError('INTERNAL', `the Dart VM service answered ${method} ${res.status}`);
    // the body comes within the same time, and is the service's to make JSON
    const said = (await res.json().catch(unreached(method))) as {
      result?: Record<string, unknown>;
      error?: { code?: number; message?: string };
    };
    if (said.error)
      throw new DeviceError(
        said.error.code === METHOD_NOT_FOUND ? 'UNSUPPORTED' : 'INTERNAL',
        `the Dart VM service: ${method}: ${said.error.message ?? 'an error'}`,
      );
    return said.result ?? {};
  }

  /**
   * When the VM started, in ms on the device's clock, which a process started again changes; and the isolates that run
   * the app's Dart, the UI's (`main`) first.
   */
  async about(): Promise<{ startTime: number; isolates: string[] }> {
    const { startTime, isolates } = (await this.call('getVM')) as {
      startTime?: number;
      isolates?: { id: string; name?: string }[];
    };
    return {
      startTime: startTime ?? 0,
      isolates: (isolates ?? [])
        .toSorted((a, b) => Number(b.name === 'main') - Number(a.name === 'main'))
        .map((i) => i.id),
    };
  }
}

/** A Flutter app's Dart VM service for `f`: what the device opened to reach it from this Mac is closed after. */
export type DartVmReach = <T>(app: string, f: (vm: DartVm) => Promise<T>) => Promise<T>;
