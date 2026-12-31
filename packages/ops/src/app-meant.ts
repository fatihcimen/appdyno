import { WINDOW } from './context-options.js';
import type { ServerContext } from './context.js';
import { appInFront } from './apps-guard.js';
import { notInstalled } from './app-stop.js';
import { checkApp, NO_APP_HINT, type Policy } from './policy.js';
import type { Session } from './session.js';
import { ToolError } from './tool.js';

/** The app in front on a read, a prompt over it and the home screen aside: read as it is, which wakes and unlocks nothing. */
export async function ownFront(s: Session) {
  const screen = s.fresh ?? (await s.look().catch(() => undefined));
  const app = screen && appInFront(screen.tree, s.device.platformScreen);
  return app && !s.device.platformScreen.homeScreen?.(app) ? app : undefined;
}

/** The refusal of a call that names no app where it could mean none: the app in front is named, where it may be used. */
export async function noApp(policy: Policy, s: Session) {
  const front = await ownFront(s);
  const usable = front && (policy.apps.length === 0 || policy.apps.includes(front));
  return new ToolError(
    usable ? `give app: ${front} is in front` : 'give app: none is selected',
    'INVALID_ARGUMENT',
    NO_APP_HINT,
  );
}

/** The app a call is for, allowed: the one it names, else the one the session's calls mean. */
export async function appFor(policy: Policy, s: Session, named: string | undefined) {
  const app = named ?? s.meantApp;
  if (!app) throw await noApp(policy, s);
  return checkApp(policy, app);
}

/** An act that cannot be undone, as its refusal names it. */
const FOR_GOOD = {
  clear: 'clearing its data',
  uninstall: 'uninstalling it',
  replace_data: 'replacing its data',
};

/**
 * The app an act that cannot be undone is for, allowed and on the device: the one the call names, or a chosen one. The
 * one launched or installed last is not meant, as an agent that opened another to look something up would clear that.
 */
export async function appForGood(
  policy: Policy,
  s: Session,
  named: string | undefined,
  act: keyof typeof FOR_GOOD,
) {
  const last = s.meantApp;
  if (!named && !s.appId && last)
    throw new ToolError(
      `give app: ${last} was only ${s.openedApp ? 'launched' : 'installed'} last, and ${FOR_GOOD[act]} cannot be undone`,
      'INVALID_ARGUMENT',
      `the same call with app: "${last}", or use_device with app selects it`,
    );
  const app = await appFor(policy, s, named);
  // a simulator says it uninstalled an app it does not have; an App Group is no app, and holds data all the same
  if (
    !app.startsWith('group.') &&
    (await s.device.apps.appState(app).catch(() => undefined)) === 'not_installed'
  )
    throw notInstalled(s, app);
  return app;
}

/**
 * Has the calls after a launch, a build or an install mean its app, where none is selected, and says so once; a selected
 * app stays the one they mean, which is said too. A person's window names its app with each call, and means none.
 */
export function laterCalls(
  ctx: ServerContext,
  s: Session,
  app: string,
  how: 'launched' | 'installed',
) {
  if (ctx.options.tool === WINDOW) return '';
  const was = s.meantApp;
  s.mean(app, how === 'launched');
  if (s.meantApp !== app) return `; later calls still mean ${String(s.meantApp)}`;
  return was === app ? '' : '; later calls mean it';
}
