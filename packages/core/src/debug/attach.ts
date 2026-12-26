import { DeviceError } from '@appdyno/protocol';
import type { DebugTarget } from './types.js';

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
  if (/not allowed to attach/i.test(said))
    return refused(
      `${app} may not be debugged`,
      'only an app built for debugging may: install its Debug build',
    );
  if (late && e instanceof DeviceError && e.code === 'TIMEOUT')
    return new DeviceError(e.code, e.message, late, { cause: e });
  return e instanceof DeviceError ? e : refused(`no debugger on ${app}: ${said}`, 'ask again');
}

/** The protocol's own order of an attach, to the app standing still: `still` answers when it does. */
export async function shakeHands({ adapter, attach, attachMs }: DebugTarget, still: Promise<void>) {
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
  await still;
}
