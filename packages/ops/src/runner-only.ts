import type { Session } from './session.js';
import { ToolError } from './tool.js';

/** Why a phone of a device service does not do `what`, where the session's device is one. */
export const notInCloud = (s: Session, what: string) =>
  s.device.cloud &&
  new ToolError(
    `${what}: ${s.device.cloud.service} gives a phone's touches, page source and pictures alone`,
    'UNSUPPORTED',
    'use a simulator, an emulator or a phone joined to this machine for it',
  );

/** The refusal of a capture on a phone of a device service, by any way. */
export const notCaptured = (s: Session) => notInCloud(s, "an app's requests are not captured");

/** The refusal of a capture by a way of the device's own, where it has none. */
export const noWay = (s: Session, via: string) =>
  notCaptured(s) ?? new ToolError(`this device has no ${via} way: use proxy`, 'UNSUPPORTED');

/**
 * What only appdyno's signed runner does on an iPhone, refused by the tool's name before anything is asked of a phone
 * driven with nothing installed, with the command that makes the runner for it; and on a phone of a device service,
 * which has no agent of this tool's.
 */
export function runnerOnly(s: Session, what: string) {
  const refused = notInCloud(s, `${what} is not for this phone`);
  if (refused) throw refused;
  if (s.device.drive !== 'bare') return;
  throw new ToolError(
    `${what} needs appdyno's signed runner: ${s.device.serial} is driven with nothing installed, and appdyno ios build signs the runner for it`,
    'UNSUPPORTED',
    "the phone's next session is driven by the runner",
  );
}
