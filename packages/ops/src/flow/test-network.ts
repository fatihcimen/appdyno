import { existsSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import type { NetworkEntry } from '@appdyno/core';
import { mockRule, parseFlow, stepsInOrder, type RunResult } from '@appdyno/flows';
import type { ServerContext } from '../context.js';
import { networkAnswers } from '../network-answer.js';
import { captures, readCapture } from '../network-capture.js';
import { requestsFrom } from '../network-check.js';
import { captureDetail } from '../network-detail.js';
import { harText } from '../network-from.js';
import { harOf } from '../network-har.js';
import { isCut } from '../network-kept.js';
import {
  answersOf,
  inTurnSaid,
  requestOf,
  type Answered,
  type HarEntry,
} from '../network-har-keys.js';
import { MAX_RULES } from '../network-rules.js';
import { RuleBook } from '../proxy/rules.js';
import type { Session } from '../session.js';
import { ToolError } from '../tool.js';
import { inside, writeInside } from '../writes.js';
import type { ReplayOptions } from './runner.js';
import { readsOf } from './shared.js';
import { heldToTurns } from './test-turns.js';

/** What `appdyno test` does with each file's network: records it beside the file, or replays what was recorded. */
export type NetworkMode = 'record' | 'replay';

/** The HAR a file's answers are recorded in, beside it: `login.flow`'s is `login.har`. */
export const recordingOf = (file: string) => `${resolve(file).replace(/\.flow$/i, '')}.har`;

/**
 * An answer of the server's own, which a replay gives again: ended, its status come, by HTTP, and none a rule made,
 * changed, held or sent elsewhere. A stream or a socket is none, as a rule answers once.
 */
export const served = (e: NetworkEntry) =>
  /^https?:\/\//i.test(e.url ?? '') &&
  !e.inFlight &&
  !e.kind &&
  !e.error &&
  (e.status ?? 0) >= 100 &&
  (e.how === undefined || e.how === 'delayed');

/** The requests of a HAR file; none of one that is no HAR, as the step that makes rules of it says so. */
function entriesIn(text: string): HarEntry[] {
  try {
    return (JSON.parse(text) as { log?: { entries?: HarEntry[] } }).log?.entries ?? [];
  } catch {
    return [];
  }
}

/**
 * The rules of the `mock` lines a file begins with: each holds from the first request on, and wins over what was
 * recorded. One that runs out or is off leaves requests to the recording.
 */
function firstRules(file: string) {
  const steps = stepsInOrder(parseFlow(readFileSync(file, 'utf8')));
  const acts = steps.findIndex((st) => st.action !== 'mock' && st.action !== 'network');
  const rules = steps
    .slice(0, acts < 0 ? undefined : acts)
    .filter((st) => st.args.request !== undefined)
    .map(mockRule);
  return new RuleBook(
    rules.filter((r) => r.times === undefined && !r.off),
    new Map(),
  );
}

/** Whether a file's own first rules answer a recorded request. */
function ownTakes(own: RuleBook, entry: HarEntry | undefined) {
  const { method = 'GET', url = '', postData } = entry?.request ?? {};
  const asked = { method, header: () => undefined, body: postData?.text };
  return URL.canParse(url) && own.take({ ...asked, url: new URL(url) }) !== undefined;
}

/**
 * Why a replay of a file's recording would give a wrong answer: requests answered apart whose bodies differ and yet are
 * told apart by nothing a rule may ask, so that whose turn it is cannot be known. None where the file's own first rules
 * answer those requests.
 */
function undue(file: string, entries: HarEntry[], clean: (text: string) => string) {
  if (answersOf(entries, clean, () => true).inTurn.length === 0) return undefined;
  const own = firstRules(file);
  const left = entries.filter((e) => !ownTakes(own, e));
  const { inTurn } = answersOf(left, clean, () => true);
  return inTurn.length > 0
    ? `a replay cannot tell which answer is due: ${inTurnSaid(inTurn)}`
    : undefined;
}

/**
 * A go at a file as `mode` has it. `replay`: the go starts with the rules of the file's recording, `login.har` beside
 * `login.flow`, and what no rule takes fails, as `mock from=login.har unmatched=fail` first in the file would do. A
 * file with no recording fails before its first step, as does one whose recording is past what `mock from=` reads or
 * gives answers no rule can tell apart (`undue`); one whose recording holds no request fails each it makes. A request
 * the recording answered in turn is answered so, each answer once, and a go that did not ask for them so fails
 * (`heldToTurns`). `record`: the go starts a capture by the probe that keeps bodies where none runs, and a go that
 * passed writes the server's own answers to it as that HAR, cleaned as an export is, in place of the one there. A go
 * that failed writes nothing, nor does one a replay would refuse, or whose requests it could not hold beside the file's
 * own `mock` lines (a flow it runs has its own, not counted).
 */
export async function withNetwork(
  ctx: ServerContext,
  s: Session,
  file: string,
  o: ReplayOptions,
  mode: NetworkMode | undefined,
  log: (line: string) => void,
  run: (o: ReplayOptions) => Promise<RunResult>,
): Promise<RunResult> {
  if (!mode) return run(o);
  const har = recordingOf(file);
  const shown = relative(process.cwd(), har);
  const { clean } = networkAnswers(ctx);
  if (mode === 'replay') {
    if (!existsSync(har))
      throw new ToolError(
        `no recording of ${file}: ${shown}`,
        'NOT_FOUND',
        'appdyno test --record-network runs it against its server and writes it',
      );
    // read as `mock from=` reads it, so that one past what that reads is refused here, before the first step, unread
    const text = await harText(har);
    const entries = entriesIn(text);
    const why = undue(file, entries, clean);
    if (why)
      throw new ToolError(
        `${shown}: ${why}`,
        'UNSUPPORTED',
        'a mock line first in the flow gives such a request the answer it is to get',
      );
    // a file that made no request has a recording of none: each request it makes now fails
    const none = /"entries"\s*:\s*\[\s*\]/.test(text);
    const { answers } = answersOf(entries, clean, () => true, true);
    // those the file answers by a rule of its own from the first request on are held to nothing
    const own = firstRules(file);
    const left = answers.map((a) =>
      a.tried && ownTakes(own, entries[a.tried.at]) ? { ...a, tried: undefined } : a,
    );
    const inTurn = left.some((a) => a.tried);
    const nameOf = (a: Answered) =>
      clean(`${a.method} ${requestOf(new URL(a.url))}${a.op ? ` ${a.op}` : ''}`);
    return run({
      ...o,
      // what a request sent tells whose turn it was
      ...(inTurn && { bodies: true }),
      network: {
        ...(!none && { from: har }),
        unmatched: 'fail',
        ...(inTurn && { held: (on: Session) => heldToTurns(on, left, nameOf) }),
      },
    });
  }
  const policy = readsOf(ctx, o);
  // refused before the first step, where the run may not write it
  inside(policy, har);
  // what the capture held before the go is not the go's; one the go itself starts is, whole
  const from = await requestsFrom(s).catch(() => undefined);
  const result = await run({ ...o, bodies: true, network: {} });
  if (!result.passed) {
    log(`  ${shown}: not written, as the go failed`);
    return result;
  }
  const c = captures.read(s.device.serial);
  const read = c?.handle ? await readCapture(s, c, true) : undefined;
  const after = from?.() ?? -1;
  const ours = (read?.entries ?? []).filter((e) => (e.id ?? -1) > after && served(e));
  const detail = captureDetail(s, c);
  const many = await detail.many(ours.flatMap((e) => (e.id === undefined ? [] : [e.id])));
  // an answer the capture kept only in part, past its cap, or none of, as a picture past it, is written so
  let [cut, bare] = [0, 0];
  const recorded = await harOf(
    ours,
    async (id) => {
      const d = many ? many.get(id) : await detail(id);
      if (d?.responseBody !== undefined && isCut(d.responseBody, d.responseBodySize)) cut++;
      else if (
        d &&
        d.responseBody === undefined &&
        (d.responseBodySize || d.unsaid?.includes('response'))
      )
        bare++;
      return d;
    },
    clean,
  );
  const why = undue(file, recorded.log.entries, clean);
  if (why) {
    log(`  ${shown}: not written: ${why}`);
    return result;
  }
  const { answers } = answersOf(recorded.log.entries, clean, () => true, true);
  // a replay holds the file's own rules beside the recording's, as its `mock` steps add them
  const own = (readFileSync(file, 'utf8').match(/^\s*mock\s+(?!from=)/gm) ?? []).length;
  if (answers.length + own > MAX_RULES) {
    log(
      `  ${shown}: not written: its ${answers.length} different requests${own > 0 ? ` and the file's ${own} own rules` : ''} are more than the ${MAX_RULES} rules a replay holds`,
    );
    return result;
  }
  writeInside(policy, har, `${JSON.stringify(recorded, null, 2)}\n`, true);
  log(
    `  ${shown}: ${ours.length} requests recorded, ${answers.length} rules on a replay${cut > 0 ? `; ${cut} answers were cut where the capture stops keeping a body, and a replay gives them so` : ''}${bare > 0 ? `; ${bare} answers are no text or were not kept, and a replay gives them with no body` : ''}`,
  );
  return result;
}
