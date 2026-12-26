import { noteInAnswer, stoppable, type Device } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { held, letGo, onChange, standing, type Standing } from './held.js';
import { stopLine, WAY_ON } from './words.js';

/** How often another process's word of a stop is looked for, while a call of this one waits on the app. */
const LOOK_MS = 250;

/**
 * What asks the app itself, or its screen, for an answer: none comes from one that stands still, and an agent that
 * waits for it is taken for stuck. Under one the app stops in, a read has failed; a touch may have gone, and is refused
 * as that; a change, which answers nothing but that it was made, is made. What ends an app has its debugger let go first.
 */
const ASKS: Readonly<Record<string, 'read' | 'touch' | 'change' | 'end'>> = {
  tree: 'read',
  waitChange: 'read',
  views: 'read',
  act: 'touch',
  tap: 'touch',
  longPress: 'touch',
  swipe: 'touch',
  key: 'touch',
  typeText: 'touch',
  dismissKeyboard: 'change',
  openUrl: 'change',
  openView: 'change',
  launch: 'change',
  setOrientation: 'change',
  terminate: 'end',
  endInBackground: 'end',
  // of the device's apps
  launchWith: 'change',
  permission: 'change',
  signal: 'change',
  install: 'end',
  buildAndInstall: 'end',
  uninstall: 'end',
  clearData: 'end',
  replaceData: 'end',
};

type Own = (...args: unknown[]) => unknown;

/** Whether a session may touch an app, by `--allow-apps`: of another that stands in a debugger here it is told no more. */
export type May = (app: string) => boolean;

/** Said at once, in place of a wait that ends in a time-out or a word that the app is not running. */
function appStopped({ app, stop: { what }, by }: Standing, sent: boolean, may: May) {
  const e = !may(app)
    ? new DeviceError(
        'APP_STOPPED',
        `${app}, which is not an allowed app, stands still in a debugger: the device answers nothing until it runs on`,
        'whoever debugs it lets it run on',
      )
    : new DeviceError(
        'APP_STOPPED',
        `${stopLine(app, { what })}${by ? `, in the debugger of another appdyno (process ${by.pid})` : ''}: it answers nothing until it runs on`,
        by ? 'debug_app continue or detach there lets it run on' : WAY_ON,
      );
  e.sent = sent;
  return e;
}

/** Answers with where the device's app stands once it stops, in this process's debugger or another's. */
function untilStopped(serial: string) {
  let end: () => void = () => undefined;
  const stopped = new Promise<Standing>((told) => {
    const look = () => {
      const now = standing(serial);
      if (now) told(now);
    };
    const off = onChange(serial, look);
    const timer = off ? undefined : setInterval(look, LOOK_MS);
    end = () => {
      off?.();
      clearInterval(timer);
    };
  });
  return { stopped, end };
}

/**
 * Lets go of the app this is about to end, or, where which one is not known yet, of whichever is debugged: one its
 * debugger holds stopped does not end, and an install over it had not come back after 5 minutes.
 */
async function letGoFirst(serial: string, may: May, app?: string) {
  const at = standing(serial);
  // in a debugger that another process alone can ask
  if (at?.by && (app ?? at.app) === at.app) throw appStopped(at, false, may);
  const now = held(serial);
  if (!now || (app !== undefined && now.app !== app)) return;
  await letGo(serial);
  noteInAnswer(`the debugger let ${now.app} go first`);
}

/** `own`, for which the device's debugged app is let go of first, by when it is known which app it ends. */
const afterDebugger =
  (serial: string, may: May, key: string, own: Own): Own =>
  async (...args) => {
    // an install says which app once it has read the files, before anything of them reaches the device
    if (key === 'install') {
      const [files, allowed, ...rest] = args;
      const told = (app: string) => {
        // its refusal is thrown at once, as it was: a driver that waits for no promise hears it too
        const said = (allowed as ((app: string) => unknown) | undefined)?.(app);
        return Promise.resolve(said).then(() => letGoFirst(serial, may, app));
      };
      return own(files, told, ...rest);
    }
    await letGoFirst(serial, may, typeof args[0] === 'string' ? args[0] : undefined);
    return own(...args);
  };

/** `own`, refused at once where the app stands still, and answered as it stops where it stops amid it. */
const whileRunning =
  (serial: string, may: May, asks: 'read' | 'touch' | 'change', own: Own): Own =>
  async (...args) => {
    const now = standing(serial);
    if (now) throw appStopped(now, false, may);
    const { stopped, end } = untilStopped(serial);
    const ends = new AbortController();
    const answer = stoppable(ends.signal, () => Promise.resolve().then(() => own(...args)));
    // one a stop ended has nobody waiting for how it did
    answer.catch(() => undefined);
    try {
      return await Promise.race([
        answer,
        stopped.then((at) => {
          // left to itself it would turn to a runner that takes a minute to start, for an app that answers nobody
          ends.abort();
          if (asks !== 'change') throw appStopped(at, asks === 'touch', may);
        }),
      ]);
    } finally {
      end();
    }
  };

/** Each call of `target` as the debugged app's state asks of it. */
const guarded = <T extends object>(
  serial: string,
  may: May,
  target: T,
  also?: (key: string) => unknown,
): T =>
  new Proxy(target, {
    get(_, key) {
      const v: unknown = Reflect.get(target, key);
      if (typeof key !== 'string') return v;
      const other = also?.(key);
      if (other !== undefined) return other;
      if (typeof v !== 'function') return v;
      const own = (v as Own).bind(target);
      const asks = ASKS[key];
      if (asks === undefined) return own;
      return asks === 'end'
        ? afterDebugger(serial, may, key, own)
        : whileRunning(serial, may, asks, own);
    },
  });

/**
 * The device, whose app may stand still in a debugger: what would ask it is refused at once, and what asked it as it
 * stopped answers then, not at its time-out. An app this tool ends is let go of first.
 */
export const whileItRuns = (device: Device, may: May): Device =>
  guarded(device.serial, may, device, (key) =>
    key === 'apps' ? guarded(device.serial, may, device.apps) : undefined,
  );
