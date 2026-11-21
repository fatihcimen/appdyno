import { DeviceError } from '@appdyno/protocol';
import type { Devicectl } from './devicectl.js';
import { assertBundle } from './simctl.js';

/** The signals sent to an app's process, by the names `devicectl` takes: stopping and going on are suspend's and resume's. */
const SIGNALS: Record<string, number> = {
  SIGHUP: 1,
  SIGINT: 2,
  SIGQUIT: 3,
  SIGABRT: 6,
  SIGKILL: 9,
  SIGTERM: 15,
  SIGUSR1: 30,
  SIGUSR2: 31,
};

/** A signal by its name, with or without SIG, or its number: as `devicectl` takes it, which refuses a bare TERM. */
export function signalOf(given: string): string {
  const word = given.trim().toUpperCase();
  const named = /^\d+$/.test(word)
    ? Object.keys(SIGNALS).find((n) => String(SIGNALS[n]) === word)
    : word.startsWith('SIG')
      ? word
      : `SIG${word}`;
  if (named && named in SIGNALS) return named;
  throw new DeviceError(
    'INVALID_ARGUMENT',
    /^(SIG)?(STOP|CONT|TSTP)$|^(17|19|18)$/.test(word)
      ? 'SIGSTOP and SIGCONT are suspend and resume, which put the process back'
      : `signal: ${Object.keys(SIGNALS).join(', ')}, not ${given}`,
  );
}

/**
 * The processes this tool stopped on each phone, by app: what `suspended` reads, as the phone lists a stopped process
 * as it lists a running one. In this process only: another's put back sets every process of the app going, which
 * leaves a running one as it was.
 */
const stoppedOn = new Map<string, Map<string, Set<number>>>();
const stopped = (ctl: Devicectl, app: string) => {
  let apps = stoppedOn.get(ctl.udid);
  if (!apps) stoppedOn.set(ctl.udid, (apps = new Map<string, Set<number>>()));
  let pids = apps.get(app);
  if (!pids) apps.set(app, (pids = new Set<number>()));
  return pids;
};

const toProcess = (ctl: Devicectl, verb: 'suspend' | 'resume', pid: number) =>
  ctl.json(['device', 'process', verb, '--device', ctl.udid, '--pid', String(pid)]);

/** `on` while a process of the app this tool stopped still runs, stopped. */
export async function suspendedApp(ctl: Devicectl, app: string) {
  const pids = stopped(ctl, assertBundle(app));
  const running = await ctl.pids(app);
  for (const pid of pids) if (!running.includes(pid)) pids.delete(pid);
  return pids.size > 0 ? 'on' : 'off';
}

/** `on` stops the app's newest process; `off` sets each of its processes going, which leaves a running one as it was. */
export async function suspendApp(ctl: Devicectl, app: string, value: string) {
  const pids = stopped(ctl, assertBundle(app));
  if (value === 'on') {
    const pid = await ctl.pid(app);
    await toProcess(ctl, 'suspend', pid);
    pids.add(pid);
    return `its process ${String(pid)} is stopped: the screen shows its last picture, and touches wait`;
  }
  if (value !== 'off')
    throw new DeviceError('INVALID_ARGUMENT', `suspended: on or off, not ${value}`);
  for (const pid of await ctl.pids(app))
    // one that ended meanwhile has nothing to go on with
    await toProcess(ctl, 'resume', pid).catch(() => undefined);
  pids.clear();
  return undefined;
}

/** Sends the signal to the app's newest process. */
export async function signalApp(ctl: Devicectl, app: string, signal: string) {
  const name = signalOf(signal);
  const pid = await ctl.pid(assertBundle(app));
  await ctl.json([
    'device',
    'process',
    'signal',
    '--device',
    ctl.udid,
    '--pid',
    String(pid),
    '--signal',
    name,
  ]);
  return `sent ${name} to ${app} (pid ${String(pid)})`;
}

/** devicectl's own wait takes no less than 5 s. */
const LEAST_WAIT_S = 5;

type Ended = { terminationStatus?: { exitCode?: number; terminatingSignal?: number } };

/** How a process ended, as `awaitTermination` says it. */
export function endedSaid(app: string, pid: number, j: Record<string, unknown>) {
  const status = (j.result as Ended | undefined)?.terminationStatus;
  const by = status?.terminatingSignal;
  const named = Object.keys(SIGNALS).find((n) => SIGNALS[n] === by);
  if (by !== undefined)
    return `${app} (pid ${String(pid)}) ended by signal ${String(by)}${named ? ` (${named})` : ''}`;
  if (status?.exitCode !== undefined)
    return `${app} (pid ${String(pid)}) exited with status ${String(status.exitCode)}`;
  return `${app} (pid ${String(pid)}) ended`;
}

/** Waits up to `ms` for the app's newest process to end, by the phone's own word of it. */
export async function awaitAppExit(ctl: Devicectl, app: string, ms: number) {
  const pid = await ctl.pid(assertBundle(app));
  const seconds = Math.max(LEAST_WAIT_S, Math.round(ms / 1000));
  try {
    const j = await ctl.json(
      [
        'device',
        'process',
        'awaitTermination',
        '--device',
        ctl.udid,
        '--pid',
        String(pid),
        '--timeout',
        String(seconds),
      ],
      seconds * 1000 + 10_000,
    );
    return endedSaid(app, pid, j);
  } catch (e) {
    // the wait's own limit ends it as a failure, the process still running
    if ((await ctl.pids(app)).includes(pid))
      return `${app} (pid ${String(pid)}) still runs after ${String(seconds)} s`;
    throw e;
  }
}
