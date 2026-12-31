import type { ViewerControl } from '@appdyno/core';
import { stepLine } from '@appdyno/flows';
import type { NetworkEntry } from '@appdyno/core';
import {
  captures,
  checkRules,
  hiddenRules,
  redact,
  ruleHits,
  ruleId,
  ruleLine,
  ruleStep,
  ruleSwitched,
  unreadRules,
  WINDOW,
  type Policy,
} from '@appdyno/ops';

import { ruleForm, type RuleForm } from './window-network-form.js';
import type { Change, Kept, keptSettings } from './window-network-kept.js';
import { savedLine } from './window-network-mock.js';
import { UNDO_GONE } from './window-undo.js';

/** The parts of a rule an older window has a field for; what has none stays as the words of its line, in `match`. */
const FIELDS = [
  'method',
  'host',
  'path',
  'match',
  'status',
  'body',
  'delayMs',
  'fail',
  'to',
  'hold',
  'holdMs',
] as const;
export type RuleFields = Partial<Record<(typeof FIELDS)[number], string>>;

/** The words of a line that have a field of their own. */
const OWN: readonly string[] = [
  'request',
  'method',
  'status',
  'body',
  'delayMs',
  'fail',
  'to',
  'hold',
  'holdMs',
];

/**
 * A rule's line as the fields of a window: its request as a host and a path, each thing it does in its own field, and
 * the rest of what it must match, with what else it says, as they are written.
 */
export function ruleFields(line: string): RuleFields {
  const st = ruleStep(line);
  const a = st.args;
  const request = String(a.request);
  const slash = request.indexOf('/');
  const rest = Object.fromEntries(Object.entries(a).filter(([k]) => !OWN.includes(k)));
  const parts: Record<string, string | number | boolean | string[] | undefined> = {
    method: a.method,
    host: slash < 0 ? request : request.slice(0, slash),
    path: slash < 0 ? undefined : request.slice(slash),
    match: stepLine({ ...st, args: rest }).replace(/^mock ?/, '') || undefined,
    status: a.status,
    body: a.body,
    delayMs: a.delayMs,
    fail: a.fail,
    to: a.to,
    // a pause of the request is `hold` alone, of its answer `hold=answer`
    hold: a.hold === true ? 'request' : a.hold,
    holdMs: a.holdMs,
  };
  return Object.fromEntries(
    FIELDS.flatMap((k) => {
      const v = parts[k];
      return typeof v === 'string' || typeof v === 'number' ? [[k, String(v)]] : [];
    }),
  );
}

/**
 * The line of the rule a window's fields make, as the op writes it: refused in the op's words where they make none. A
 * body and a host to send to are quoted as they were typed; the words of `match` are a line's own, and go in as they
 * are.
 */
export function fieldsLine(f: RuleFields): string {
  const word = (key: 'method' | 'status' | 'delayMs' | 'fail' | 'holdMs', quoted = false) => {
    const v = f[key]?.trim();
    return v ? [`${key}=${quoted ? JSON.stringify(v) : v}`] : [];
  };
  const text = (key: 'body' | 'to') => (f[key] ? [`${key}=${JSON.stringify(f[key])}`] : []);
  return ruleLine(
    [
      JSON.stringify(`${f.host?.trim() ?? ''}${f.path?.trim() ?? ''}`),
      ...word('method'),
      ...(f.match?.trim() ? [f.match.trim()] : []),
      ...word('status'),
      ...text('body'),
      ...word('delayMs'),
      ...word('fail'),
      ...text('to'),
      ...(f.hold === 'answer' ? ['hold=answer'] : f.hold ? ['hold'] : []),
      ...word('holdMs'),
    ].join(' '),
  );
}

export const RULE_MOVED = 'That rule was changed elsewhere';

/** What a client calls itself, as a person knows it. */
export type Named = (said: string) => string;

/**
 * Who made something of a capture, as a window says it: nothing for a window's own, a flow by its file, a command line
 * as `cli`, and a client by the name a person knows it by.
 */
export const madeBy = (by: string | undefined, named?: Named) =>
  !by || by === WINDOW
    ? undefined
    : by === 'cli' || by.startsWith('flow ')
      ? by
      : (named?.(by) ?? by);

/** A rule with its id, as the op lists it, and its parts, for a window's form: no parts where its line reads as no rule. */
export const withFields = (rule: { rule: string }) => {
  try {
    return { ...rule, fields: ruleFields(rule.rule), form: ruleForm(rule.rule) };
  } catch {
    return rule;
  }
};

type RuleSaid = { rule: string; id: string };

/**
 * Rules as a window lists them: each with its parts, whether no request of `entries` can reach it, as its host's
 * connections pass unread, and which rule above it hides it; and who made it, by `maker`, where a window did not.
 */
function rowsOf(
  rules: RuleSaid[],
  entries: NetworkEntry[],
  maker: (id: string) => string | undefined = () => undefined,
) {
  const lines = rules.map((r) => r.rule);
  const unread = unreadRules(lines, entries);
  const hidden = hiddenRules(lines);
  return rules.map((r) => {
    const by = maker(r.id);
    const hiddenBy = hidden.get(r.id);
    return {
      ...withFields(r),
      ...(by && { by }),
      ...(unread.has(r.id) && { unread: true }),
      ...(hiddenBy && { hiddenBy }),
    };
  });
}

/**
 * What a window keeps for the next capture, as it is told of what one that runs holds: the rules as clean as the op
 * lists them, each with what it took of the requests that stand in the list; nothing where nothing is kept.
 */
export const keptTold = ({ rules, ...rest }: Kept, policy: Policy, entries: NetworkEntry[]) =>
  rules.length > 0 || Object.keys(rest).length > 0
    ? {
        rules: rowsOf(
          ruleHits(rules, entries).map((r) => ({ ...r, rule: redact(policy, r.rule) })),
          entries,
        ),
        throttle: rest.throttle ?? 'full',
        strict: rest.strict === true,
        unmatched: rest.unmatched ?? ('pass' as const),
      }
    : {};

/**
 * What a probe's capture holds beside its requests, as a window is told it: its rules with what each took, its throttle,
 * and whether a failed request fails an action and one no rule takes fails, as the op an agent sets them by lists
 * them. `elsewhere` says that they are not what this window was last told, and that it did not change them: an agent
 * did, or another window.
 */
export function heldBy(
  serial: string,
  op: (args: Record<string, unknown>) => Promise<{ data: Record<string, unknown> | undefined }>,
  named?: Named,
) {
  let known: string | undefined;
  /** What held after this window's own last change: a read that was under way then may tell it late. */
  let own: string | undefined;
  let mine = false;
  /** Another's change, found as this window began one of its own: said with what holds after both. */
  let missed = false;
  /**
   * What holds as the op lists it, and the same as one string, which tells two apart.
   */
  const listed = async (entries: NetworkEntry[] = []) => {
    const { data } = await op({ action: 'mock' });
    const c = captures.read(serial);
    if (!data) return undefined;
    const by = (made: string | undefined) => madeBy(made, named);
    const throttleBy = by(c?.throttleBy);
    const holds = {
      // each with who made it, where that was not a window
      rules: rowsOf((data.rules as RuleSaid[] | undefined) ?? [], entries, (id) =>
        by(c?.rulesBy?.[id]),
      ),
      throttle: typeof data.throttle === 'string' ? data.throttle : 'full',
      ...(throttleBy && { throttleBy }),
      strict: c?.strict === true,
      unmatched: c?.unmatched ?? ('pass' as const),
    };
    const rules = holds.rules.map((r) => r.rule);
    return { holds, key: JSON.stringify([rules, holds.throttle, holds.strict, holds.unmatched]) };
  };
  const held = {
    /** A new capture holds nothing yet for anyone to have changed. */
    forget: () => {
      known = undefined;
      own = undefined;
      missed = false;
    },
    /** What holds once `change` has set something is this window's own doing; what changed before it is not. */
    async changing(change: () => Promise<boolean>) {
      const before = (await listed())?.key;
      // a change of this window's own still under way is not another's
      missed ||=
        !mine && known !== undefined && before !== undefined && before !== known && before !== own;
      mine = true;
      try {
        const set = await change();
        // here too: the window's own read may have been skipped for one already under way
        if (set) own = (await listed())?.key;
        return set;
      } finally {
        mine = false;
      }
    },
    async now(entries?: NetworkEntry[]) {
      const now = await listed(entries);
      if (!now) return {};
      if (mine) own = now.key;
      const elsewhere =
        missed || (known !== undefined && now.key !== known && !mine && now.key !== own);
      missed = false;
      known = now.key;
      return { ...now.holds, ...(elsewhere && { elsewhere }) };
    },
  };
  return held;
}

/** The turn a rule's Save came with, which its answer carries, whatever comes of it; none of another control. */
export const turnOf = (m: { name?: string; turn?: unknown }) =>
  m.name === 'networkRuleSave' && typeof m.turn === 'number' ? { turn: m.turn } : {};

/**
 * What an answer to a change carries: the turn of the Save it is for, and what puts it back once it is made. `apart`:
 * it puts back what an agent had set, which the person's own settings have no part in.
 */
export type ChangeOf = { turn?: number; back?: () => unknown; apart?: boolean };

/**
 * What a person changes of the probe's rules, its speed and what it holds beside them, each by the op an agent makes
 * the change with, through `change`. One rule at a time, by its id, which the op changes alone in the list as it stands
 * then, under the lock every change takes: a rule an agent added a moment before is kept, and a rule that is no longer
 * there is said to have been changed elsewhere, through `moved`, with nothing set. While no capture runs, the same of
 * what the window keeps for the next.
 */
export function ruleControls(
  serial: string,
  policy: Policy,
  kept: ReturnType<typeof keptSettings>,
  /** `saved`: a rule the person saved, whose file is one they picked, read where it is, and which sends to any host. */
  change: (
    args: Change & { action: 'mock' | 'throttle' },
    done: string,
    saved?: boolean,
    of?: ChangeOf,
  ) => Promise<void>,
  moved: (of?: { turn?: number }) => Promise<void>,
) {
  /** The rule of that id changed by `to`, from its line as it stands. */
  const one = async (
    id: string,
    done: string,
    to: (line: string) => string,
    of: { turn?: number } = {},
  ) => {
    const was = kept.lines().find((line) => ruleId(line) === id);
    if (was === undefined) return moved(of);
    await change({ action: 'mock', rule: id, rules: [to(was)] }, done, true, of);
  };
  /**
   * A rule taken out put back where it stood, before the one that came after it, as that stands now, else after the
   * rest. The person's `own` goes back whatever capture runs now, or none; an agent's into the one it was of, `since`,
   * and no other.
   */
  const putBack = async (
    line: string,
    after: string | undefined,
    since: number | undefined,
    own: boolean,
  ) => {
    if (!own && captures.read(serial)?.since !== since) throw new Error(UNDO_GONE);
    const next = after && kept.lines().find((l) => ruleId(l) === ruleId(after));
    const args = next ? { rule: ruleId(next), rules: [line, next] } : { rules: [line], add: true };
    await change({ action: 'mock', ...args }, 'Rule restored', true, { apart: !own });
  };
  /** A line a person typed: a file it answers with is one a tool may read, as no panel gave it. */
  const typed = (line: string) => {
    checkRules(policy, [line]);
    return line;
  };
  return {
    /** A new rule after the rest, as the op adds one; with `id`, in place of the rule of that name, on or off as it was. */
    networkRuleSave: async (m: ViewerControl<'networkRuleSave'>) => {
      const { id, form, rule, fields } = m;
      const of = turnOf(m);
      if (form) {
        const rows = form as RuleForm;
        if (id !== undefined) return one(id, 'Rule saved', (was) => savedLine(rows, was), of);
        const rules = [savedLine(rows)];
        return change({ action: 'mock', rules, add: true }, 'Rule added', true, of);
      }
      const line = typed(rule === undefined ? fieldsLine(fields ?? {}) : ruleLine(rule));
      if (id === undefined)
        return change({ action: 'mock', rules: [line], add: true }, 'Rule added', true, of);
      const asItWas = (was: string) =>
        'off' in ruleStep(was).args && !('off' in ruleStep(line).args)
          ? ruleSwitched(line, false)
          : line;
      await one(id, 'Rule saved', asItWas, of);
    },
    // what is taken out needs nothing of its line: the op says where it is gone already
    networkRuleRemove: ({ id }: ViewerControl<'networkRuleRemove'>) => {
      const rules = kept.lines();
      const since = captures.read(serial)?.since;
      const own = kept.now().rules.some((line) => ruleId(line) === id);
      const at = rules.findIndex((line) => ruleId(line) === id);
      const [line, after] = at < 0 ? [] : rules.slice(at);
      const back = line && (() => putBack(line, after, since, own));
      return change({ action: 'mock', rule: id, rules: [] }, 'Rule deleted', false, {
        ...(back && { back }),
      });
    },
    networkRuleSwitch: ({ id, on }: ViewerControl<'networkRuleSwitch'>) =>
      // the file it answers with, where it has one, is the one it had
      one(id, on ? 'Rule turned on' : 'Rule turned off', (was) => ruleSwitched(was, on)),
    networkKeep: ({ strict, unmatched }: ViewerControl<'networkKeep'>) =>
      change(
        {
          action: 'mock',
          ...(strict !== undefined && { strict }),
          ...(unmatched !== undefined && { unmatched }),
        },
        'Rules set',
      ),
    networkThrottle: (m: ViewerControl<'networkThrottle'>) =>
      change({ action: 'throttle', throttle: m.value }, 'Speed set'),
  };
}
