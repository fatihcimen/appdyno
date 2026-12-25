import {
  callBy,
  deviceState,
  doneInTime,
  must,
  Owner,
  reportProgress,
  throttleOf,
  type NetworkAnswer,
  type NetworkSource,
  type NetworkVia,
} from '@appdyno/core';
import { z } from 'zod';
import { closeOwnProxy, ownProxy, startOwnProxy } from './network-own.js';
import { checkRules, checkSentTo, ruleId, ruleLine, rulesOf, withRule } from './network-rules.js';
import type { Policy } from './policy.js';
import { Handle } from './schemas.js';
import type { Session } from './session.js';
import { restoreCondition } from './conditions-change.js';
import { ToolError } from './tool.js';

export const VIA = ['proxy', 'probe', 'packets', 'bytes', 'trace', 'dart'] as const;

const Capture = z.object({
  via: z.enum(VIA),
  since: z.number(),
  handle: Handle.optional(),
  proxy: z.string().optional(),
  /** The probe keeps each request's headers and bodies. */
  bodies: z.boolean().optional(),
  /** The probe's rules, each as its line, and how slow it makes the network, as its word. */
  rules: z.array(z.string()).optional(),
  throttle: z.string().optional(),
  /** An action fails when a request of the app's got a 5xx or failed on its way, and no rule made it. */
  strict: z.boolean().optional(),
  /** A request no rule takes fails. */
  unmatched: z.literal('fail').optional(),
  owner: Owner.optional(),
  /** When the device's way to the proxy was last made again: what the app asked for while it was lost is in no list. */
  lostUntil: z.number().optional(),
  /**
   * Who started it, who set its throttle, and who made each rule, by the rule's id: a client by the name it gave, a
   * flow by its file, `cli` for a command line. A label for a person, as a client names itself; never a check.
   */
  by: z.string().optional(),
  throttleBy: z.string().optional(),
  rulesBy: z.record(z.string(), z.string()).optional(),
});
export type Capture = z.infer<typeof Capture>;

/** Who what this call sets is by. */
export const byNow = () => callBy() ?? 'cli';

/** A capture after a change, a rule new to it and a throttle new or changed by whoever made the change, the rest by whom they were. */
function authored(was: Capture, next: Capture): Capture {
  const by = byNow();
  const { rulesBy: _, throttleBy: given, ...rest } = next;
  const rulesBy = Object.fromEntries(
    (next.rules ?? []).map((line) => {
      const id = ruleId(line);
      return [id, was.rulesBy?.[id] ?? by];
    }),
  );
  const throttleBy =
    next.throttle === undefined
      ? undefined
      : next.throttle === was.throttle
        ? (was.throttleBy ?? by)
        : // one put back, as a flow's end puts back the throttle it changed, is by whom it was
          given !== undefined && given !== was.throttleBy
          ? given
          : by;
  return {
    ...rest,
    ...(Object.keys(rulesBy).length > 0 && { rulesBy }),
    ...(throttleBy && { throttleBy }),
  };
}

/** The device's capture. */
export const captures = deviceState('network', Capture);

/** A capture by appdyno's own proxy, whose folder this tool reads as it reads a probe's. */
export const byOwnProxy = (c: Capture | undefined) =>
  c?.via === 'proxy' && c.handle?.port !== undefined;

/**
 * The CA of appdyno's proxy a capture runs: its own, or the one beside a probe, whose app's web views take only a CA
 * the device trusts.
 */
export const proxyCa = (c: Capture | undefined) => {
  const ca = byOwnProxy(c) || c?.handle?.port !== undefined ? c?.handle?.ca : undefined;
  return typeof ca === 'string' ? ca : undefined;
};

/** A capture that takes rules, a throttle and bodies of its own: the probe's, or appdyno's proxy's. */
export const takesRules = (c: Capture | undefined) => c?.via === 'probe' || byOwnProxy(c);

/** What reads and tells a capture: appdyno's proxy, or the device's own way. */
export const wayOf = (s: Pick<Session, 'device'>, c: Capture | undefined) =>
  byOwnProxy(c) ? ownProxy : s.device.network;

/** The app whose network probe a running capture reads: a restore and a session's end leave that probe held. */
export const capturingApp = (serial: string) => {
  const app = captures.read(serial)?.handle?.app;
  return typeof app === 'string' ? app : undefined;
};

/** What a running capture has seen so far, `bare` with nothing asked of the device beside; none from a proxy of a person's own, whose list comes as a HAR file. */
export async function readCapture(
  s: Session,
  c: Capture,
  bare = false,
): Promise<NetworkAnswer | undefined> {
  if (c.via === 'proxy' && !byOwnProxy(c)) return undefined;
  const answer = await must(wayOf(s, c), "the device's capture").read(
    must(c.handle, "the capture's handle"),
    bare,
  );
  if (bare) return answer;
  const again =
    byOwnProxy(c) && c.proxy ? await s.device.settings.proxyAgain?.(c.proxy) : undefined;
  return lackingSince(s.device.serial, c, again ? noted(answer, again) : answer, again);
}

const noted = (a: NetworkAnswer, m: string) => ({ ...a, note: a.note ? `${a.note}; ${m}` : m });

/** Why a list lacks requests for as long as its capture runs, once the way to the proxy was lost. */
const LOST_WAY =
  "the device lost its way to appdyno's proxy for a time (what the app asked for then is not in the list)";

/**
 * An answer that says what its capture lost, `lost` now or as an earlier read found it, which alone was told: the next
 * would take the list for whole.
 */
function lackingSince(serial: string, c: Capture, answer: NetworkAnswer, lost = answer.lost) {
  const kept = lost
    ? captures.update(serial, (x) => (x?.since === c.since ? { ...x, lostUntil: Date.now() } : x))
    : captures.read(serial);
  if (kept?.since !== c.since || kept.lostUntil === undefined) return answer;
  const told = lost ? answer : noted(answer, LOST_WAY);
  // a reason the driver gives holds for the whole list
  return told.lacks ? told : { ...told, lacks: LOST_WAY, lacksUntil: kept.lostUntil };
}

/**
 * Ends a capture read only once it has ended, as an iPhone's trace, which takes its tool about a minute, no later than
 * the call is to be answered by: one still saving then is refused as such and stays, and the same stop made again, or a
 * read, takes what it saved. A command line and the library wait for it whole.
 */
export async function endedInTime(s: Session, c: Capture) {
  const end = c.handle && !byOwnProxy(c) ? s.device.network?.end?.(c.handle) : undefined;
  if (end && !(await doneInTime(end)))
    throw new ToolError(
      `the ${c.via} on ${s.device.serial} is still being saved: its tool takes about a minute from the stop`,
      'TIMEOUT',
      'capture_network stop again lists its requests once it is saved, and nothing of it is lost meanwhile',
    );
}

/** All a capture saw, for save at its stop: a way read only once it has ended, as an iPhone's trace, is ended first. */
export async function readToEnd(s: Session, c: Capture) {
  if (c.handle && !byOwnProxy(c)) await s.device.network?.end?.(c.handle);
  return readCapture(s, c);
}

/**
 * Ends a device's capture, its proxy put back; what the way saw to the end. A log that could not be read is in the
 * answer's `unread`, once all is taken back: a stop that throws for it would leave the rest where it is.
 */
export async function endCapture(s: Session): Promise<NetworkAnswer | undefined> {
  const serial = s.device.serial;
  const c = captures.read(serial);
  if (!c) return undefined;
  let answer: NetworkAnswer = { entries: [] };
  try {
    const way = wayOf(s, c);
    if (c.handle && way) answer = await way.stop(c.handle);
  } finally {
    // a probe's proxy, where it runs here, whatever its device did: it would end by itself once it saw its folder gone
    if (c.via === 'probe' && c.handle?.port !== undefined) closeOwnProxy(c.handle);
    if (c.via === 'proxy') await restoreCondition(s, 'proxy');
    captures.remove(serial);
  }
  return answer;
}

/** A capture by a way of the device's own; the probe restarts `app` with it. */
export async function startOwn(
  s: Session,
  via: NetworkVia,
  app: string | undefined,
  bodies: boolean,
) {
  const network = s.device.network;
  if (!network) throw new ToolError(`this device has no ${via} way: use proxy`, 'UNSUPPORTED');
  const way = (await network.paths()).find((p) => p.via === via);
  if (way?.refused) throw new ToolError(way.refused, 'UNSUPPORTED');
  if (bodies && via !== 'probe' && via !== 'trace' && via !== 'dart')
    throw new ToolError(
      `${via} keeps no bodies: only the probe, a trace and dart do`,
      'UNSUPPORTED',
    );
  const held = inServer(via, network);
  if (held && !s.owner) throw new ToolError(held, 'UNSUPPORTED', IN_PROCESS_HINT);
  const proxied = via === 'probe' && network.probesThroughProxy === true;
  // a simulator's probe sends its app's web views to appdyno's proxy beside it, where this is the server's process: a
  // command line's would end the proxy with its command
  const beside =
    via === 'probe' && !proxied && !!s.owner && (await network.proxyBeside?.()) === true;
  reportProgress(`starting ${via}`);
  const proxy =
    proxied || beside
      ? await startOwnProxy({
          bodies,
          emulator: s.device.virtual,
          ...(beside && { numbersFrom: BESIDE_NUMBERS }),
        })
      : undefined;
  const handle = await network.start(via, app, bodies, proxy).catch(async (e: unknown) => {
    if (proxy) await ownProxy.stop(proxy);
    throw e;
  });
  const capture: Capture = {
    via,
    since: Date.now(),
    handle,
    ...(bodies && { bodies: true }),
    owner: s.owner,
    by: byNow(),
  };
  captures.write(s.device.serial, capture);
  if (via === 'probe') s.acted();
  return { capture, sees: way?.sees };
}

/** Where the numbers of what appdyno's proxy beside a simulator's probe carries start: past the probe's own. */
const BESIDE_NUMBERS = 1_000_000;

/** Why `strict` is the probe's alone. */
export const BY_APP =
  "strict goes by the probe: appdyno's proxy takes every app's requests, and another app's failure would fail an action";

const NO_PROBE_HINT =
  "a simulator has the probe, and an Android device has it for a debuggable build; elsewhere appdyno's proxy takes them, capture_network start via=proxy, and an Android device is slowed by set_device network too";

/** Why a probe that sends to appdyno's proxy does not start from a command line. */
export const PROBE_IN_PROCESS =
  "the probe sends the app's requests to appdyno's proxy, which runs in the server's process, and a command line's ends with its command";
const IN_PROCESS_HINT = 'run it through appdyno mcp';

/** Why a way that runs in the server's process does not start from a command line, whose process ends with it; none where it does not. */
export const inServer = (via: NetworkVia, network: NetworkSource | undefined) =>
  via === 'trace'
    ? "a trace records in the server's process, and a command line's ends with its command"
    : via === 'probe' && network?.probesThroughProxy
      ? PROBE_IN_PROCESS
      : undefined;

/**
 * The probe's capture, which its rules and its throttle live in: the one that runs, or one started for `app`, which
 * restarts it. `bodies`: it keeps them, from its start or, where it runs without, from here on.
 */
export async function probeCapture(
  s: Session,
  app: string | undefined,
  what: string,
  bodies: boolean | undefined,
) {
  const serial = s.device.serial;
  const now = captures.read(serial);
  if (now?.via === 'trace')
    throw new ToolError(
      `${what} goes by the probe or appdyno's proxy, and a trace only reads`,
      'UNSUPPORTED',
      "stop the trace, then capture_network start via=proxy for appdyno's proxy; set_device network slow slows the whole iPhone",
    );
  if (now && !takesRules(now))
    throw new ToolError(
      `${what} goes by the probe or appdyno's proxy, and ${now.via}${now.proxy ? ` through ${now.proxy}` : ''} is capturing on ${serial}: stop it first`,
      'INVALID_ARGUMENT',
    );
  if (!wayOf(s, now)?.control)
    throw new ToolError(
      `${what} goes by the probe, which this device has not`,
      'UNSUPPORTED',
      NO_PROBE_HINT,
    );
  if (now) {
    if (bodies && !now.bodies) changeCapture(s, (c) => ({ ...c, bodies: true }));
    return { capture: now, started: false };
  }
  if (!app) throw new ToolError(`${what} goes into one app: give app`, 'INVALID_ARGUMENT');
  return { capture: (await startOwn(s, 'probe', app, bodies === true)).capture, started: true };
}

/** What the capture's probe does from now on, as the capture has it. */
function tellProbe(s: Session, c: Capture) {
  const throttle = c.throttle === undefined ? undefined : throttleOf(c.throttle);
  const network = must(wayOf(s, c), 'a capture');
  if (!network.control)
    throw new ToolError('this device has no probe', 'UNSUPPORTED', NO_PROBE_HINT);
  network.control(must(c.handle, 'its handle'), {
    bodies: c.bodies === true,
    rules: rulesOf(c.rules ?? []),
    ...(c.unmatched && { unmatched: c.unmatched }),
    ...(throttle && { throttle }),
  });
}

/**
 * Every change to what the probe's capture holds, by anyone: read as it stands, changed, told to the probe and written,
 * all under its file's lock, so that what another process changed a moment before is kept. `lenient`, as a flow's end
 * is: a capture that has ended is left so, and a list the probe will not take is kept, for the next change to say why,
 * and `lenient` hears why.
 */
function changeCapture(
  s: Session,
  change: (now: Capture) => Capture,
  lenient?: (untold: Error) => void,
) {
  const serial = s.device.serial;
  return captures.update(serial, (now) => {
    if (!now || !takesRules(now)) {
      if (lenient) return now;
      throw new ToolError(`the capture on ${serial} ended meanwhile`, 'NOT_FOUND');
    }
    const next = authored(now, change(now));
    try {
      tellProbe(s, next);
    } catch (e) {
      // a rule that stays has lost the file it answers with
      if (!lenient) throw e;
      lenient(e as Error);
    }
    return next;
  });
}

/**
 * The capture's rules replaced by `lines`; with `add` those after the ones there; with `rule` the rule of that id
 * replaced in its place by the one line, or taken out by none. `started`: the app restarted.
 */
export async function setRules(
  s: Session,
  policy: Policy,
  app: string | undefined,
  lines: string[],
  add = false,
  rule?: string,
  bodies?: boolean,
) {
  // refused before anything starts, where a line is no rule or sends requests where it may not
  checkRules(policy, lines);
  checkSentTo(policy, lines);
  const given = lines.map(ruleLine);
  // a rule named is one a running capture holds: none is started to look for it
  if (rule !== undefined && !captures.read(s.device.serial)) withRule([], rule);
  const { started } = await probeCapture(s, app, 'a rule', bodies);
  const capture = changeCapture(s, (c) => {
    const now = c.rules ?? [];
    const rules =
      rule === undefined
        ? [...(add ? now.filter((l) => !given.includes(l)) : []), ...given]
        : withRule(now, rule, given[0]);
    return { ...c, rules };
  });
  return { capture: must(capture, 'the capture'), started };
}

/** What a flow's steps change of a capture beside its rules, as it stood before the flow. */
export type Held = Pick<Capture, 'strict' | 'unmatched' | 'throttle' | 'throttleBy'>;
export const heldNow = (serial: string): Held => {
  const c = captures.read(serial);
  return {
    strict: c?.strict,
    unmatched: c?.unmatched,
    throttle: c?.throttle,
    throttleBy: c?.throttleBy,
  };
};

/**
 * Takes out the rules of those lines, as a flow's end takes out what its steps added, and puts back what else its
 * steps changed, the throttle among it; the rest stay. What kept the probe from being told, which then answers as it
 * did; none where it was.
 */
export function dropRules(
  s: Session,
  lines: string[],
  was: Held = heldNow(s.device.serial),
): string | undefined {
  const now = captures.read(s.device.serial);
  if (!now || !takesRules(now) || !wayOf(s, now)?.control) return undefined;
  const same = (['strict', 'unmatched', 'throttle'] as const).every((k) => now[k] === was[k]);
  if (lines.length === 0 && same) return undefined;
  const gone = lines.map(ruleLine);
  let untold: string | undefined;
  changeCapture(
    s,
    ({ strict: _, unmatched: __, throttle: ___, throttleBy: ____, ...rest }) => ({
      ...rest,
      ...(rest.rules && { rules: rest.rules.filter((l) => !gone.includes(l)) }),
      ...(was.strict && { strict: true }),
      ...(was.unmatched && { unmatched: was.unmatched }),
      ...(was.throttle && {
        throttle: was.throttle,
        ...(was.throttleBy && { throttleBy: was.throttleBy }),
      }),
    }),
    (e) => (untold = `the probe still answers by the rules it had: ${e.message}`),
  );
  return untold;
}

/** How slow the capture's probe makes the app's network, by its word; `full` is no slower. */
export async function setThrottle(
  s: Session,
  app: string | undefined,
  word: string,
  bodies?: boolean,
) {
  const full = throttleOf(word) === undefined;
  const { started } = await probeCapture(s, app, 'a throttle', bodies);
  const capture = changeCapture(s, ({ throttle: _, ...rest }) =>
    full ? rest : { ...rest, throttle: word.trim() },
  );
  return { capture: must(capture, 'the capture'), started };
}

/**
 * What a capture holds beside its rules, kept with the probe's capture as they are: whether an action fails for a
 * request that failed under it, and whether a request no rule takes fails.
 */
export async function setKept(
  s: Session,
  app: string | undefined,
  to: { strict?: boolean | undefined; unmatched?: 'pass' | 'fail' | undefined },
  bodies?: boolean,
) {
  if (to.strict && byOwnProxy(captures.read(s.device.serial)))
    throw new ToolError(BY_APP, 'UNSUPPORTED');
  const { started } = await probeCapture(s, app, 'strict and unmatched', bodies);
  const capture = changeCapture(s, ({ strict, unmatched, ...rest }) => ({
    ...rest,
    ...((to.strict ?? strict) && { strict: true }),
    ...((to.unmatched ?? unmatched) === 'fail' && { unmatched: 'fail' as const }),
  }));
  return { capture: must(capture, 'the capture'), started };
}
