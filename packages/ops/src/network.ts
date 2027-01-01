import { connect } from 'node:net';
import { callClient, must, noteInAnswer, unreadLog, type NetworkAnswer } from '@appdyno/core';
import { STATUS } from '@appdyno/flows';
import type { Answers } from './answers.js';
import type { ServerContext } from './context.js';
import { WINDOW } from './context-options.js';
import { endedLines, flightLine, networkAnswers, type Asked } from './network-answer.js';
import {
  captures,
  keepsBodies,
  probeCapture,
  readCapture,
  setKept,
  startOwn,
  BY_APP,
  takesRules,
  type Capture,
} from './network-capture.js';
import { endCapture, endedInTime, readToEnd } from './network-end.js';
import { checked } from './network-check.js';
import { captureDetail } from './network-detail.js';
import { mustHave, narrowed, readHar, readOne } from './network-read.js';
import { tieByTime } from './network-ties.js';
import { notRead } from './network-watch.js';
import { ownProxyStarted } from './network-own.js';
import { proxyNow, SEES_PROXY, startOwnProxyCapture } from './network-own-start.js';
import { NETWORK_WORDS, NetworkIn, NetworkOut } from './network-schemas.js';
import { release } from './network-hold.js';
import { toKeepBodies } from './network-kept.js';
import { countOf, judged, judgeOf } from './network-problems.js';
import { sendAgain } from './network-send.js';
import { onceItStands } from './network-stands.js';
import { asksOnlyBodies, keepsFromHere, startedBy, takenAs } from './network-started.js';
import { networkSetting } from './network-set.js';
import { bestWay, probeInto, waysBest } from './network-ways.js';
import { checkApp } from './policy.js';
import type { Session } from './session.js';
import { setCondition } from './conditions-change.js';
import {
  beyond,
  defineOp,
  DESTRUCTIVE,
  refuseGiven,
  reply,
  textOf,
  ToolError,
  type ToolResult,
} from './tool.js';

/** How a start takes appdyno's own proxy, which a model names as it would a host. */
const OWN_PROXY = "leave proxy out for appdyno's own";
/** The actions that take `strict`: each starts the probe's capture, or changes what it does. */
const SETS: readonly string[] = ['start', 'mock', 'throttle'];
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

/** When the device's capture ended by itself, a packet trace at its duration: one that runs refuses, saying how it ends. */
async function endOf(s: Session, now: Capture) {
  const at = now.handle && (await s.device.network?.endedAt?.(now.handle));
  if (at !== undefined) return at;
  throw new ToolError(
    `${now.via} has been capturing on ${s.device.serial} since ${new Date(now.since).toISOString()}`,
    'DEVICE_CLAIMED',
    'capture_network read has what it saw so far; capture_network stop ends it',
  );
}

/**
 * A capture that has ended by itself, at `at`, read and ended as `stop` would: what `show` makes of what it saw is said
 * in the lines this gives.
 */
async function endedOnItsOwn(
  s: Session,
  now: Capture,
  at: number,
  show: (end: NetworkAnswer) => Promise<ToolResult>,
) {
  const serial = s.device.serial;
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
  const at = await s.device.network?.endedAt?.(now.handle);
  if (at === undefined) return now;
  noteInAnswer(await endedOnItsOwn(s, now, at, (end) => show(now, end)));
  return undefined;
}

/**
 * What tells a capture's problems at its end: its GraphQL answers are looked in while their bodies are still there. One
 * read at its stop alone, or whose log cannot be read, is judged by its statuses, and the stop says of the log why.
 */
async function judgeAtEnd(s: Session, now: Capture) {
  const looks = now.bodies === true && !AT_STOP.includes(now.via);
  const seen = looks ? await readCapture(s, now, true).catch(() => undefined) : undefined;
  return judgeOf(s, now, seen?.entries ?? [], Infinity);
}

/**
 * A capture's end: what ended with it said first, its HAR written before its bodies go where asked, then its list, or
 * why it could not be read, once all it set is taken back.
 */
async function stopped(
  s: Session,
  now: Capture,
  given: Asked,
  { clean, exportHar, answer }: ReturnType<typeof networkAnswers>,
) {
  await endedInTime(s, now);
  const judge = await judgeAtEnd(s, now);
  const asked = await judged(given, () => judge);
  // written before it ends, as its bodies go with it; one that cannot be read ends all the same, unsaved
  const last = asked.save ? await readToEnd(s, now).catch(unreadLog) : undefined;
  const saved =
    last?.unread === undefined ? await exportHar(s, now, last?.entries ?? [], asked) : undefined;
  const end = (await endCapture(s)) ?? { entries: [] };
  // each request goes with the action it began under: a trace's are known only now
  tieByTime(s.device.serial, now.since, end.entries);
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
  const total = ended.length;
  const wrong = ended.filter(judge).length;
  const lastId = ended.at(-1)?.id;
  const counted = `${total} request${total === 1 ? '' : 's'} from ${now.via} since ${new Date(now.since).toISOString()}${lastId === undefined ? '' : `; last id ${lastId}`}${wrong ? `; ${countOf(wrong)}` : ''}`;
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

export function networkOps(ctx: ServerContext, shown: Answers) {
  const answers = networkAnswers(ctx);
  const { clean, answer } = answers;

  const setting = networkSetting(ctx, answers);

  return [
    defineOp({
      name: 'capture_network',
      title: 'Network traffic',
      description:
        "Capture, mock and throttle an app's network traffic. start, act, read: earlier requests are not there; paths tells what each way sees. stop takes back rules, throttle and proxy, and drops what save did not keep. With no server: mock from a .har. The whole device's network: set_device. Returns requests, bounded.",
      words: NETWORK_WORDS,
      input: NetworkIn,
      output: NetworkOut,
      // it stands between the app and the hosts it talks to
      annotations: beyond(DESTRUCTIVE),
      // a read and a wait for a request change nothing: neither holds the device's turn, so a tap goes on beside a check
      readsOnly: ({ action }) => WAITS.includes(action),
      run: async ({
        action,
        via: way,
        proxy,
        app,
        bodies,
        har,
        id,
        rules,
        add,
        throttle,
        ...given
      }) => {
        const { strict, has, timeoutMs, from, unmatched, path, shape, diff, rule, edit, ...more } =
          given;
        const { absent, count, ...asked } = more;
        if (asked.status && !STATUS.test(asked.status))
          throw new ToolError(
            `status: 404, 4xx, problem or failed, not ${asked.status}`,
            'INVALID_ARGUMENT',
          );
        const cuts = path !== undefined || shape === true || diff !== undefined;
        if (cuts && (action !== 'read' || id === undefined))
          throw new ToolError('path, shape and diff go with read and id', 'INVALID_ARGUMENT');
        if (edit !== undefined && action !== 'release' && action !== 'send')
          throw new ToolError('edit goes with release and send', 'INVALID_ARGUMENT');
        if ((absent ?? count) !== undefined && action !== 'check')
          throw new ToolError('absent and count go with check', 'INVALID_ARGUMENT');
        if (har !== undefined && action !== 'read' && action !== 'check')
          throw new ToolError(
            'har goes with read and check',
            'INVALID_ARGUMENT',
            action === 'mock' ? 'from makes rules of a HAR file' : undefined,
          );
        if (asked.save !== undefined && action !== 'read' && action !== 'stop')
          throw new ToolError('save goes with read and stop', 'INVALID_ARGUMENT');
        if (asked.ids && (action !== 'read' || id !== undefined))
          throw new ToolError('ids goes with read, in place of id', 'INVALID_ARGUMENT');
        if (action === 'check' && id !== undefined)
          throw new ToolError(
            'id goes with read: a check looks for a request by contains, method, status and has',
            'INVALID_ARGUMENT',
          );
        if (action !== 'mock') refuseGiven({ rules, add }, action, 'rules and add go with mock');
        if (action !== 'throttle')
          refuseGiven({ throttle }, action, 'throttle goes with the action throttle');
        const setsOnly = () => {
          if (strict !== undefined && !SETS.includes(action))
            throw new ToolError('strict goes with start, mock or throttle', 'INVALID_ARGUMENT');
          if (action !== 'mock' && (from ?? unmatched ?? rule) !== undefined)
            throw new ToolError('from, unmatched and rule go with mock', 'INVALID_ARGUMENT');
        };
        // a client names the file, and what it holds comes back in the answer: no device has a part in it
        if (har && (action === 'read' || action === 'check')) {
          setsOnly();
          const what = { action, id, has, absent, count, path, shape, diff };
          return readHar(ctx, har, what, asked, answers);
        }
        const s = await ctx.session();
        const serial = s.device.serial;
        const now = captures.read(serial);
        const target = app ?? s.meantApp;
        if (action === 'release') return release(s, ctx.policy, now, id, edit, clean);
        if (action === 'send') return sendAgain(s, ctx.policy, now, { id, edit }, clean);
        if (action === 'paths') {
          const { text, paths } = await waysBest(ctx, s, target);
          return reply(clean(text), { paths });
        }
        setsOnly();
        if (action === 'mock' || action === 'throttle') {
          const left = await apartFromRules(s, now, (c, end) => answer(s, c, end, asked, c.via));
          const set = { action, rules, add, rule, from, unmatched, strict, throttle, bodies };
          return onceItStands(s, shown, () => setting(s, left, target, set, asked));
        }
        if (action === 'start') {
          if (now && asksOnlyBodies(now, { way, proxy, strict, bodies, app })) {
            await probeCapture(s, undefined, 'a start', true);
            const done = keepsFromHere(now.via);
            return reply(done, { done });
          }
          const over = now && (await endOf(s, now));
          const best =
            way === undefined && proxy === undefined ? await bestWay(ctx, s, target) : undefined;
          const via = way ?? best?.via ?? 'proxy';
          const aim = target ?? best?.app;
          if (strict !== undefined && via !== 'probe')
            throw new ToolError(
              via === 'proxy' ? BY_APP : `strict goes by the probe, not by ${via}`,
              'INVALID_ARGUMENT',
            );
          if (target) checkApp(ctx.policy, target);
          const ended =
            now &&
            over !== undefined &&
            (await endedOnItsOwn(s, now, over, (end) => answer(s, now, end, asked, now.via)));
          const told = (t: string) => reply(ended ? `${t}\n${ended}` : t, { done: t });
          if (via === 'proxy') {
            const was = await proxyNow(s);
            if (proxy === undefined && (was === 'none' || was instanceof Error)) {
              const { capture, ...reached } = await startOwnProxyCapture(
                s,
                ctx.policy,
                bodies === true,
                was,
              );
              const running =
                aim && (await s.device.appRunning(aim).catch(() => false)) ? aim : undefined;
              const set = ownProxyStarted(capture, {
                byPerson: was instanceof Error,
                address: ctx.policy.proxyAddress,
                running,
                ...reached,
              });
              return told(best ? `${takenAs(via, best.why)}${set}` : set);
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
          const into = via === 'probe' ? await probeInto(s, ctx.policy, aim) : aim;
          return onceItStands(s, shown, async () => {
            const keeps = keepsBodies(via, bodies);
            await startOwn(s, via, into, keeps);
            if (strict !== undefined) await setKept(s, into, { strict });
            return told(startedBy(via, String(into), { strict, bodies: keeps, why: best?.why }));
          });
        }
        if (action === 'stop') {
          if (!now) throw new ToolError(`no capture runs on ${serial}`, 'NOT_FOUND');
          return stopped(s, now, asked, answers);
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
        // a Flutter app's list keeps its headers, its bodies kept or not
        if (has !== undefined && !now.bodies && !(now.via === 'dart' && has.startsWith('header:')))
          throw new ToolError(
            `has looks in headers and bodies, and this capture keeps none: ${toKeepBodies(now.via)}`,
            'INVALID_ARGUMENT',
          );
        if (action === 'check')
          return checked(s, now, read, { ...asked, has, timeoutMs }, { absent, count }, answers);
        if (id === undefined) {
          mustHave(read.entries, asked.ids, 'this capture');
          const asks = await judged(asked, () => judgeOf(s, now, read.entries, Infinity));
          const found = await narrowed(read, captureDetail(s, now), asks, has, answers);
          const source = now.via === 'proxy' ? 'the proxy' : now.via;
          return answer(s, now, found.read, found.asked, source);
        }
        const cut = { path, shape, diff };
        return readOne(s, now, read, captureDetail(s, now), id, cut, asked, answers);
      },
    }),
  ];
}
