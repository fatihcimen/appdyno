import { must, nextStep } from '@appdyno/core';
import type { Platform } from '@appdyno/protocol';
import type { ServerContext } from './context.js';
import type { Asked, networkAnswers } from './network-answer.js';
import {
  byOwnProxy,
  readCapture,
  setKept,
  setRules,
  setThrottle,
  type Capture,
} from './network-capture.js';
import { captureDetail } from './network-detail.js';
import { ruleFromRequest, rulesFromFile, rulesFromHar } from './network-from.js';
import { checkApp } from './policy.js';
import type { Session } from './session.js';
import { ToolError } from './tool.js';

/** What a rule or a throttle of the probe's reaches, and what it leaves, on the device it is on: said with each. */
const PROBED: Record<Platform, string> = {
  android:
    "only this app's requests by HttpURLConnection and OkHttp, which ask the system for a proxy: other apps are not touched",
  ios: "only the app's URLSession requests: the system still reads the Mac's network as it is",
};
/** What appdyno's proxy reaches of a device. */
const PROXIED =
  "every app's requests through appdyno's proxy, which an app that names its own proxy or none skips";
export const STRICT_ON =
  'strict on: an action fails when a request of the app got a 5xx or failed on its way, unless a rule made it';
const UNMATCHED_FAIL =
  'unmatched fail: a request of the app that no rule takes fails, as with no network';

/** What `mock` and `throttle` are asked to set: with none of it they list what holds. */
export type Setting = {
  action: 'mock' | 'throttle';
  rules?: string[] | undefined;
  add?: boolean | undefined;
  /** The id of the one rule `rules` replaces, or with none removes. */
  rule?: string | undefined;
  from?: string | undefined;
  unmatched?: 'pass' | 'fail' | undefined;
  strict?: boolean | undefined;
  throttle?: string | undefined;
  /** The capture this starts, or the one that runs, keeps bodies from here on. */
  bodies?: boolean | undefined;
};

/**
 * What the probe does to the app's requests, set by `mock` and `throttle`: its rules, given or made of answers, what
 * becomes of a request no rule takes, whether a failed request fails an action, and how slow the network is.
 */
export function networkSetting(
  ctx: ServerContext,
  { clean, controlAnswer }: ReturnType<typeof networkAnswers>,
) {
  /**
   * Rules of what was answered, a request of the capture that runs by its id or each answer of a HAR file, or the rules
   * of a scenario's file.
   */
  const rulesFrom = async (
    s: Session,
    now: Capture | undefined,
    from: string,
    asked: Asked,
    unmatched: 'pass' | 'fail' | undefined,
  ) => {
    if (/\.rules$/i.test(from)) return rulesFromFile(ctx.policy, from);
    if (!/^\d+$/.test(from))
      return rulesFromHar(ctx.policy, from, asked, clean, unmatched ?? now?.unmatched);
    if (!now)
      throw new ToolError(
        `from ${from} is a request of a capture, and none runs: start one, or give a .har file`,
        'NOT_FOUND',
      );
    const one = (await readCapture(s, now, true))?.entries.find((e) => e.id === Number(from));
    if (!one) throw new ToolError(`no request ${from} in this capture`, 'NOT_FOUND');
    const detail = await captureDetail(s, now)(Number(from));
    return ruleFromRequest(ctx.policy, one, detail, clean, asked.overwrite);
  };

  return async (
    s: Session,
    now: Capture | undefined,
    target: string | undefined,
    { action, rules, add, rule, from, unmatched, strict, throttle, bodies }: Setting,
    asked: Asked,
  ) => {
    if (rule !== undefined && (!rules || (add ?? from) !== undefined))
      throw new ToolError(
        'rule is the id of one rule and goes with rules: what they are takes its place, [] takes it out',
        'INVALID_ARGUMENT',
        'capture_network mock with no rules lists them, each with its id',
      );
    const made = from === undefined ? undefined : await rulesFrom(s, now, from, asked, unmatched);
    const sets = action === 'mock' ? (rules ?? made?.lines) : throttle;
    const keeps = (strict ?? unmatched) !== undefined;
    if (sets === undefined && !keeps) return controlAnswer(s, now, []);
    if (target) checkApp(ctx.policy, target);
    const lines = [...(rules ?? []), ...(made?.lines ?? [])];
    const set =
      sets === undefined
        ? undefined
        : action === 'mock'
          ? // what was made of answers joins the rules that are there, unless rules came with it to replace them
            await setRules(s, ctx.policy, target, lines, {
              add: add ?? rules === undefined,
              rule,
              bodies,
              // set again, a recording is played from its first answer, as the notes say
              anew: made?.lines,
            })
          : await setThrottle(s, target, throttle ?? 'full', bodies);
    const kept = keeps ? await setKept(s, target, { strict, unmatched }, bodies) : undefined;
    const capture = must(kept?.capture ?? set?.capture, 'the capture');
    const did = [
      ...((set ?? kept)?.started
        ? [`started a capture by the probe: ${String(target)} was restarted with it`]
        : []),
      ...(set
        ? [
            `${action === 'mock' ? 'rules set' : `throttle ${capture.throttle ?? 'full'}`}: for ${byOwnProxy(capture) ? PROXIED : PROBED[s.device.platform]}; ended by ${nextStep('capture_network', { action: 'stop' })}`,
          ]
        : []),
      ...(made?.notes ?? []),
      ...(strict === undefined ? [] : [strict ? STRICT_ON : 'strict off']),
      ...(unmatched === undefined
        ? []
        : [unmatched === 'fail' ? UNMATCHED_FAIL : 'unmatched pass']),
    ];
    return controlAnswer(s, capture, did, made?.lines);
  };
}
