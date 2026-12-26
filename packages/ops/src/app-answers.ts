import { approve } from './approval.js';
import type { Policy } from './policy.js';
import type { Session } from './session.js';
import { setCondition } from './conditions-change.js';
import { ToolError } from './tool.js';

/**
 * `reset_permission`: the app's answer to a permission, and to those asked with it in one prompt, back to never asked,
 * as a revoke asks first. The person's own answers are written down first, and go back at restore and the session's end.
 */
export async function resetPermission(
  policy: Policy,
  s: Session,
  pkg: string,
  service: string | undefined,
) {
  if (!service) throw new ToolError('reset_permission needs service', 'INVALID_ARGUMENT');
  // a device that has none to reset says so before the person is asked
  await s.device.settings.get('permissions', pkg);
  await approve(policy, s, 'manage_app revoke', pkg, service);
  const { also, moved } = await setCondition(s, 'permissions', `reset ${service}`, pkg);
  if (!moved) return `${service} of ${pkg} was never asked: nothing changed`;
  s.acted();
  s.forgetProcess();
  return `${service} of ${pkg} is as never asked: ${also}`;
}

/**
 * `open_link` `verify`: each of an app's App Link domains reset and asked of the device's verifier again, read until it
 * has an answer. Their states and the person's choice of the links are written down first, and go back at restore and
 * the session's end where the verification moved them.
 */
export async function verifyLinks(s: Session, pkg: string) {
  const { also } = await setCondition(s, 'app_links', 'verify', pkg);
  return `verified again: ${also}`;
}
