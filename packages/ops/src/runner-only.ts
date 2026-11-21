import type { Session } from './session.js';
import { ToolError } from './tool.js';

/**
 * What only appdyno's signed runner does on an iPhone, refused by the tool's name before anything is asked of a phone
 * driven with nothing installed, with the command that makes the runner for it.
 */
export function runnerOnly(s: Session, what: string) {
  if (s.device.drive !== 'bare') return;
  throw new ToolError(
    `${what} needs appdyno's signed runner: ${s.device.serial} is driven with nothing installed, and appdyno ios build signs the runner for it`,
    'UNSUPPORTED',
    "the phone's next session is driven by the runner",
  );
}
