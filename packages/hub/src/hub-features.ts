import type { ViewerHubAsk } from '@appdyno/core';
import { deviceFeatures, type ServerContext } from '@appdyno/ops';
import { problemOf } from './hub-list.js';

/**
 * What the window's list of one device's features shows: each as it stands on the device, once those the person changed are
 * turned, by the id the window asked for, as an emulator is known by its serial too; or why it could not be read or changed.
 */
export async function hubFeatures(ctx: ServerContext, { id, on, off }: ViewerHubAsk<'features'>) {
  const ask = on || off ? { ...(on && { on }), ...(off && { off }) } : undefined;
  try {
    return { ...(await deviceFeatures(ctx, id, ask)), id };
  } catch (e) {
    return { id, problem: problemOf(e) };
  }
}
