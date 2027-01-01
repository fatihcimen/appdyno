import { installedApp, type CallScope, type Device } from '@appdyno/core';
import {
  askInApp,
  claim,
  madeOf,
  noteInstalledFrom,
  release,
  type ServerContext,
} from '@appdyno/ops';
import { WINDOW } from './measures.js';
import type { PathWindow, PutBuild } from './path-run.js';
import { installRefused } from './window-install.js';
import type { windowSends } from './window-sends.js';

/** A goal's step whose op the person, asked in the window, did not allow. */
export const NOT_ALLOWED = 'Nothing was done: its question in the window got no yes';

/** Questions asked as `ask` asks them, kept to say whether the person refused one, or it failed to be answered. */
function refusals(ask: NonNullable<CallScope['ask']>) {
  let no = false;
  const asked: CallScope['ask'] = (question, about) =>
    ask(question, about).then(
      (yes) => ((no ||= !yes), yes),
      (e: unknown) => {
        no = true;
        throw e;
      },
    );
  return { asked, refused: () => no };
}

/** What a goal's steps send through a device's window, by the calls its panes make. */
export const goalSends = (
  ctx: ServerContext,
  device: Device,
  call: ReturnType<typeof windowSends>['call'],
): Pick<PathWindow, 'call' | 'install' | 'end'> => ({
  /**
   * A call a goal's step makes from its button: what it said, or why it would not. A click on the button is no yes to
   * what its op may lose, as a flow's `fresh clear`: that is asked of the person in this window's own question.
   */
  call: async (op, args, app) => {
    const { asked, refused } = refusals(askInApp(ctx));
    const { answer } = await call('', op, args, app, asked);
    // a run refused what it would lose is no outcome of the step's: it stops there, and the person is told why
    return refused() ? { ok: false, text: NOT_ALLOWED, no: true as const } : answer;
  },

  /**
   * A build of a comparison put over what is there, its data kept, as the Apps pane's install does it: the app it is of.
   * What is measured of it is named by its file's day.
   */
  install: async (file): Promise<PutBuild> => {
    const args = { action: 'install', path: file };
    // an agent on the device would have its app changed under it
    await claim(device.serial, WINDOW, '');
    try {
      const { answer, data } = await call(
        '',
        'manage_app',
        args,
        undefined,
        askInApp(ctx),
        'build',
      );
      if (!answer.ok) return installRefused(answer);
      const app = typeof data?.app === 'string' ? data.app : undefined;
      if (!app) return answer;
      await noteInstalledFrom(device, app, madeOf(file));
      const info = await installedApp(device.apps, app);
      const installed = info && 'installed' in info ? info.installed : undefined;
      return { ...answer, app, ...(installed && { installed }) };
    } finally {
      release(device.serial);
    }
  },
  // one that runs elsewhere, or none, is no stop of this window's: what it answers is left
  end: () => call('', 'record_session', { kind: 'flight', action: 'stop' }).then(() => undefined),
});
