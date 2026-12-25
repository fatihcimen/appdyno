import { pause, type NetworkEntry, type NetworkRule } from '@appdyno/core';
import { bodyHas, mockRule, type RunResult } from '@appdyno/flows';
import { captures, readCapture } from '../network-capture.js';
import { requestsFrom } from '../network-check.js';
import { captureDetail } from '../network-detail.js';
import { firstOf, type Answered } from '../network-har-keys.js';
import { ruleStep } from '../network-rules.js';
import { RuleBook } from '../proxy/rules.js';
import type { Session } from '../session.js';

/** How long a go that passed waits for an answer the app has not asked for yet: its last step may have sent it. */
const LAST_MS = 2_000;
const POLL_MS = 100;

/** A rule of an answer given in turn: what it gives, by its id, and what takes any request to its address. */
type Due = Answered & { id: string; tried: NonNullable<Answered['tried']>; any: NetworkRule };

/** What a rule asks of a request but for its body's own values: its address, its query and the operation it names. */
const anyOf = (line: string): NetworkRule => {
  const step = ruleStep(line);
  const { has: _, times: __, turn: ___, ...args } = step.args;
  return mockRule({ ...step, args });
};

/** The rules of `lines` that give an answer in turn: `answers` as the lines were made of them, one each. */
const dueOf = (lines: string[], answers: Answered[]): Due[] =>
  lines.length !== answers.length
    ? []
    : answers.flatMap((a, i) => {
        const line = lines[i];
        if (!a.tried || line === undefined) return [];
        return [{ ...a, tried: a.tried, id: mockRule(ruleStep(line)).id, any: anyOf(line) }];
      });

const byAddress = <T>(of: T[], address: (one: T) => number) => {
  const by = new Map<number, T[]>();
  for (const one of of) by.set(address(one), [...(by.get(address(one)) ?? []), one]);
  return [...by.values()];
};

/** What a go asked for apart from what its recording holds, a line each: nothing where it kept to it. */
async function apart(
  s: Session,
  due: Due[],
  after: number,
  passed: boolean,
  shown: (a: Due) => string,
) {
  const look = async () => {
    const c = captures.read(s.device.serial);
    const read = c?.handle ? await readCapture(s, c, true) : undefined;
    const made = (read?.entries ?? []).filter((e) => (e.id ?? -1) > after);
    const hits = (d: Due) => made.filter((e) => e.rule === d.id).length;
    return { c, made, hits, missing: due.filter((d) => hits(d) < (d.times ?? 1)) };
  };
  let seen = await look();
  for (const end = Date.now() + LAST_MS; passed && seen.missing.length > 0 && Date.now() < end;) {
    await pause(POLL_MS);
    seen = await look();
  }
  const { c, made, hits, missing } = seen;
  const detail = captureDetail(s, c);
  /** The address of a request in turn that this one was sent to, whatever else its body held. */
  const addressOf = async (e: NetworkEntry) => {
    if (!e.url || !URL.canParse(e.url)) return undefined;
    const asked = { method: e.method ?? 'GET', url: new URL(e.url), header: () => undefined };
    for (const d of due) {
      const { has, ...place } = d.any;
      if (!new RuleBook([place], new Map()).take(asked)) continue;
      const body = has && e.id !== undefined ? (await detail(e.id))?.requestBody : undefined;
      if ((has ?? []).every((m) => bodyHas(body, m))) return d.tried.address;
    }
    return undefined;
  };
  const ids = new Set(due.map((d) => d.id));
  const over = new Map<number, number>();
  const own = new Set<number>();
  for (const e of made) {
    const refused = e.how === 'unmatched';
    if (!refused && (e.rule === undefined || ids.has(e.rule))) continue;
    const address = await addressOf(e);
    if (address === undefined) continue;
    if (refused) over.set(address, (over.get(address) ?? 0) + 1);
    // the file's own rule answered it: which of the recorded ones it stands for is not known
    else own.add(address);
  }
  const answer = (d: Due) => `request ${d.tried.at}: ${d.status}`;
  const lines: string[] = [];
  const say = (what: string, of: string[]) => {
    if (of.length > 0) lines.push(`${what}: ${firstOf(of)}`);
  };
  const lacking = missing.filter((d) => !own.has(d.tried.address));
  if (passed)
    say(
      'not asked for, as the recording has it',
      byAddress(lacking, (d) => d.tried.address).flatMap(([first, ...rest]) =>
        first
          ? `${shown(first)} (${[first, ...rest]
              .sort((a, b) => a.tried.at - b.tried.at)
              .map((d) =>
                (d.times ?? 1) > 1
                  ? `${answer(d)}, ${hits(d)} of ${d.times ?? 1} times`
                  : answer(d),
              )
              .join('; ')})`
          : [],
      ),
    );
  say(
    'asked for after its last recorded answer',
    [...over].flatMap(([address, n]) => {
      const one = due.find((d) => d.tried.address === address);
      return one ? `${shown(one)} (${n} more)` : [];
    }),
  );
  const order = byAddress(due, (d) => d.tried.order + d.tried.address * due.length);
  say(
    'asked for out of the recorded order',
    order.flatMap((held) => {
      let last: Due | undefined;
      for (const e of made) {
        const d = held.find((h) => h.id === e.rule);
        if (d && last && d.tried.place < last.tried.place)
          return `${shown(d)} (${answer(last)}, before ${answer(d)})`;
        last = d ?? last;
      }
      return [];
    }),
  );
  return lines;
}

/** What to do where the app no longer asks as it did when it was recorded. */
const HINT =
  'appdyno test --record-network records it again; a mock line first in the flow answers such a request as often as it is asked';

/**
 * Holds a go on a recording to the order it was answered in: begun before its rules are set, and asked once its steps
 * have run and before they are taken out. A go that passed though the app left out an answer the recording gives in turn,
 * asked once more than it has, or tried again out of its order, fails at its last step, each said apart; one that failed
 * says beside why what was asked too often or out of order.
 */
export async function heldToTurns(
  s: Session,
  answers: Answered[],
  shown: (a: Answered) => string,
): Promise<(result: RunResult, lines: string[]) => Promise<RunResult>> {
  const from = await requestsFrom(s);
  return async (result, lines) => {
    const due = dueOf(lines, answers);
    if (due.length === 0) return result;
    const said = await apart(s, due, from() ?? -1, result.passed, shown);
    if (said.length === 0) return result;
    const f = result.failure;
    if (f) return { ...result, failure: { ...f, message: [f.message, ...said].join('\n') } };
    const last = result.steps.at(-1);
    const { n = 0, line = 0, step = '', file } = last ?? {};
    const at = { n, line, step, ...(file && { file }) };
    const failure = { ...at, message: said.join('; '), code: 'CHECK_FAILED', hint: HINT };
    return { ...result, passed: false, failure };
  };
}
