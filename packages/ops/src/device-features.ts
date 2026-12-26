import type { DeviceFeatures, LeanAsk } from '@appdyno/core';
import type { ServerContext } from './context.js';
import { checkVirtual, namedVirtual } from './device-names.js';
import { ToolError } from './tool.js';

/**
 * What one simulator or emulator has off to be light, read from it, once those `ask` names are changed: any a person names,
 * their own too. Nothing it holds is lost by it, so it asks no more than that the device is one this context may drive.
 */
export async function deviceFeatures(
  ctx: ServerContext,
  device: string,
  ask?: LeanAsk,
): Promise<DeviceFeatures> {
  const x = await namedVirtual(ctx, device);
  checkVirtual(ctx, x);
  const read = ask ? await x.on.setFeatures?.(x.d.id, ask) : await x.on.features?.(x.d.id);
  if (!read) throw new ToolError(`${x.d.name} has no features to turn off`, 'UNSUPPORTED');
  return read;
}
