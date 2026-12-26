import { noteInAnswer, stoppable, type Device } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { letGo, onChange, standing, type Standing } from './held.js';
import { stopLine, WAY_ON } from './words.js';

/** How often another process's word of a stop is looked for, while a call of this one waits on the app. */
const LOOK_MS = 250;

/**
 * What asks the app itself, or its screen, for an answer: none comes from one that stands still, and an agent that
 * waits for it is taken for stuck. Under one the app stops in, a read has failed; a touch may have gone, and is refused
 * as that; a change, which answers nothing but that it was made, is made.
 */
const ASKS: Readonly<Record<string, 'read' | 'touch' | 'change'>> = {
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
};

/** Said at once, in place of a wait that ends in a time-out or a word that the app is not running. */
function appStopped({ app, stop: { what }, by }: Standing, sent: boolean) {
  const e = new DeviceError(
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
 * The device, whose app may stand still in a debugger: what would ask it is refused at once, and what asked it as it
 * stopped answers then, not at its time-out. An app this tool ends is let go of first.
 */
export const whileItRuns = (device: Device): Device =>
  new Proxy(device, {
    get(target, key) {
      const v: unknown = Reflect.get(target, key);
      if (typeof v !== 'function') return v;
      const own = (v as (...args: unknown[]) => unknown).bind(target);
      const { serial } = target;
      if (key === 'terminate')
        return async (...args: unknown[]) => {
          const app = await letGo(serial);
          if (app) noteInAnswer(`the debugger let ${app} go first`);
          return own(...args);
        };
      const asks = typeof key === 'string' ? ASKS[key] : undefined;
      if (!asks) return own;
      return async (...args: unknown[]) => {
        const now = standing(serial);
        if (now) throw appStopped(now, false);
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
              if (asks !== 'change') throw appStopped(at, asks === 'touch');
            }),
          ]);
        } finally {
          end();
        }
      };
    },
  });
