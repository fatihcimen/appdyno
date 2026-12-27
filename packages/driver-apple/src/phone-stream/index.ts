import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import type { InputEvent, LiveSample, MirrorQuality } from '@appdyno/core';
import type {
  PhoneLogLine,
  PhoneProcess,
  PhoneStreamCheck,
  PhoneStreamEvent,
  PhoneStreamHandle,
  PhoneStreamModule,
} from '../phone-stream-port.js';
import { listDevices, sameUdid } from '../usbmux.js';
import { Audit, elementNamed, type AuditElement } from './audit.js';
import { ConditionInducer } from './conditions.js';
import { LiveReader, NO_HUB, unreadable } from './live.js';
import { followLog } from './log-relay.js';
import {
  captureWord,
  freeCapture,
  listProcesses,
  oneCapture,
  readServices,
  takeScreenshot,
} from './services.js';
import { openBare } from './bare.js';
import { readFacts } from './facts.js';
import { installedProfiles, queueProfile, removeProfile, withProfiles } from './profiles.js';
import { openTunnel, PhoneRefusal, readPairRecord } from './tunnel.js';
import type { ToWorker } from './stream-thread.js';
import { isPaired, openWifiTunnel, pairOnCable, portOnWifi, wifiCheck } from './wifi.js';

/** This folder's one way in. All it holds speaks a phone's private services; see `phone-stream-port.ts`. */

const STOP_MS = 12_000;
/** A thermal profile ramps for about 10 s each way (WWDC19 422). */
const SETTLE_MS = 30_000;

const onCable = async (udid: string) =>
  (await listDevices()).some((d) => d.connection === 'USB' && sameUdid(d.serial, udid));

const onWifi = async (udid: string, asked = false) =>
  asked || (isPaired(udid) && !(await onCable(udid)));

/** A cable where there is one; a phone paired for it is reached by the network where there is none. */
async function tunnelTo(udid: string) {
  return (await onWifi(udid)) ? openWifiTunnel(udid) : openTunnel(udid);
}

async function check(udid: string, options?: { wifi?: boolean }): Promise<PhoneStreamCheck> {
  if (options?.wifi) return wifiCheck(udid);
  if (!(await onCable(udid))) return { ok: false, need: 'not-connected' };
  try {
    await readPairRecord(udid);
    return { ok: true };
  } catch (e) {
    if (e instanceof PhoneRefusal) return { ok: false, need: e.need, detail: e.message };
    throw e;
  }
}

async function screenshot(udid: string): Promise<Buffer> {
  const { stack, rsdPort } = await tunnelTo(udid);
  try {
    return await oneCapture(udid, async () =>
      takeScreenshot(stack, await readServices(stack, rsdPort)),
    );
  } finally {
    stack.close();
  }
}

async function withAudit<T>(udid: string, use: (audit: Audit) => Promise<T>): Promise<T> {
  const { stack, rsdPort } = await tunnelTo(udid);
  try {
    const list = await readServices(stack, rsdPort);
    // seen once in a run of quick reads: a list without it, and the next one has it
    const audit = await Audit.open(stack, list).catch(async () =>
      Audit.open(stack, await readServices(stack, rsdPort)),
    );
    try {
      return await use(audit);
    } finally {
      await audit.close();
    }
  } finally {
    stack.close();
  }
}

const told = ({ caption, identifier }: AuditElement) => ({
  caption,
  ...(identifier && { identifier }),
});

const elements = (udid: string) =>
  withAudit(udid, async (audit) => (await audit.elements()).map(told));

const press = (udid: string, name: string) =>
  withAudit(udid, async (audit) => {
    // a token is good for its connection, and a screen is read before it is touched
    const element = elementNamed(await audit.elements(), name);
    await audit.press(element);
    return told(element);
  });

async function live(
  udid: string,
  app: string | undefined,
  onSample: (s: LiveSample) => void,
): Promise<() => void> {
  const { stack, rsdPort } = await tunnelTo(udid);
  const open = async () =>
    LiveReader.open(stack, await readServices(stack, rsdPort), app, onSample);
  const reader = await open().catch((e: unknown) => {
    onSample(unreadable(e instanceof Error ? e.message : String(e), app));
  });
  if (reader === null) onSample(unreadable(NO_HUB, app));
  if (!reader) {
    stack.close();
    return () => undefined;
  }
  return () => {
    reader.stop();
    stack.close();
  };
}

/** One process's log, on a tunnel of its own: what comes after a stop, in a closed port's linger, is not handed on. */
async function log(
  udid: string,
  pid: number,
  onLine: (line: PhoneLogLine) => void,
  onEnd: (why: string) => void,
  all = false,
): Promise<() => void> {
  const { stack, rsdPort } = await tunnelTo(udid);
  let stopped = false;
  const kept = (l: PhoneLogLine) => {
    if (!stopped) onLine(l);
  };
  try {
    const services = await readServices(stack, rsdPort);
    const connection = await followLog(stack, services, pid, kept, all);
    const stop = () => {
      stopped = true;
      connection.close();
      stack.close();
    };
    connection.onClose((why) => {
      if (stopped) return;
      stop();
      onEnd(why);
    });
    return stop;
  } catch (e) {
    stack.close();
    throw e;
  }
}

async function processes(udid: string): Promise<PhoneProcess[]> {
  const { stack, rsdPort } = await tunnelTo(udid);
  try {
    return await listProcesses(stack, await readServices(stack, rsdPort));
  } finally {
    stack.close();
  }
}

async function facts(udid: string) {
  const { stack, rsdPort } = await tunnelTo(udid);
  try {
    return await readFacts(stack, await readServices(stack, rsdPort));
  } finally {
    stack.close();
  }
}

async function onProfiles<T>(udid: string, use: Parameters<typeof withProfiles<T>>[2]) {
  const { stack, rsdPort } = await tunnelTo(udid);
  try {
    return await withProfiles(stack, await readServices(stack, rsdPort), use);
  } finally {
    stack.close();
  }
}

/**
 * The stream's thread, beside this file once built. A run from the TypeScript sources, as a test of the hub's is, has
 * none beside it and takes the build's own: without it a phone's picture stopped as it started there, and so did tests.
 */
export function streamThread(
  here = import.meta.url,
  has = (url: URL) => existsSync(fileURLToPath(url)),
) {
  const beside = new URL('./worker.js', here);
  return has(beside) ? beside : new URL('../../dist/phone-stream/worker.js', here);
}

function start(
  udid: string,
  options: { quality: MirrorQuality; wifi?: boolean; display?: number },
  onEvent: (e: PhoneStreamEvent) => void,
): PhoneStreamHandle {
  const word = captureWord(udid);
  const { quality, display } = options;
  const worker = new Worker(streamThread(), {
    workerData: { udid, quality, wifi: options.wifi === true, display, word },
    // the pipe's descriptor is the socket's to close: a thread that also closed it as it ended took the same number
    // from whatever had it by then, a new viewer's output as seen
    trackUnmanagedFds: false,
  });
  let onEnded: ((proved: boolean) => void) | undefined;
  let ended = false;
  const end = (proved: boolean) => {
    if (ended) return;
    ended = true;
    onEnded?.(proved);
    onEvent({ kind: 'ended', proved });
  };
  worker.on('message', (e: PhoneStreamEvent) => {
    if (e.kind === 'ended') end(e.proved);
    else onEvent(e);
  });
  worker.on('error', (e) => {
    onEvent({ kind: 'lost', why: `the stream's thread failed: ${e.message}` });
    end(false);
  });
  // a thread ended in the middle of a capture, as one stopped past its time, leaves the phone's captures to the rest
  const thread = worker.threadId;
  worker.on('exit', () => {
    freeCapture(word, thread);
    end(false);
  });
  worker.unref();
  const send = (m: ToWorker) => worker.postMessage(m);
  return {
    attach: (file) => send({ op: 'attach', file }),
    input: (e: InputEvent) => send({ op: 'input', e }),
    keyframe: () => send({ op: 'keyframe' }),
    stop: () =>
      new Promise<boolean>((resolve) => {
        if (ended) {
          resolve(false);
          return;
        }
        const timer = setTimeout(() => {
          void worker.terminate();
          resolve(false);
        }, STOP_MS);
        onEnded = (proved) => {
          clearTimeout(timer);
          resolve(proved);
        };
        send({ op: 'stop' });
      }),
  };
}

/** The connection that holds a phone's condition, while this process lives: the phone may end one with it. */
const holding = new Map<string, { inducer: ConditionInducer; close(): void }>();

async function openInducer(udid: string) {
  const { stack, rsdPort } = await tunnelTo(udid);
  try {
    const inducer = await ConditionInducer.open(stack, await readServices(stack, rsdPort));
    return {
      inducer,
      close: () => {
        inducer.close();
        stack.close();
      },
    };
  } catch (e) {
    stack.close();
    throw e;
  }
}

async function conditions(udid: string) {
  const held = holding.get(udid);
  if (held) return held.inducer.list();
  const opened = await openInducer(udid);
  try {
    return await opened.inducer.list();
  } finally {
    opened.close();
  }
}

/**
 * The profile on for `id` as a new connection reads it, once it is what `settled` takes, or the time a condition takes
 * to settle is over; undefined with none on.
 */
async function listedAfter(udid: string, id: string, settled = (_: string | undefined) => true) {
  const end = Date.now() + SETTLE_MS;
  let now: string | undefined;
  for (;;) {
    const read = await conditions(udid).catch(() => undefined);
    now = read ? read.find((c) => c.id === id)?.on : now;
    if ((read && settled(now)) || Date.now() > end) return now;
    await new Promise((r) => setTimeout(r, 2_000));
  }
}

async function induce(udid: string, condition?: { id: string; profile: string }) {
  const opened = holding.get(udid) ?? (await openInducer(udid));
  holding.delete(udid);
  try {
    const on = (await opened.inducer.list()).find((c) => c.on);
    if (on) {
      await opened.inducer.disable();
      // a thermal profile still lists as on while it ramps down: it is off when the phone reads it so
      if (await listedAfter(udid, on.id, (now) => now === undefined))
        throw new Error(`${on.id} still reads as on ${SETTLE_MS / 1000} s after it was turned off`);
    }
    if (!condition) return;
    try {
      await opened.inducer.enable(condition.id, condition.profile);
    } catch (e) {
      // a thermal profile ramps, and the phone's channel answers nothing meanwhile: a new one, once it does, decides
      opened.close();
      const listed = await listedAfter(udid, condition.id, (now) => now === condition.profile);
      if (listed !== condition.profile) throw e;
      return;
    }
    holding.set(udid, opened);
    // what it held went with it, and asked again it would never answer
    opened.inducer.onEnded(() => {
      if (holding.get(udid) === opened) holding.delete(udid);
      opened.close();
    });
  } finally {
    if (!holding.has(udid)) opened.close();
  }
}

const secureFocused = (udid: string) => withAudit(udid, (audit) => audit.secureFocused());
const focusedField = (udid: string) => withAudit(udid, (audit) => audit.focusedField());

const phoneStream: PhoneStreamModule = {
  check,
  screenshot,
  elements,
  press,
  secureFocused,
  focusedField,
  live,
  log,
  processes,
  facts,
  profiles: (udid) => onProfiles(udid, installedProfiles),
  queueProfile: (udid, profile) => onProfiles(udid, (ask) => queueProfile(ask, profile)),
  removeProfile: (udid, id) => onProfiles(udid, (ask) => removeProfile(ask, id)),
  conditions,
  induce,
  start,
  onWifi,
  portOnWifi,
  pair: pairOnCable,
  bare: async (udid: string) => openBare(udid, await tunnelTo(udid)),
};
export default phoneStream;
