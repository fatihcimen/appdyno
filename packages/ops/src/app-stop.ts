import { INSTALLED_APPS } from '@appdyno/core';
import type { Session } from './session.js';
import { reply, ToolError } from './tool.js';

export const notInstalled = (s: Session, pkg: string) =>
  new ToolError(`${pkg} is not installed on ${s.device.serial}`, 'NOT_FOUND', INSTALLED_APPS);

/** manage_app stop: the app's end, and whether there was one to end, as a device ends an app that is not there unsaid. */
export async function stopApp(s: Session, pkg: string) {
  // a simulator cannot say it of an app it does not have, which is no yes
  const ran = await s.device.appRunning(pkg).catch(() => undefined);
  await s.device.terminate(pkg);
  s.acted();
  s.forgetProcess(pkg);
  if (
    ran !== true &&
    (await s.device.apps.appState(pkg).catch(() => undefined)) === 'not_installed'
  )
    throw notInstalled(s, pkg);
  const done = ran === false ? `${pkg} was not running` : `stopped ${pkg}`;
  return reply(done, { done });
}

/** manage_app stop with background: home, then the app's end as the system makes one, where the device can make it. */
export async function endInBackground(s: Session, pkg: string) {
  if (!s.device.endInBackground)
    throw new ToolError(
      'this device cannot end an app in the background as the system does',
      'UNSUPPORTED',
      'manage_app stop without background stops it, as a person does',
    );
  const said = await s.device.endInBackground(pkg);
  s.leftTheApp();
  s.acted();
  s.forgetProcess();
  const t = [`ended ${pkg} in the background, as the system does for memory`, said]
    .filter(Boolean)
    .join('; ');
  return reply(t, { done: t });
}
