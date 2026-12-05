import { connect } from 'node:net';
import {
  callClient,
  must,
  noteInAnswer,
  unreadLog,
  type NetworkAnswer,
  type NetworkPath,
} from '@appdyno/core';
import { STATUS } from '@appdyno/flows';
import type { ServerContext } from './context.js';
import { WINDOW } from './context-options.js';
import {
  endedLines,
  flightLine,
  line,
  networkAnswers,
  windowCounts,
  type Asked,
} from './network-answer.js';
import {
  captures,
  endCapture,
  readCapture,
  setKept,
  startOwn,
  BY_APP,
  endedInTime,
  inServer,
  readToEnd,
  takesRules,
  VIA,
  type Capture,
} from './network-capture.js';
import { diffLines, shapeLines, valueLine } from './network-body.js';
import { awaitRequest, searched } from './network-check.js';
import { notRead } from './network-watch.js';
import { harEntries } from './network-har.js';
import { hostPort, ownProxyStarted, SEES_OWN } from './network-own.js';
import { ownProxyRefusal, proxyNow, startOwnProxyCapture } from './network-own-start.js';
import { pairedNow } from './network-pair.js';
import { NetworkIn, NetworkOut } from './network-schemas.js';
import { release } from './network-hold.js';
import { sendAgain } from './network-send.js';
import { networkSetting, STRICT_ON } from './network-set.js';
import { appInFront } from './apps-guard.js';
import { checkApp, NO_APP_HINT, type Policy } from './policy.js';
import type { Session } from './session.js';
import { setCondition } from './settings.js';
import {
  beyond,
  defineOp,
  DESTRUCTIVE,
  reply,
  textOf,
  ToolError,
  type ToolResult,
} from './tool.js';
import { readInside } from './writes.js';

const SEES_PROXY =
  'a proxy you run, for the apps that keep the system proxy: HTTPS by its host unless the proxy decrypts it with its own CA on the device (none installed here); bodies only in its export. Not pinned apps';
/** How a start takes appdyno's own proxy, which a model names as it would a host. */
const OWN_PROXY = "leave proxy out for appdyno's own";
/** The actions that take `strict`: each starts the probe's capture, or changes what it does. */
const SETS: readonly string[] = ['start', 'mock', 'throttle'];
/** What a start by a way that restarts the app says of it. */
const STARTED: Partial<Record<string, (app: string) => string>> = {
  probe: (app) => `: ${app} was restarted with it`,
  trace: (app) =>
    `: ${app} was launched again under the recording; stop ends both and lists its requests, in about a minute`,
};
/** The ways whose stop lists what they saw: read only then, or as counts by host. */
const AT_STOP: readonly string[] = ['trace', 'packets', 'bytes'];
/**
 * The actions that change nothing on the device, and a release, which lets go a request another call may wait on: none
 * waits for the device's turn.
 */
const WAITS: readonly string[] = ['paths', 'read', 'check', 'release', 'send'];

const listening = (hostPort: string) =>
  new Promise<boolean>((resolve) => {
    const [host, port] = hostPort.split(':');
    const c = connect({ host: must(host, 'a host'), port: Number(port), timeout: 2_000 });
    const done = (v: boolean) => {
      c.destroy();
      resolve(v);
    };
    c.once('connect', () => done(true));
    c.once('error', () => done(false));
    c.once('timeout', () => done(false));
  });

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
  // appdyno's own is said only where a start would run it
  const refusal = await ownProxyRefusal(s, ctx.policy, was);
  const ours = !refusal;
  const paired = was instanceof Error ? pairedNow(s.device.serial) : undefined;
  const proxy: NetworkPath =
    typeof was === 'string'
      ? { via: 'proxy', sees: `${SEES_PROXY}. Now: ${was}.${ours ? ` ${SEES_OWN}` : ''}` }
      : ours
        ? {
            via: 'proxy',
            sees: paired
              ? `${SEES_OWN}, from the iPhone at ${paired.client}, paired in the Mac app on ${hostPort(paired.address, paired.port)}`
              : `${SEES_OWN}, on ${String(ctx.policy.proxyAddress)}, where a person points this device's Wi-Fi`,
          }
        : // a device a person points by hand: the server's flags that let appdyno's own run for it, as a start says
          {
            via: 'proxy',
            refused:
              refusal.message === was.message && refusal.hint
                ? `${was.message}; ${refusal.hint}`
                : was.message,
          };
  return [proxy, ...own];
}

/**
 * Refuses while a capture runs on the device, saying how it ends. One that has ended by itself, a packet trace at its
 * duration, is read and ended as `stop` would, and what `show` makes of what it saw is said in the lines this gives.
 */
async function endedOnItsOwn(
  s: Session,
  now: Capture,
  show: (end: NetworkAnswer) => Promise<ToolResult>,
) {
  const serial = s.device.serial;
  const at = now.handle && (await s.device.network?.endedAt?.(now.handle));
  if (at === undefined)
    throw new ToolError(
      `${now.via} has been capturing on ${serial} since ${new Date(now.since).toISOString()}`,
      'DEVICE_CLAIMED',
      'capture_network stop ends it',
    );
  // a trace ended at its limit may still be saving: the call answers in its time, and the next takes it
  await endedInTime(s, now);
  const saw = await endCapture(s).then(
    async (end) => textOf((await show(end ?? { entries: [] })).blocks),
    (e: unknown) => `it could not be read: ${e instanceof Error ? e.message : String(e)}`,
  );
  const when = at ? ` at ${new Date(at).toISOString()}` : '';
  return `the last capture on ${serial}, by ${now.via}, ended on its own${when}:\n${saw}`;
}

/**
 * The capture a mock or a throttle starts from: one of a way that takes no rules that has ended by itself, a packet
 * trace at its duration, is read and ended as `stop` would and said in the answer, as it holds the device no longer;
 * one that runs is left to the probe's capture to refuse.
 */
async function apartFromRules(
  s: Session,
  now: Capture | undefined,
  show: (c: Capture, end: NetworkAnswer) => Promise<ToolResult>,
) {
  if (!now || takesRules(now) || !now.handle) return now;
  if ((await s.device.network?.endedAt?.(now.handle)) === undefined) return now;
  noteInAnswer(await endedOnItsOwn(s, now, (end) => show(now, end)));
  return undefined;
}

/** The one app a probe goes into: the one named or selected, else the one in front on a read now, the home screen aside. */
async function probeInto(s: Session, policy: Policy, named: string | undefined) {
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

/**
 * A capture's end: what ended with it said first, its HAR written before its bodies go where asked, then its list, or
 * why it could not be read, once all it set is taken back.
 */
async function stopped(
  s: Session,
  now: Capture,
  asked: Asked,
  { clean, exportHar, answer }: ReturnType<typeof networkAnswers>,
) {
  await endedInTime(s, now);
  // written before it ends, as its bodies go with it; one that cannot be read ends all the same, unsaved
  const last = asked.save ? await readToEnd(s, now).catch(unreadLog) : undefined;
  const saved =
    last?.unread === undefined ? await exportHar(s, now, last?.entries ?? [], asked) : undefined;
  const end = (await endCapture(s)) ?? { entries: [] };
  const { save: _, ...rest } = asked;
  const unread = last?.unread ?? end.unread;
  // what ended with it first, then why its list could not be read
  const done = [
    ...endedLines(now),
    `stopped the capture by ${now.via}, and took back what it set`,
  ].join('\n');
  const why =
    unread === undefined
      ? undefined
      : notRead(now, done, unread, clean, 'capture_network start begins one anew');
  const told = why
    ? { ...end, unread: why, note: [why, end.note].filter(Boolean).join('; ') }
    : end;
  // a list of requests read while the capture ran is not said again at its end, but to a person's window, which keeps
  // it; a trace and a packet trace are read at their stop alone, and bytes are counts by host, no requests
  if (why || callClient() === WINDOW || AT_STOP.includes(now.via))
    return answer(s, now, told, rest, now.via, saved, true);
  const ended = end.entries.filter((e) => !e.inFlight);
  const { total, failed } = windowCounts(ended).counts;
  const lastId = ended.at(-1)?.id;
  const counted = `${total} request${total === 1 ? '' : 's'} from ${now.via} since ${new Date(now.since).toISOString()}${lastId === undefined ? '' : `; last id ${lastId}`}${failed ? `; ${failed} went wrong` : ''}`;
  const head = endedLines(now);
  const t = [
    ...head,
    head.length ? counted : `stopped: ${counted}`,
    ...(end.note ? [end.note] : []),
    ...flightLine(end.entries),
    saved
      ? `${saved}; read with har lists them`
      : 'its list and bodies went with it: stop with save keeps them in a HAR, which read with har lists',
  ].join('\n');
  return reply(t, {
    source: now.via,
    ...(saved && { saved }),
    ...(end.note && { note: end.note }),
  });
}

export function networkOps(ctx: ServerContext) {
  const answers = networkAnswers(ctx);
  const { clean, shownOf, detailOf, answer, whole } = answers;

  const setting = networkSetting(ctx, answers);

  return [
    defineOp({
      name: 'capture_network',
      title: 'Network traffic',
      description:
        "Capture an app's network traffic, mock and throttle it. paths: what each way sees; start (via proxy: appdyno's own or proxy host:port; probe: restarts the app, strict; bodies); read (id: one request whole; contains, method, status, has; har: an export; save: a .har); check: waits for a request; mock (rules; add; from; unmatched); throttle; release (id, edit): a held one; send (id, edit): again from this Mac; stop. The whole device: set_device network. Returns requests, bounded; installs no certificate.",
      input: NetworkIn,
      output: NetworkOut,
      // it stands between the app and the hosts it talks to
      annotations: beyond(DESTRUCTIVE),
      // a read and a wait for a request change nothing: neither holds the device's turn, so a tap goes on beside a check
      readsOnly: ({ action }) => WAITS.includes(action),
      run: async ({ action, via, proxy, app, bodies, har, id, rules, add, throttle, ...given }) => {
        const { strict, has, timeoutMs, from, unmatched, path, shape, diff, rule, edit, ...asked } =
          given;
        const s = await ctx.session();
        const serial = s.device.serial;
        const now = captures.read(serial);
        const target = app ?? s.appId;
        if (asked.status && !STATUS.test(asked.status))
          throw new ToolError(
            `status: 404, 4xx or failed, not ${asked.status}`,
            'INVALID_ARGUMENT',
          );
        const cuts = path !== undefined || shape === true || diff !== undefined;
        if (cuts && (action !== 'read' || id === undefined || har))
          throw new ToolError('path, shape and diff go with read and id', 'INVALID_ARGUMENT');
        if (edit !== undefined && action !== 'release' && action !== 'send')
          throw new ToolError('edit goes with release and send', 'INVALID_ARGUMENT');
        if (action === 'release') return release(s, ctx.policy, now, id, edit, clean);
        if (action === 'send') return sendAgain(s, ctx.policy, now, { id, edit }, clean);
        if (action === 'paths') {
          const ways = await pathsOf(ctx, s);
          const t = ways.map((p) => `${p.via}: ${p.sees ?? `no: ${String(p.refused)}`}`).join('\n');
          return reply(clean(t), { paths: ways });
        }
        if (strict !== undefined && !SETS.includes(action))
          throw new ToolError('strict goes with start, mock or throttle', 'INVALID_ARGUMENT');
        if (action !== 'mock' && (from ?? unmatched ?? rule) !== undefined)
          throw new ToolError('from, unmatched and rule go with mock', 'INVALID_ARGUMENT');
        if (action === 'mock' || action === 'throttle') {
          const { save: _, ...rest } = asked;
          const left = await apartFromRules(s, now, (c, end) => answer(s, c, end, rest, c.via));
          return setting(
            s,
            left,
            target,
            { action, rules, add, rule, from, unmatched, strict, throttle, bodies },
            asked,
          );
        }
        if (action === 'start') {
          if (!via) {
            const here = (await pathsOf(ctx, s)).filter((p) => p.sees).map((p) => p.via);
            throw new ToolError(
              `start needs via: ${here.length ? `this device has ${here.join(', ')}` : `none of ${VIA.join(', ')} works on this device`}`,
              'INVALID_ARGUMENT',
              'capture_network paths says what each sees, and what it costs',
            );
          }
          if (strict !== undefined && via !== 'probe')
            throw new ToolError(
              via === 'proxy' ? BY_APP : `strict goes by the probe, not by ${via}`,
              'INVALID_ARGUMENT',
            );
          if (target) checkApp(ctx.policy, target);
          const { save: _, ...rest } = asked;
          const ended =
            now && (await endedOnItsOwn(s, now, (end) => answer(s, now, end, rest, now.via)));
          const told = (t: string) => reply(ended ? `${t}\n${ended}` : t, { done: t });
          if (via === 'proxy') {
            const was = await proxyNow(s);
            if (proxy === undefined && (was === 'none' || was instanceof Error)) {
              const { capture, paired } = await startOwnProxyCapture(
                s,
                ctx.policy,
                bodies === true,
                was,
              );
              const running =
                target && (await s.device.appRunning(target).catch(() => false))
                  ? target
                  : undefined;
              return told(
                ownProxyStarted(
                  capture,
                  was instanceof Error,
                  ctx.policy.proxyAddress,
                  running,
                  paired,
                ),
              );
            }
            if (was instanceof Error) throw was;
            const want = proxy ?? was;
            if (want === 'none')
              throw new ToolError(
                `give proxy: host:port (this device has none set)`,
                'INVALID_ARGUMENT',
              );
            if (!/^[\w.-]+:\d+$/.test(want))
              throw new ToolError(`proxy: host:port, not ${want}`, 'INVALID_ARGUMENT', OWN_PROXY);
            // a device left on a dead proxy has no network at all
            if (/^(127\.0\.0\.1|localhost):/.test(want) && !(await listening(want)))
              throw new ToolError(
                `nothing listens on ${want}: start your proxy first`,
                'NOT_FOUND',
              );
            if (was !== want) await setCondition(s, 'proxy', want);
            captures.write(serial, { via, since: Date.now(), proxy: want, owner: s.owner });
            return told(
              `traffic goes through ${want}${was === want ? ' (it already did)' : `, ${was} before`}. ${SEES_PROXY}`,
            );
          }
          // what it sees, paths says
          const into = via === 'probe' ? await probeInto(s, ctx.policy, target) : target;
          await startOwn(s, via, into, bodies === true);
          if (strict !== undefined) await setKept(s, into, { strict });
          return told(
            `capturing by ${via}${STARTED[via]?.(String(into)) ?? ''}${strict ? `; ${STRICT_ON}` : ''}`,
          );
        }
        if (action === 'stop') {
          if (!now) throw new ToolError(`no capture runs on ${serial}`, 'NOT_FOUND');
          return stopped(s, now, asked, answers);
        }
        // read
        if (har) {
          if (has !== undefined)
            throw new ToolError("has reads a capture's bodies, not a file's", 'INVALID_ARGUMENT');
          // a client names the file, and what it holds comes back in the answer
          const entries = await harEntries(readInside(ctx.policy, har), now?.since);
          return answer(s, undefined, { entries }, asked, har);
        }
        if (!now)
          throw new ToolError(
            `no capture runs on ${serial}: start one, or give har (a proxy's export)`,
            'NOT_FOUND',
          );
        const read = await readCapture(s, now);
        if (!read)
          throw new ToolError(
            `the traffic went through ${String(now.proxy)}, whose list this tool cannot read: export the proxy's session as HAR and give har`,
            'UNSUPPORTED',
          );
        if (has !== undefined && !now.bodies)
          throw new ToolError(
            'has reads a body, and this capture keeps none: start with bodies: true',
            'INVALID_ARGUMENT',
          );
        if (action === 'check') {
          const again = async () => ((await readCapture(s, now, true)) ?? read).entries;
          const found = shownOf(
            await awaitRequest(again, detailOf(s, now), { ...asked, has, timeoutMs }, clean),
          );
          const t = `found: ${line(found, true)}`;
          return reply(t, { done: t, entries: [found], source: now.via });
        }
        if (id === undefined) {
          const found =
            has === undefined ? { read, asked } : await searched(read, detailOf(s, now), asked, has);
          const source = now.via === 'proxy' ? 'the proxy' : now.via;
          return answer(s, now, found.read, found.asked, source);
        }
        const one = read.entries.find((e) => e.id === id);
        if (!one)
          throw new ToolError(
            `no request ${id}: this capture has ${read.entries.length}`,
            'NOT_FOUND',
          );
        const shown = shownOf(one);
        const detail = await detailOf(s, now)(id);
        // a socket's messages by their text, as many as asked
        if (!cuts) return whole(shown, detail, asked, now.via);
        if (!now.bodies)
          throw new ToolError(
            'path, shape and diff read a body, and this capture keeps none: start with bodies: true',
            'INVALID_ARGUMENT',
          );
        const other = diff === undefined ? undefined : read.entries.find((e) => e.id === diff);
        if (diff !== undefined && !other) throw new ToolError(`no request ${diff}`, 'NOT_FOUND');
        const lines = [
          line(shown, true),
          ...(path === undefined ? [] : [valueLine(detail, path, clean)]),
          ...(shape ? shapeLines(detail) : []),
          ...(other && diff !== undefined
            ? diffLines(
                { e: shownOf(other), d: await detailOf(s, now)(diff) },
                { e: shown, d: detail },
                clean,
              )
            : []),
        ];
        return reply(lines.join('\n'), { entries: [shown], source: now.via, detail: lines });
      },
    }),
  ];
}
