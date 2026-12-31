import { deviceState, throttleOf } from '@appdyno/core';
import {
  byOwnProxy,
  captures,
  checkRules,
  checkSentTo,
  ruleId,
  ruleLine,
  takesRules,
  withRule,
  type Capture,
  type Policy,
} from '@appdyno/ops';
import { z } from 'zod';

/**
 * What a person set in a device's Network window: its rules, the speed and what becomes of the rest. It belongs to the
 * window and to no capture: each capture the person starts there begins with it, and it stands until they take it off.
 */
const Kept = z.object({
  /** Each as its line. */
  rules: z.array(z.string()),
  throttle: z.string().optional(),
  strict: z.literal(true).optional(),
  unmatched: z.literal('fail').optional(),
  /** The scenario chosen, and which of the rules are of it. */
  scenario: z.object({ name: z.string(), ids: z.array(z.string()) }).optional(),
});
export type Kept = z.infer<typeof Kept>;

/** A change of a person's, in the words of the op that makes it in a capture. */
export type Change = {
  rules?: string[];
  add?: boolean;
  rule?: string;
  strict?: boolean;
  unmatched?: 'pass' | 'fail';
  throttle?: string;
};

const store = deviceState('network-person', Kept);
const NONE: Kept = { rules: [] };

/** The rules after a change; one of an agent's that a person changed into another is the person's from then on. */
function rulesAfter(now: string[], { rules, add, rule }: Change) {
  if (!rules) return now;
  const given = rules.map(ruleLine);
  if (rule === undefined) return [...(add ? now.filter((l) => !given.includes(l)) : []), ...given];
  const ids = now.map(ruleId);
  if (ids.includes(rule)) return withRule(now, rule, given);
  return [...now, ...given.filter((l) => ruleId(l) !== rule && !ids.includes(ruleId(l)))];
}

/** What is kept after a change of the person's. */
function after(now: Kept, change: Change): Kept {
  const strict = change.strict ?? now.strict;
  const unmatched = change.unmatched ?? now.unmatched;
  const throttle = change.throttle ?? now.throttle;
  const slows = throttle !== undefined && throttleOf(throttle) !== undefined;
  return {
    rules: rulesAfter(now.rules, change),
    ...(strict && { strict }),
    ...(unmatched === 'fail' && { unmatched }),
    ...(slows && { throttle }),
    ...(now.scenario && { scenario: now.scenario }),
  };
}

/**
 * What a device's window keeps of what its person set. Only the person's own controls change it, each once what it asked
 * is so: never what an agent set, which goes with the capture it was set in, and is in none that another starts.
 */
export function keptSettings(serial: string) {
  const now = () => store.read(serial) ?? NONE;
  const write = (next: Kept) => {
    const holds = next.rules.length > 0 || next.throttle || next.strict || next.unmatched;
    if (holds) store.write(serial, next);
    else store.remove(serial);
  };
  return {
    now,
    write,
    /** A change made in the capture that runs is what the person now has set. */
    made: (change: Change) => {
      write(after(now(), change));
    },
    /**
     * A change made while no capture runs, held to what the op asks of the same in one: refused where it is no rule, or
     * its file or its host is one `policy` does not let it have.
     */
    set: (policy: Policy, change: Change) => {
      const lines = change.rules ?? [];
      checkRules(policy, lines);
      checkSentTo(policy, lines);
      // a rule named is one of those kept, or the op's own words say that it is not
      if (change.rule !== undefined) withRule(now().rules, change.rule, []);
      const next = after(now(), change);
      // as many as a capture holds, and each file still there
      if (lines.length > 0) checkRules(policy, next.rules);
      write(next);
    },
    /** The rules a window shows and changes: the running capture's, else those kept for the next. */
    lines: () => {
      const c = captures.read(serial);
      return c ? (c.rules ?? []) : now().rules;
    },
  };
}

/** Which of what is kept a person takes off: with the rules goes what becomes of a request that none of them takes. */
type Parts = { rules?: boolean | undefined; throttle?: boolean | undefined };

export function without(kept: Kept, { rules, throttle }: Parts): Kept {
  const { throttle: slow, ...others } = kept;
  return { ...(rules ? NONE : others), ...(!throttle && slow !== undefined && { throttle: slow }) };
}

/** What is kept with those parts of what `was` put back, each where nothing took its place since. */
export function joinedWith(kept: Kept, was: Kept, { rules, throttle }: Parts): Kept {
  const { throttle: slow = throttle ? was.throttle : undefined, ...others } = kept;
  const ids = kept.rules.map(ruleId);
  const before = was.rules.filter((l) => !ids.includes(ruleId(l)));
  return {
    ...(rules ? { ...was, ...others, rules: [...before, ...kept.rules] } : others),
    ...(slow !== undefined && { throttle: slow }),
  };
}

type Op = (
  args: Record<string, unknown>,
  picked: boolean,
) => Promise<{ answer: { ok: boolean; text: string } }>;

/**
 * What is kept, set in the capture a person just started, by the op an agent sets the same with. A rule that cannot be,
 * as its file has gone, keeps none of the others out: why the first of those was not set, for the window to say.
 */
export async function setAgain(kept: Kept, c: Capture | undefined, op: Op) {
  if (!takesRules(c)) return undefined;
  const { rules, throttle } = kept;
  const rest = {
    // a proxy's requests are every app's, and none of them fails an action of this one's
    ...(kept.strict && !byOwnProxy(c) && { strict: true }),
    ...(kept.unmatched && { unmatched: kept.unmatched }),
  };
  const mock = async (args: Record<string, unknown>) =>
    (await op({ action: 'mock', ...args }, true)).answer;
  const refused: string[] = [];
  const others = Object.keys(rest).length > 0;
  if (rules.length > 0 || others) {
    const all = await mock({ ...(rules.length > 0 && { rules, add: true }), ...rest });
    if (!all.ok) {
      if (others) await mock(rest);
      for (const rule of rules) {
        const one = await mock({ rules: [rule], add: true });
        if (!one.ok) refused.push(one.text);
      }
    }
  }
  if (throttle) {
    const { answer } = await op({ action: 'throttle', throttle }, true);
    if (!answer.ok) refused.push(answer.text);
  }
  return refused[0];
}
