import type { ViewerHubAsk } from '@appdyno/core';
import { deviceFeatures, type ServerContext } from '@appdyno/ops';
import { problemOf } from './hub-list.js';

/**
 * What the window's list of one device's features shows: each as it stands on the device, once those the person changed are
 * turned, by the id the window asked for, as an emulator is known by its serial too, and its name for what it asked; or
 * why it could not be read or changed.
 */
export async function hubFeatures(ctx: ServerContext, m: ViewerHubAsk<'features'>) {
  const { id, on, off } = m;
  const change = on || off ? { ...(on && { on }), ...(off && { off }) } : undefined;
  const by = { id, ...(m.ask && { ask: m.ask }) };
  try {
    return { ...(await deviceFeatures(ctx, id, change)), ...by };
  } catch (e) {
    return { ...by, problem: problemOf(e) };
  }
}
