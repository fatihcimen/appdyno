import type { NetworkPath, NetworkVia } from '@appdyno/core';
import { appInFront } from './apps-guard.js';
import type { ServerContext } from './context.js';
import { inServer, VIA } from './network-capture.js';
import { ownProxyPath, ownProxyRefusal, proxyNow } from './network-own-start.js';
import { checkApp, NO_APP_HINT, type Policy } from './policy.js';
import type { Session } from './session.js';
import { ToolError } from './tool.js';

/** What each way sees on the session's device, or why not: appdyno's proxy first, then the device's own. */
async function pathsOf(ctx: ServerContext, s: Session): Promise<NetworkPath[]> {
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

/** The way a start takes for an app where none is named, and why. */
export type Best = { via: NetworkVia; why: string; app?: string | undefined };
/** Why no way is taken unasked, and what to do; no reason where all there is to say is what the device has. */
type NoBest = { via?: undefined; why?: string; hint: string };

/** Why a command line, which ends with its command, starts none of what lists an app's requests, and who does. */
const IN_A_COMMAND: NoBest = {
  why: "a capture that lists this app's requests ends with its command, so none can start here",
  hint: 'ask your agent, or open the Network window with appdyno hub',
};

/**
 * The ways by what they cost, the least first: `dart` restarts nothing, the probe restarts the app, a trace does and is
 * read at its stop alone, a proxy is the device's own setting, and the counts list no request.
 */
const BY_COST: readonly NetworkVia[] = ['dart', 'probe', 'trace', 'proxy', 'packets', 'bytes'];
const WHAT_EACH = 'capture_network paths says what each sees, and what it costs';

/** The app in front on a read now, the home screen aside: one `--allow-apps` leaves out is refused. */
async function inFront(s: Session, policy: Policy) {
  const app = appInFront((await s.current()).tree, s.device.platformScreen);
  return app && !s.device.platformScreen.homeScreen?.(app) ? checkApp(policy, app) : undefined;
}

/**
 * The way that lists an app's requests and changes least, of what a device has. A Flutter app's own requests are in
 * `dart` alone, and pass every other way by unseen. The probe takes another debug build. What is left takes a proxy,
 * which is a setting of the whole device: unasked only on an emulator that has none set, and never on a phone.
 */
async function choose(
  ctx: ServerContext,
  s: Session,
  named: string | undefined,
  paths: NetworkPath[],
): Promise<Best | NoBest> {
  const has = (via: NetworkVia) => paths.some((p) => p.via === via && p.sees);
  const network = s.device.network;
  if (!network?.about) {
    // a device that cannot tell of an app, as an iPhone: the one way that lists its requests, where there is one alone
    const [one, ...more] = BY_COST.slice(0, 3).filter(has);
    return one && more.length === 0
      ? {
          via: one,
          why: "no other way here lists requests and leaves the device's settings alone",
          app: named,
        }
      : { hint: WHAT_EACH };
  }
  const app = named ?? (await inFront(s, ctx.policy));
  if (!app)
    return {
      why: 'the best way is by the app, and none is named, selected or in front',
      hint: 'launch_app opens one, and start then takes the best way for it; manage_app list names the installed apps by id',
    };
  const { debuggable, anyBuild, flutter } = await network.about(app);
  if (flutter) {
    if (flutter.vm && has('dart')) return { via: 'dart', why: `${app} is a Flutter app`, app };
    return debuggable
      ? {
          why: `${app} is a Flutter app, whose requests dart alone lists, and its Dart VM service is not there now`,
          hint: 'launch_app restart:true starts it with one, then start again',
        }
      : {
          why: `${app} is a Flutter app that is no debug build, whose own requests no way here lists`,
          hint: "dart lists those of a debug or profile build that runs; via proxy those of its plugins and web views, by the device's proxy setting",
        };
  }
  const probe = paths.find((p) => p.via === 'probe');
  if (debuggable && probe?.sees) {
    const why = anyBuild ? 'a simulator lets it into any app' : `${app} is a debug build`;
    return { via: 'probe', why, app };
  }
  const command = s.owner ? undefined : IN_A_COMMAND;
  const why = debuggable
    ? `${app} is a debug build and ${probe?.refused ?? 'there is no probe here'}`
    : `${app} is no debug build, which the probe needs`;
  if (!s.device.virtual)
    return (
      command ?? {
        why,
        hint: "via proxy sees it, by this phone's own proxy setting, which stop puts back; a debug build needs none",
      }
    );
  const was = await proxyNow(s);
  if (was !== 'none' && !(was instanceof Error))
    return {
      why: `${why}, and this device goes through a proxy already, ${was}`,
      hint: "via proxy keeps that one, whose list its own export has; set_device proxy none first makes room for appdyno's",
    };
  const refused = await ownProxyRefusal(s, ctx.policy, was);
  return refused
    ? (command ?? { why: `${why}, and ${refused.message}`, hint: refused.hint ?? WHAT_EACH })
    : { via: 'proxy', why, app };
}

const noneBest = (why: string, hint: string) =>
  why === IN_A_COMMAND.why ? `${why}: ${hint}` : `none is best: ${why}`;

/** What each way sees, the one a start would take first and marked, the rest by what they cost, those refused last. */
export async function waysBest(ctx: ServerContext, s: Session, named: string | undefined) {
  const here = await pathsOf(ctx, s);
  // a list of what each way sees stands without it: an app that cannot be told of marks none
  const best = await choose(ctx, s, named, here).catch(() => undefined);
  const rank = (p: NetworkPath) =>
    p.via === best?.via ? -1 : BY_COST.indexOf(p.via) + (p.sees ? 0 : BY_COST.length);
  const ways = here.toSorted((a, b) => rank(a) - rank(b));
  const mark = best?.via && { via: best.via, why: best.why };
  const lines = ways.map(
    (p) =>
      `${p.via}${mark && p.via === mark.via ? ` (best here, as ${mark.why})` : ''}: ${p.sees ?? `no: ${String(p.refused)}`}`,
  );
  return {
    text: [
      ...(best && !best.via && best.why ? [noneBest(best.why, best.hint)] : []),
      ...lines,
    ].join('\n'),
    paths: ways.map((p) => (mark && p.via === mark.via ? { ...p, best: mark.why } : p)),
  };
}

/** The way of a start that names none, for the app named, selected or in front: refused where none is taken unasked. */
export async function bestWay(ctx: ServerContext, s: Session, named: string | undefined) {
  if (named) checkApp(ctx.policy, named);
  const paths = await pathsOf(ctx, s);
  const best = await choose(ctx, s, named, paths);
  if (best.via) return best;
  const here = paths.filter((p) => p.sees).map((p) => p.via);
  throw new ToolError(
    `start needs via: ${best.why ? `${best.why}; ` : ''}${here.length ? `this device has ${here.join(', ')}` : `none of ${VIA.join(', ')} works on this device`}`,
    'INVALID_ARGUMENT',
    best.hint,
  );
}

/** The one app a probe goes into: the one named or selected, else the one in front on a read now, the home screen aside. */
export async function probeInto(s: Session, policy: Policy, named: string | undefined) {
  const app = named ?? (await inFront(s, policy));
  if (app) return app;
  throw new ToolError(
    'the probe goes into one app, and none is named, selected or in front: give app',
    'INVALID_ARGUMENT',
    NO_APP_HINT,
  );
}
