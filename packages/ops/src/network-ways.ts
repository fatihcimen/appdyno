import type { NetworkPath } from '@appdyno/core';
import { appInFront } from './apps-guard.js';
import type { ServerContext } from './context.js';
import { inServer, VIA } from './network-capture.js';
import { ownProxyPath, proxyNow } from './network-own-start.js';
import { checkApp, NO_APP_HINT, type Policy } from './policy.js';
import type { Session } from './session.js';
import { ToolError } from './tool.js';

/** What each way sees on the session's device, or why not: appdyno's proxy first, then the device's own. */
export async function pathsOf(ctx: ServerContext, s: Session): Promise<NetworkPath[]> {
  const network = s.device.network;
  // a way that runs in the server's process, as a probe that sends to appdyno's proxy and a trace, has none where that
  // process is a command line's
  const own = ((await network?.paths()) ?? []).map((p) => {
    const held = p.sees && !s.owner ? inServer(p.via, network) : undefined;
    return held ? { via: p.via, refused: held } : p;
  });
  const was = await proxyNow(s).catch((e: unknown) =>
    e instanceof Error ? e : new Error(String(e)),
  );
  const proxy: NetworkPath = await ownProxyPath(s, ctx.policy, was);
  return [proxy, ...own];
}

/**
 * The way of a start that names none: the one that lists an app's requests, where the device has one alone. A proxy is
 * never taken so, as it is the device's own setting, nor a count of packets, which lists none.
 */
export async function onlyWay(ctx: ServerContext, s: Session) {
  const here = (await pathsOf(ctx, s)).filter((p) => p.sees).map((p) => p.via);
  const [one, ...more] = here.filter((via) => via === 'probe' || via === 'dart' || via === 'trace');
  if (one && more.length === 0) return one;
  throw new ToolError(
    `start needs via: ${here.length ? `this device has ${here.join(', ')}` : `none of ${VIA.join(', ')} works on this device`}`,
    'INVALID_ARGUMENT',
    'capture_network paths says what each sees, and what it costs',
  );
}

/** The one app a probe goes into: the one named or selected, else the one in front on a read now, the home screen aside. */
export async function probeInto(s: Session, policy: Policy, named: string | undefined) {
  if (named) return named;
  const screen = await s.current();
  const app = appInFront(screen.tree, s.device.platformScreen);
  if (app && !s.device.platformScreen.homeScreen?.(app)) return checkApp(policy, app);
  throw new ToolError(
    'the probe goes into one app, and none is named, selected or in front: give app',
    'INVALID_ARGUMENT',
    NO_APP_HINT,
  );
}
