import { rmSync } from 'node:fs';
import {
  captureFolder,
  doneInTime,
  Folder,
  folderDetail,
  probeEntries,
  readLog,
  reportProgress,
  unreadLog,
  type NetworkAnswer,
  type NetworkHandle,
  type NetworkPath,
  type NetworkSource,
  type NetworkVia,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import type { Devicectl } from './devicectl.js';
import { assertBundle } from './simctl.js';
import { HTTP_TABLE, tracedRequests } from './trace-http.js';
import { forgetTrace, recordTrace, traceStart, traceTable } from './trace.js';

/** How long a trace records at most: it ends by itself there, and a stop or the next start lists what it has. */
const LIMIT_S = 600;
/** The trace tool's own limit, past ours: a recording whose server has gone ends there. */
const TOOL_LIMIT_S = LIMIT_S + 60;

/** What the trace sees on an iPhone, as `paths` says it. */
export const TRACE_SEES =
  "the URLSession requests of one app signed for development (get-task-allow: built and run from Xcode, or signed with your development profile; not an App Store, TestFlight or Ad Hoc build), by Instruments' HTTP Traffic: start launches the app again under the recording; stop ends the recording and the app, which takes about a minute, and lists each request: method, URL, status, time and its phases; headers and text bodies with bodies, in the HAR save writes at stop. A request that failed is said to, not why. Read at stop only: no read or check before, no mock or throttle. Not a web view's requests, nor Network.framework's";

/** Why a trace is not read while it records. */
const AT_STOP = 'a trace is read when its recording ends: stop ends it, and lists its requests';
/** A recording this process does not hold: another's, or one whose process has gone. */
const NOT_HERE =
  'this trace records in another appdyno process, or in one that has ended, and only that process can end it: its requests are not here';

/** A recording this process holds, by its capture's folder. */
type Recording = {
  app: string;
  bodies: boolean;
  pid?: number;
  /** The tool's trace, once it has written it; a recording that could not be written throws. */
  done: Promise<string>;
  /** Ends the recording: the tool saves its trace. */
  finish(): void;
  /** When it ended by itself: at its limit, or as the app ended. */
  endedAt?: number;
  /** Its requests, written into the capture's folder once the recording has ended. */
  read?: Promise<void>;
};

const recordings = new Map<string, Recording>();

/**
 * An iPhone app's requests by the HTTP Traffic instrument, recorded while the app runs and read once the recording
 * ends, into the capture's folder as the probe writes its own: one reader, and the same bodies and caps. The trace
 * itself lives in that folder, and goes with it at stop.
 */
export class PhoneTraceNetwork implements NetworkSource {
  constructor(
    private readonly udid: string,
    private readonly ctl: Devicectl,
  ) {}

  paths(): Promise<NetworkPath[]> {
    return Promise.resolve([{ via: 'trace', sees: TRACE_SEES }]);
  }

  async start(via: NetworkVia, app: string | undefined, bodies = false): Promise<NetworkHandle> {
    if (via !== 'trace')
      throw new DeviceError(
        'UNSUPPORTED',
        `${via} is not a way of an iPhone: use trace, or appdyno's proxy`,
      );
    if (!app) throw new DeviceError('INVALID_ARGUMENT', 'a trace records one app: give app');
    const installed = await this.ctl.app(assertBundle(app));
    if (!installed) throw new DeviceError('NOT_FOUND', `${app} is not installed on this iPhone`);
    if (installed.builtByDeveloper === false)
      throw new DeviceError(
        'UNSUPPORTED',
        `${app} is not signed for development, and iOS lets a trace record only an app with get-task-allow`,
        "build and run it from Xcode, or sign it with your development profile; appdyno's proxy sees any app's requests",
      );
    reportProgress("waking the iPhone's developer services");
    await this.ctl.wakeDeveloperServices();
    const { dir, log } = captureFolder();
    let over: () => void = () => undefined;
    const asked = new Promise<void>((resolve) => (over = resolve));
    let begun: () => void = () => undefined;
    const started = new Promise<void>((resolve) => (begun = resolve));
    let stopping = false;
    let limit: NodeJS.Timeout | undefined;
    const rec: Recording = {
      app,
      bodies,
      done: Promise.resolve(''),
      finish: () => {
        stopping = true;
        over();
      },
    };
    // at its limit, or as the tool ended with the app: what a stop did not ask for
    const itself = () => {
      if (!stopping) rec.endedAt ??= Date.now();
      over();
    };
    reportProgress('starting the trace, which launches the app');
    rec.done = recordTrace({
      template: 'HTTP Traffic',
      instrument: true,
      device: this.udid,
      launch: { app },
      seconds: TOOL_LIMIT_S,
      dir,
      endWithDuring: true,
      ended: itself,
      during: () => {
        begun();
        limit = setTimeout(itself, LIMIT_S * 1000).unref();
        return asked.finally(() => clearTimeout(limit));
      },
    });
    // a recording that fails after its start is said by the stop that reads it
    rec.done.catch(() => undefined);
    recordings.set(dir, rec);
    try {
      await Promise.race([
        started,
        rec.done.then(() => {
          throw new DeviceError('UNSUPPORTED', 'the trace tool ended before it recorded');
        }),
      ]);
    } catch (e) {
      recordings.delete(dir);
      rmSync(dir, { recursive: true, force: true });
      throw e;
    }
    rec.pid = await this.ctl.pid(app).catch(() => undefined);
    return { via, dir, log, app };
  }

  async read(h: NetworkHandle): Promise<NetworkAnswer> {
    const rec = recordings.get(String(h.dir));
    if (!rec?.read) throw new DeviceError('UNSUPPORTED', rec ? AT_STOP : NOT_HERE);
    // as a stop does, a read after it answers in the call's time while the trace is still saved
    if (!(await doneInTime(rec.read)))
      throw new DeviceError(
        'TIMEOUT',
        'the trace is still being saved: its tool takes about a minute from the stop',
        'read or stop again lists its requests once it is saved',
      );
    await rec.read;
    return { entries: probeEntries(await readLog(h)) };
  }

  detail = folderDetail;

  endedAt(h: NetworkHandle): Promise<number | undefined> {
    return Promise.resolve(recordings.get(String(h.dir))?.endedAt);
  }

  end(h: NetworkHandle): Promise<void> {
    const rec = recordings.get(String(h.dir));
    if (!rec) return Promise.reject(new DeviceError('NOT_FOUND', NOT_HERE));
    rec.read ??= this.written(String(h.dir), rec);
    return rec.read;
  }

  /** The recording ended, its trace read into the folder, and the trace gone. */
  private async written(dir: string, rec: Recording) {
    rec.finish();
    reportProgress('the trace tool ends its recording: about a minute on an iPhone');
    const trace = await rec.done;
    try {
      reportProgress('reading the trace');
      const [xml, began] = await Promise.all([traceTable(trace, HTTP_TABLE), traceStart(trace)]);
      const folder = new Folder(dir);
      for (const { entry, request, response } of tracedRequests(
        xml,
        began ?? Date.now(),
        rec.pid,
      )) {
        const detail = rec.bodies ? folder.keep(request, response) : undefined;
        folder.line({ ...entry, ...(detail && { detail }) });
      }
    } finally {
      rmSync(trace, { recursive: true, force: true });
      forgetTrace(this.udid, trace);
    }
  }

  /** Ends the recording where it runs, and reads it; its folder, the trace and any bodies go, whatever happened. */
  async stop(h: NetworkHandle): Promise<NetworkAnswer> {
    const dir = String(h.dir);
    try {
      await this.end(h);
      const answer = await this.read(h);
      return { ...answer, note: `${String(h.app)} ended with the recording, which launched it` };
    } catch (e) {
      return unreadLog(e);
    } finally {
      recordings.delete(dir);
      rmSync(dir, { recursive: true, force: true });
    }
  }
}
