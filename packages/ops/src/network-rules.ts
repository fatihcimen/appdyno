import { realpathSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NetworkEntry, NetworkRule, NetworkThrottle } from '@appdyno/core';
import { FlowError, mockRule, parseFlow, stepLine, type FlowStep } from '@appdyno/flows';
import { byPerson, type Policy } from './policy.js';
import { RuleBook } from './proxy/rules.js';
import { NOT_TRUSTED } from './proxy/tunnel.js';
import { ToolError } from './tool.js';
import { readInside } from './writes.js';

export const MAX_RULES = 50;

/** A rule's line read as the flow step `mock` it is the words of; what is no rule is refused in a rule's words. */
export function ruleStep(line: string): FlowStep {
  try {
    const { steps } = parseFlow(`mock ${line.replace(/[\r\n]+/g, ' ')}`);
    const [step] = steps;
    if (!step || steps.length > 1 || step.action !== 'mock') throw new FlowError('one rule', 0);
    return step;
  } catch (e) {
    if (!(e instanceof FlowError)) throw e;
    throw new ToolError(
      `not a rule: ${line}: ${e.message.replace(/^line 1: (mock: )?/, '')}`,
      'INVALID_ARGUMENT',
      'host/path* then status=, body=, type=, header=, delayMs=, fail=offline|timeout|reset|dns|tls|stall|cut, to=host, set=path=value|Name: value|request Name: value, method=, query=, regex=, has=, op=, when=, times=, off',
    );
  }
}

/** A rule as it is written, the same from every way of writing it. */
export const ruleLine = (line: string) => stepLine(ruleStep(line)).replace(/^mock /, '');

/** A rule's own id: the same on and off, another once what it takes or does changes. */
export const ruleId = (line: string) => mockRule(ruleStep(line)).id;

/**
 * The rules with the one of that id put in its place by `line`, or taken out where none is given; refused, with the ids
 * there are, where no rule has it.
 */
export function withRule(lines: string[], id: string, line?: string) {
  const at = lines.findIndex((l) => ruleId(l) === id);
  if (at < 0)
    throw new ToolError(
      `no rule has that id: ${lines.length ? `the rules are ${lines.map(ruleId).join(', ')}` : 'none is set'}`,
      'NOT_FOUND',
    );
  const same = line === undefined ? undefined : ruleId(line);
  // a rule changed into one that is there already is that one, once
  return lines.flatMap((l, i) =>
    i === at ? (line === undefined ? [] : [line]) : ruleId(l) === same ? [] : [l],
  );
}

/** A rule's line turned off, or on again: the same rule, by its id. */
export function ruleSwitched(line: string, on: boolean) {
  const st = ruleStep(line);
  const { off: _, ...args } = st.args;
  return stepLine({ ...st, args: on ? args : { ...args, off: true } }).replace(/^mock /, '');
}

/** A file by the name it was given, its links followed: refused where it is not there, or is no file. */
export function placed(name: string) {
  const given = resolve(name);
  let real: string;
  try {
    real = realpathSync(given);
  } catch {
    throw new ToolError(`${given}: no such file`, 'NOT_FOUND');
  }
  if (!statSync(real).isFile()) throw new ToolError(`${given} is not a file`, 'INVALID_ARGUMENT');
  return real;
}

/**
 * A file a rule answers with, or one rules, a route or a CA are read from, where a tool reads (`readInside`): a client
 * names the path, and what it reads goes to an app or a device, and from there into a capture. `also` is a folder its
 * caller keeps.
 */
export function fileInside(policy: Policy, name: string, also?: string) {
  readInside(policy, name, also);
  return placed(name);
}

/** A host on this Mac or its own network: where a rule may send a request with no one's leave. */
const NEAR =
  /^(localhost|127(\.\d{1,3}){3}|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}|[\w-]+\.local)$/i;

/**
 * Refuses a rule that sends requests to a host that is neither near nor on the person's list of links: a request
 * goes there with its cookies and tokens, and the app reads the answer as the real server's.
 */
export function checkSentTo(policy: Policy, lines: string[]) {
  for (const line of lines) {
    const to = mockRule(ruleStep(line)).to;
    if (!to || NEAR.test(to.host)) continue;
    if (!policy.urls?.test(`${to.scheme ?? 'https'}://${to.host}`))
      throw new ToolError(
        `a rule sends requests only to this Mac or its own network, and ${to.host} is neither: ${line}`,
        'POLICY_DENIED',
        byPerson(`by --allow-urls with ${to.host} in it`),
      );
  }
}

/**
 * The rules of those lines as the probe reads them, each file it answers with placed: as a capture holds them, each
 * file read where a tool may when it was set (`checkRules`).
 */
export function rulesOf(lines: string[]): NetworkRule[] {
  if (lines.length > MAX_RULES)
    throw new ToolError(`${lines.length} rules: at most ${MAX_RULES}`, 'INVALID_ARGUMENT');
  return lines.map((line) => {
    const rule = mockRule(ruleStep(line));
    return rule.bodyFile ? { ...rule, bodyFile: placed(rule.bodyFile) } : rule;
  });
}

/** Refuses lines that are no rules, or that answer with a file a tool may not read where its caller says. */
export function checkRules(policy: Policy, lines: string[]) {
  // each file where a tool reads before any is looked at, so that a refusal says nothing of what is there
  for (const line of lines) {
    const file = mockRule(ruleStep(line)).bodyFile;
    if (file) readInside(policy, file);
  }
  rulesOf(lines);
}

/**
 * The ids of the rules that name a host whose connections appdyno's proxy passes unread, from the handshake the app
 * refused on, and ask more of a request than its host: they take none of its requests, as only the host of a
 * connection there is seen.
 */
export function unreadRules(lines: string[], entries: NetworkEntry[]) {
  const passed = entries.flatMap((e) =>
    (e.how === 'passed' || e.error === NOT_TRUSTED) && e.url && URL.canParse(e.url)
      ? [new URL(e.url)]
      : [],
  );
  if (passed.length === 0) return new Set<string>();
  const book = new RuleBook(
    lines.map((line) => mockRule(ruleStep(line))),
    new Map(),
  );
  return new Set(passed.flatMap((url) => book.unread(url)));
}

/**
 * Each rule's line, its id, and what it took of the requests seen; of one that changes them, how many it changed whole,
 * and why each other was not.
 */
export function ruleHits(lines: string[], entries: NetworkEntry[]) {
  return lines.map((line) => {
    const rule = mockRule(ruleStep(line));
    const taken = entries.filter((e) => e.rule === rule.id);
    const unset = [...new Set(taken.flatMap((e) => (e.unset ? [e.unset] : [])))];
    return {
      rule: line,
      id: rule.id,
      hits: taken.length,
      ...(rule.set && { set: taken.filter((e) => e.how === 'changed' && !e.unset).length }),
      ...(unset.length > 0 && { unset }),
      ...(rule.off && { off: true }),
    };
  });
}

const KBIT = 125;
/** A slow network by name, as an emulator's console has them: bytes a second up and down, and the wait it adds. */
const SPEEDS: Record<string, [up: number, down: number, min: number, max: number]> = {
  // an EDGE speed with the short wait `set_device network slow` gives an emulator
  slow: [118.4 * KBIT, 236.8 * KBIT, 40, 100],
  gsm: [14.4 * KBIT, 14.4 * KBIT, 150, 550],
  gprs: [40 * KBIT, 80 * KBIT, 150, 550],
  edge: [118.4 * KBIT, 236.8 * KBIT, 80, 400],
  umts: [128 * KBIT, 1920 * KBIT, 35, 200],
  '3g': [128 * KBIT, 1920 * KBIT, 35, 200],
  hsdpa: [348 * KBIT, 14_400 * KBIT, 0, 0],
  lte: [58_000 * KBIT, 173_000 * KBIT, 0, 0],
};
const THROTTLE_KEYS = ['delayMs', 'down', 'up', 'loss'] as const;
const MAX_DELAY_MS = 600_000;
export const THROTTLE_SAYS = `full, ${Object.keys(SPEEDS).join(', ')}, offline, a number (bytes a second down), or delayMs= down= up= loss=`;

/**
 * A slow network from its word: a name, bytes a second down alone as a phone's cap is, or `delayMs=`, `down=`, `up=`
 * (bytes a second) and `loss=` (percent of requests). Nothing for `full`.
 */
export function throttleOf(value: string): NetworkThrottle | undefined {
  const word = value.trim().toLowerCase();
  if (word === 'full') return undefined;
  // every request lost, as with no network at all
  if (word === 'offline') return { delayMs: [0, 0], down: 0, up: 0, loss: 100 };
  const speed = SPEEDS[word];
  if (speed) return { delayMs: [speed[2], speed[3]], down: speed[1], up: speed[0], loss: 0 };
  if (/^\d+$/.test(word) && Number(word) > 0)
    return { delayMs: [0, 0], down: Number(word), up: 0, loss: 0 };
  const wrong = () =>
    new ToolError(`throttle is ${THROTTLE_SAYS}, not ${value}`, 'INVALID_ARGUMENT');
  const given: Partial<Record<(typeof THROTTLE_KEYS)[number], number>> = {};
  for (const part of value.trim().split(/\s+/)) {
    const [key, n] = part.split('=');
    const name = THROTTLE_KEYS.find((k) => k === key);
    const number = Number(n);
    if (!name || !n || !Number.isFinite(number) || number < 0) throw wrong();
    given[name] = number;
  }
  if ((given.loss ?? 0) > 100 || (given.delayMs ?? 0) > MAX_DELAY_MS) throw wrong();
  const delay = given.delayMs ?? 0;
  return {
    delayMs: [delay, delay],
    down: given.down ?? 0,
    up: given.up ?? 0,
    loss: given.loss ?? 0,
  };
}
