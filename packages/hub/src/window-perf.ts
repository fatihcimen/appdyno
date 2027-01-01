import {
  callSignal,
  heldSaid,
  inCall,
  measuredLive,
  perfMessage,
  stoppable,
  throwIfCancelled,
  type Device,
  type ViewerTold,
} from '@appdyno/core';
import type { WindowParts } from './controls.js';
import type { PathCall } from './path-checks.js';
import type { Run } from './path-run.js';
import {
  MEASURE_STOPPED,
  MEASURE_YOURS,
  PERSON_HINTS,
  WAKE_AND_OPEN,
  type JourneyKept,
  type WindowMeasures,
} from './measures.js';

/** Said of a second measure asked for while one goes on. */
const RUNNING = 'A measure is running';

/** How often a device's own source is told what is in front: one call to its agent while that stays the same. */
const APP_LOOK_MS = 5_000;

/**
 * Why a measure was refused, as its first line says it to a person: a flow's file and line are theirs already, and a
 * process id and the frame probe are an agent's words. Who holds a device stays named, by its command.
 */
const refusalSaid = (message: string) =>
  heldSaid((message.split('\n')[0] ?? '').replace(/^.*\.flow:\d+: /, '')).replace(
    'with the frame probe in it,',
    'with in-app frame capture,',
  );

/**
 * The pane's Stop of the measure under way: what a measure runs, from its device agent's start, runs under a signal
 * that each call to the device looks at, and each run of a measure. One it ended is said as stopped, and no failure.
 */
function measureStops(tell: (m: ViewerTold<'measured'>) => void) {
  let under: AbortController | undefined;
  return {
    stop: () => under?.abort(),
    /** A measure begins, and its Stop ends it from now: what it is given to run runs under it. */
    begin() {
      const stop = (under = new AbortController());
      return async <T>(work: () => Promise<T>): Promise<T | undefined> => {
        try {
          return await stoppable(stop.signal, work);
        } catch (e) {
          if (!stop.signal.aborted) throw e;
          tell(MEASURE_STOPPED);
          return undefined;
        } finally {
          if (under === stop) under = undefined;
        }
      };
    },
  };
}

/**
 * What a measure answered, where its Stop did not come first: one that came says nothing of it, though the measure went
 * on to its end, and puts the person's app in front again, as they left it, where a launch stopped between its runs
 * left it closed. That is done outside the stopped call, whose every call to the device is refused.
 */
async function unlessStopped<T>(device: Device, app: string | undefined, measured: Promise<T>) {
  try {
    const said = await measured;
    throwIfCancelled('the measure');
    return said;
  } catch (e) {
    if (app && callSignal()?.aborted)
      await inCall({}, async () => {
        if ((await (device.frontApp?.() ?? device.foreground())) !== app) await device.launch(app);
      }).catch(() => undefined);
    throw e;
  }
}

/**
 * What was measured here before, with the app's own name: a person never reads its id. What is not an app of theirs has
 * no name, and the pane goes back to asking for one; its id goes as `notYours`, where the list of their apps came, so
 * that the pane shows the home screen's numbers as no app's of theirs.
 */
async function historyTold(device: Device, measures: WindowMeasures, app: string | undefined) {
  const known = app ? await device.apps.listApps(false).catch(() => undefined) : [];
  const name = known?.find((a) => a.id === app)?.name;
  return {
    op: 'results' as const,
    results: app ? await measures.history(app) : [],
    ...(name && { app: name, appId: app }),
    ...(app && known && !known.some((a) => a.id === app) && { notYours: app }),
  };
}

/** A refusal says what to do next, which is the person's to do here, in their words. */
function refusedTold(e: unknown): ViewerTold<'measured'> {
  const { message, hint } = e as Error & { hint?: string };
  const said = hint && PERSON_HINTS.get(hint);
  return { title: 'No measure', detail: refusalSaid(message), ...(said && { hint: said }) };
}

/** A tool's progress names the device by its id, as `connecting to <udid>`: a person reads its name. */
function byName(device: Device, name: string | undefined) {
  const id = new RegExp(
    `(?<![\\w-])${device.serial.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`,
    'g',
  );
  return (line: string) => (name ? line.replace(id, name) : line);
}

/**
 * A window's Perf pane: live numbers while it shows, what was measured here before, and a measure at a time, which has
 * the device to itself.
 */
export function windowPerf(parts: WindowParts, measures: WindowMeasures) {
  const { device, hardware, session, ready, note } = parts;
  let stopPerf: (() => unknown) | undefined;
  let readingsWanted = false;
  /** The window shows the network's figure: only then is it read, as a simulator's costs this Mac most. */
  let networkWanted = false;
  let measuring = false;
  let readingsTurn: Promise<void> = Promise.resolve();
  /** The journey measured last, for Measure Again. */
  let kept: JourneyKept | undefined;
  /**
   * The window closed: the app in front it still asks is waited for no more, as its device chosen again in the hub waited
   * at Connecting for a simulator's to be said, 2 to 7 s. A reading under way is, as its device closes next.
   */
  let close: () => void = () => undefined;
  const closing = new Promise<undefined>((r) => (close = () => r(undefined)));

  const inFront = () => device.frontApp?.() ?? device.foreground();
  /** Whether the numbers are to be read now: asked again after a wait, through which a window closes or a measure begins. */
  const wanted = () => readingsWanted && !measuring;

  /**
   * A device's own source where it has one, or its measures: nothing is read while nothing shows it, nor while a measure
   * runs, whose counts a reading would reset.
   */
  const followReadings = async () => {
    await stopPerf?.();
    stopPerf = undefined;
    if (!readingsWanted || measuring) return;
    // only a device that has no way to say what is in front but its agent starts it: a late answer is no refusal
    let front: string | undefined;
    const refused = await Promise.race([
      inFront().then(
        (app) => void (front = app),
        () => true,
      ),
      closing,
    ]);
    // the window closed, or a measure began, while it asked
    if (!wanted()) return;
    if (refused) void ready().catch(() => undefined);
    // its measures ask each turn what is in front; a device's own source reads the app it is given, and is told again
    const own = device.liveMetrics;
    const live = own ?? measuredLive(device, undefined, undefined, networkWanted);
    const stop = await live.start(
      (sample) => {
        // a device's own source reads the app it was given, and does not name it
        session().tell(perfMessage(own && front ? { app: front, ...sample } : sample));
        // measures name the app they read, which is the one in front: its name and results follow it with that second,
        // where the look below came up to 5 s after a launch
        if (own || !sample.app || sample.app === front) return;
        front = sample.app;
        void tellHistory(front).catch(() => undefined);
      },
      own ? front : undefined,
    );
    void tellHistory(front).catch(() => undefined);
    // a person moves on, and the numbers go with them: a device's own source starts again on the new app, and the
    // pane's measures and results follow either way
    const looking = setInterval(() => {
      void inFront()
        .catch(() => front)
        .then((now) => {
          if (now === front || !stopPerf) return;
          if (own) return turnReadings();
          front = now;
          return tellHistory(now);
        })
        .catch(() => undefined);
    }, APP_LOOK_MS);
    stopPerf = () => {
      clearInterval(looking);
      return stop();
    };
  };

  /** One at a time: a window quickly closed must not leave a source that started late running. */
  const turnReadings = () => (readingsTurn = readingsTurn.then(followReadings, followReadings));

  const tellMeasured = (m: ViewerTold<'measured'>) => session().tell({ op: 'measured', ...m });
  const stops = measureStops(tellMeasured);

  const tellHistory = async (app: string | undefined) => {
    session().tell(await historyTold(device, measures, app));
  };
  const named = byName(device, hardware?.name ?? hardware?.model);
  const saying = (line: string) => session().tell({ op: 'measuring', line: named(line) });

  /** A measure has the device to itself: nothing reads over what it counts, and no second one starts. */
  const apart = async <T>(work: () => Promise<T>) => {
    measuring = true;
    const stoppably = stops.begin();
    try {
      saying("Starting Appdyno's helper on the device");
      await turnReadings();
      return await stoppably(async () => {
        // a device agent's start takes no Stop: one that came meanwhile measures nothing
        await ready();
        throwIfCancelled('the measure');
        return await work();
      });
    } catch (e) {
      tellMeasured(refusedTold(e));
      throw e;
    } finally {
      measuring = false;
      await turnReadings();
    }
  };
  const alone = async <T>(work: () => Promise<T>) => {
    if (!measuring) return apart(work).catch(() => undefined);
    note(RUNNING);
    return undefined;
  };

  return {
    /** A measure runs: what reads the screen stays out of its numbers. */
    measuring: () => measuring,

    /** The measure under way ends at its next call to the device, or its next run at the latest. */
    stop: stops.stop,

    /** The numbers are wanted while the pane shows, and no longer once it does not; the network's while its figure shows. */
    want(on: boolean, network = false) {
      readingsWanted = on;
      networkWanted = network;
      return turnReadings();
    },

    /** A real measure of the app in front, by the tools an agent calls: what is the system's is not measured. */
    measure: (work: WindowMeasures['launch']) =>
      alone(async () => {
        const { app, mine } = await parts.frontApp();
        if (!app || !mine) {
          // the row's line is short; what to do is the note's, which a pane shows whole
          tellMeasured({
            title: 'Open an app first',
            detail: app ? `${app} is in front` : 'No app is in front',
            hint: app ? MEASURE_YOURS : WAKE_AND_OPEN,
          });
          return;
        }
        // by when the newest kept run was measured: an emulator gives each of its runs the same caution
        const newest = async () => (await measures.history(app).catch(() => []))[0]?.at;
        const was = await newest();
        const said = await unlessStopped(device, app, work(app, saying));
        // a line the Mac keeps stands in for this one in the pane, and one with no number to keep stays as it is
        tellMeasured({ ok: true, ...said, kept: (await newest()) !== was });
        await tellHistory(app);
      }),

    /** A flow as a measure, with what a window beside this one needs to compare it. */
    journey: (file: string) =>
      alone(async () => {
        const front = await parts.frontApp().catch(() => undefined);
        const app = front?.mine ? front.app : undefined;
        const { said, ran } = await unlessStopped(device, app, measures.journey(file, app, saying));
        kept = { file, app, scenario: ran.scenario };
        tellMeasured({ ok: true, ...said });
        return ran;
      }),

    /** A goal's step that measures: a refusal is the goal's to say too, and nothing comes back of one the Stop ended. */
    goal: async (calls: PathCall[], app: string | undefined, at: (run: Run) => void) => {
      if (measuring) throw new Error(RUNNING);
      return apart(async () => {
        const did = await unlessStopped(device, app, measures.goal(calls, app, at, saying));
        // the line the Mac keeps stands in for this one, as for any measure it kept
        tellMeasured({ ok: true, title: 'Measured', detail: '', kept: true });
        await tellHistory(app);
        return did;
      });
    },

    /** The journey measured last, once more where that could decide it: the person's Measure Again. */
    again: () =>
      alone(async () => {
        if (!kept) return;
        const said = await measures.again(kept, saying);
        tellMeasured({ ok: 'value' in said, ...said });
      }),

    /** The numbers stop with the window. */
    async end() {
      readingsWanted = false;
      close();
      await turnReadings();
    },
  };
}
