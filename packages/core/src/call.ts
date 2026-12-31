import { AsyncLocalStorage } from 'node:async_hooks';
import { DeviceError } from '@appdyno/protocol';

/** A question for the person in its parts, for an asker that lays it out itself: what, on which device, losing what. */
export type Approval = {
  /** None, '', where it is about this Mac and no device. */
  serial: string;
  /** The device as a person names it. */
  device: string;
  /** The tool and its action, or what else asks. */
  name: string;
  doing: string;
  lost: string;
};

/** What a client's request brings to every device call under it, however deep. */
export type CallScope = {
  signal?: AbortSignal;
  /** `done`: how far along it is, from 0 to 1, where that is known, as a download's bytes. */
  progress?: (message: string, done?: number) => void;
  /** Who is calling, as it named itself. */
  client?: string;
  /**
   * Puts a yes or no question about a device to the person, by the client's own prompt, a terminal, or the Mac app's own
   * window for a client that cannot ask: none where nobody can be asked.
   */
  ask?: (question: string, about: Approval) => Promise<boolean>;
  /** What the call did on the way that its answer says: a tool it fetched. */
  notes?: string[];
  /** When the op being served began, in ms since the epoch: what it set off on the device dates from then. */
  opStartedAt?: number;
  /** The op being served, until it answers: what it left running reads this scope long after. */
  op?: { live: boolean };
  /** What says yes ahead on this caller's own line, the command line's --yes: none over MCP, as a model shown it could run that. */
  yes?: string;
  /**
   * The caller calls tools by their names, as an agent does over MCP: a next step is told it as a call. A person at a
   * terminal and a program are told the command.
   */
  callsTools?: boolean;
  /** Who what the call sets is said to be by, where that is not its client: a flow's step, by its file. */
  by?: string;
  /** The name a line of the answer about one device leads with, where the call's session holds several. */
  deviceName?: (serial: string) => string | undefined;
  /**
   * When a client's request is to be answered by, in ms since the epoch: a wait in it for a person, a device or the
   * host answers by then, saying it still waits. None from a command line, the library or the hub, which wait whole.
   */
  deadline?: number;
};

const scope = new AsyncLocalStorage<CallScope>();

export const inCall = <T>(s: CallScope, fn: () => Promise<T>): Promise<T> => scope.run(s, fn);

/** `fn` as an op of its own, within the call it serves: what it does on the device dates from now. */
export const inOp = <T>(fn: () => Promise<T>): Promise<T> => {
  const op = { live: true };
  return scope.run({ ...scope.getStore(), opStartedAt: Date.now(), op }, fn).finally(() => {
    op.live = false;
  });
};

/**
 * An op is being served here and has not answered yet. A timer or a watch it started keeps its scope, and is no call
 * of a client once the op is over.
 */
export const servingOp = () => scope.getStore()?.op?.live === true;

/**
 * `fn` within the call it serves, which `stop` ends as the client's cancel does: its device calls and waits end there,
 * and it can no longer start one.
 */
export function stoppable<T>(stop: AbortSignal, fn: () => Promise<T>): Promise<T> {
  const store = scope.getStore();
  const signal = store?.signal ? AbortSignal.any([store.signal, stop]) : stop;
  return scope.run({ ...store, signal }, fn);
}

/** When the op being served began, if one is. */
export const opStartedAt = () => scope.getStore()?.opStartedAt;

/** The abort signal of the request being served, if any. */
export const callSignal = () => scope.getStore()?.signal;

/** Tells the client what a long operation is doing, when it asked to be told. */
export const reportProgress = (message: string, done?: number) =>
  scope.getStore()?.progress?.(message, done);

/** `fn` within the call it serves, each progress line led by `name`: what several devices do at once is told apart. */
export function progressAs<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const store = scope.getStore();
  return scope.run(
    { ...store, progress: (m, done) => store?.progress?.(`${name}: ${m}`, done) },
    fn,
  );
}

/** Puts a line in the answer of the call being served, once, where an answer is made by `noting`. */
export function noteInAnswer(line: string) {
  const notes = scope.getStore()?.notes;
  if (notes && !notes.includes(line)) notes.push(line);
}

/** Puts a line about the device `serial` in the answer, led by its name where the call's session holds several. */
export function noteOnDevice(serial: string, line: string) {
  const name = scope.getStore()?.deviceName?.(serial);
  noteInAnswer(name ? `${name}: ${line}` : line);
}

/** `fn` within the call it serves, a line about a device led by the name `name` gives it, where it gives one. */
export const namingDevices = <T>(
  name: (serial: string) => string | undefined,
  fn: () => Promise<T>,
): Promise<T> => scope.run({ ...scope.getStore(), deviceName: name }, fn);

/**
 * `fn` in the scope of the call it serves, with the lines it noted for its answer. Within another's, as a step or a
 * flow's op, what it notes goes to the outer one, whose answer is the one a client reads.
 */
export async function noting<T>(
  fn: () => Promise<T>,
  /** Where the lines go, for a caller that says them with a refusal too. */
  notes: string[] = [],
): Promise<{ value: T; notes: string[] }> {
  const store = scope.getStore();
  if (store?.notes) return { value: await fn(), notes: [] };
  const value = await scope.run({ ...store, notes }, fn);
  return { value, notes };
}

/** The client whose request this is, if it gave a name. */
export const callClient = () => scope.getStore()?.client;

/**
 * When a wait that begins now in the call being served is to end, in ms since the epoch, so that the call answers in
 * its client's time: never where nothing cuts the call short, nor where that time has gone by already, as a client
 * still waiting past it waits for more than that.
 */
export function callDeadline() {
  const at = scope.getStore()?.deadline;
  return at === undefined || at <= Date.now() ? Infinity : at;
}

/**
 * Whether `work` is done, or has failed, before the call being served is to be answered by; it goes on either way, for
 * the same call made again to take. Where nothing cuts the call short it is waited for whole.
 */
export async function doneInTime(work: Promise<unknown>): Promise<boolean> {
  const done = work.then(
    () => true,
    () => true,
  );
  const by = callDeadline();
  if (by === Infinity) return done;
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<boolean>(
    (resolve) => (timer = setTimeout(resolve, by - Date.now(), false)),
  );
  try {
    return await Promise.race([done, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** `fn` within the call it serves, its waits whole: a call that runs longer than any client's minute by its nature. */
export const waitsWhole = <T>(fn: () => Promise<T>): Promise<T> =>
  scope.run({ ...scope.getStore(), deadline: undefined }, fn);

/**
 * `fn` within the call it serves, past its client's cancel but no longer than `ms`: what a call changed on a device is put
 * back though the client stopped it, and a put-back that takes longer ends there as a cancel ends a call, for the call
 * to say what was not put back and answer.
 */
export async function beyondCancel<T>(ms: number, fn: () => Promise<T>): Promise<T> {
  const over = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      over.abort();
      reject(new DeviceError('TIMEOUT', `not done within ${Math.round(ms / 1000)} s`));
    }, ms);
  });
  try {
    return await Promise.race([scope.run({ ...scope.getStore(), signal: over.signal }, fn), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** `fn` within the call it serves, what it sets said to be by `by`, as a flow's steps are by its file. */
export const inBy = <T>(by: string, fn: () => Promise<T>): Promise<T> =>
  scope.run({ ...scope.getStore(), by }, fn);

/** Who what this call sets is by: a flow's file, or the client as it named itself; none from a command line. */
export const callBy = () => scope.getStore()?.by ?? scope.getStore()?.client;

/** How to ask the person behind this request, if anyone can be asked. */
export const callAsk = () => scope.getStore()?.ask;

/** Whether this caller takes a next step as a tool's call, as an agent does, and not as a command. */
export const callsTools = () => scope.getStore()?.callsTools === true;

/** `fn` as for a person, whoever asked: a page kept of what was done is read by people, at a terminal's side. */
export const asForPerson = <T>(fn: () => T): T =>
  scope.run({ ...scope.getStore(), callsTools: false }, fn);

/** What says yes ahead on this caller's own line, if anything does. */
export const callYes = () => scope.getStore()?.yes;

export const cancelled = (what: string) =>
  new DeviceError('CANCELLED', `${what}: cancelled by the client`, 'the client cancelled the call');

export function throwIfCancelled(what = 'the call') {
  if (callSignal()?.aborted) throw cancelled(what);
}

/** A wait the client's cancel ends at once. */
export function pause(ms: number): Promise<void> {
  const signal = callSignal();
  return new Promise((resolve, reject) => {
    const done = () => {
      signal?.removeEventListener('abort', stop);
      resolve();
    };
    const timer = setTimeout(done, ms);
    const stop = () => {
      clearTimeout(timer);
      reject(cancelled('the wait'));
    };
    if (signal?.aborted) stop();
    else signal?.addEventListener('abort', stop, { once: true });
  });
}

/** A wait no cancel ends: what comes after it decides, as a start that must finish or clean up after itself. */
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
