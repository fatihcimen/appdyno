import { DeviceError } from '@appdyno/protocol';
import type { DebugTarget } from './types.js';

/** The system lets no debugger on this build of the app. */
export const notDebuggable = (app: string, options?: { cause: unknown }) =>
  new DeviceError(
    'UNSUPPORTED',
    `${app} may not be debugged`,
    'only an app built for debugging may: install its Debug build',
    options,
  );

/** Why a debugger could not attach, in words that say what to do. */
export function notAttached(e: unknown, { app, late }: Pick<DebugTarget, 'app' | 'late'>) {
  const said = e instanceof Error ? e.message : String(e);
  const refused = (message: string, hint: string) =>
    new DeviceError('UNSUPPORTED', message, hint, { cause: e });
  if (said.includes('already being debugged'))
    return refused(
      `another debugger holds ${app}`,
      'stop it there, in Xcode by Debug > Detach or its stop button, then ask again',
    );
  if (said.includes('no process found'))
    return new DeviceError('APP_NOT_RUNNING', `${app} is not running`, 'launch it, then ask again');
  if (/not allowed to attach/i.test(said)) return notDebuggable(app, { cause: e });
  if (late && e instanceof DeviceError && e.code === 'TIMEOUT')
    return new DeviceError(e.code, e.message, late, { cause: e });
  return e instanceof DeviceError ? e : refused(`no debugger on ${app}: ${said}`, 'ask again');
}

/** The app's stop, which an adapter tells apart from its answer to what stops it: in `ms`, or never. */
export async function stopIn(ms: number, still: Promise<void>) {
  let late: NodeJS.Timeout | undefined;
  const never = new Promise<never>((_, no) => {
    const e = new DeviceError('TIMEOUT', `the app was not stopped in ${ms / 1_000} s`);
    late = setTimeout(no, ms, e);
  });
  await Promise.race([still, never]).finally(() => clearTimeout(late));
}

/** The protocol's own order of an attach, to the app standing still: `still` answers when it does, `stopMs` after at most. */
export async function shakeHands(
  { adapter, attach, attachMs }: DebugTarget,
  still: Promise<void>,
  stopMs: number,
) {
  await adapter.request('initialize', {
    clientID: 'appdyno',
    adapterID: 'appdyno',
    linesStartAt1: true,
    columnsStartAt1: true,
    pathFormat: 'path',
    supportsVariableType: true,
  });
  const ready = new Promise<void>((go) => {
    const stop = adapter.listen((e) => {
      if (e.event !== 'initialized') return;
      stop();
      go();
    });
  });
  const attached = adapter.request('attach', { ...attach, stopOnEntry: true }, attachMs);
  // an attach that is refused says so in its answer, with no `initialized` before it
  await Promise.race([ready, attached]);
  await adapter.request('configurationDone');
  await attached;
  await stopIn(stopMs, still);
}
