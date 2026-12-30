import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { flowFiles } from '../../src/index.js';
import { RuleBook } from '../../src/proxy/rules.js';
import { probeSetup } from './fake-probe.js';
import { ANYWHERE, callerOf, flowsFor } from './harness.js';

const PAY = 'https://api.test/pay';
type Ask = { body?: object; url?: string };
/** A HAR's entry: a request `at` seconds in, answered half a second later. */
const entry = (status: number, at: number, { body, url = PAY }: Ask = {}) => ({
  startedDateTime: new Date(Date.UTC(2026, 0, 1, 0, 0, at)).toISOString(),
  time: 500,
  request: { method: 'POST', url, ...(body && { postData: { text: JSON.stringify(body) } }) },
  response: { status, content: { size: 0 } },
});
const attempt = (n: number) => ({ body: { cartId: 42, attempt: n } });

describe('a replay of a request answered in turn', () => {
  const at = probeSetup();
  /** The requests the app makes once the recording's rules are set, each go anew, answered as the probe would. */
  const asks = (...goes: Ask[][]) => {
    const told = at.probe.control;
    let on = false;
    at.probe.control = (h, c) => {
      told(h, c);
      const set = c.unmatched === 'fail' && c.rules.length > 0;
      if (set && !on) {
        const book = new RuleBook(c.rules, new Map());
        for (const { body, url = PAY } of goes.shift() ?? []) {
          const sent = body && JSON.stringify(body);
          const asked = { method: 'POST', url: new URL(url), header: () => undefined, body: sent };
          const rule = book.take(asked);
          at.probe.details[at.probe.entries.length] = {
            requestHeaders: {},
            responseHeaders: {},
            ...(sent && { requestBody: sent }),
          };
          at.probe.entries.push({
            method: 'POST',
            url,
            ...(rule
              ? { status: rule.status ?? 0, how: 'mocked', rule: rule.id }
              : { status: 0, error: 'offline', how: 'unmatched' }),
          } satisfies NetworkEntry);
        }
      }
      on = set;
    };
  };
  const replay = async (entries: object[], flow = 'wait 1', retries = 0) => {
    at.flowFile(flow);
    // each capture begins with no request, and its numbers with it
    at.probe.entries = [];
    writeFileSync(join(at.dir, 'flows', 'a.har'), JSON.stringify({ log: { entries } }));
    const ctx = at.helpers.context();
    const lines: string[] = [];
    const artifacts = join(at.dir, 'artifacts');
    const r = await flowsFor(ctx).test({
      files: flowFiles(ANYWHERE, [join(at.dir, 'flows')]),
      devices: [],
      artifacts,
      junit: join(artifacts, 'j.xml'),
      network: 'replay',
      retries,
      log: (l) => lines.push(l),
    });
    await callerOf(ctx)('capture_network', { action: 'stop' }).catch(() => undefined);
    return { r, lines, failure: r.record.cases[0]?.attempts.at(-1)?.failure };
  };
  const THREE = [entry(401, 0), entry(500, 1), entry(201, 2)];

  it('passes where each answer was asked for once, in its order', async () => {
    asks([{}, {}, {}]);
    const { r } = await replay(THREE);
    expect(at.probe.entries.map((e) => e.status)).toEqual([401, 500, 201]);
    expect(r.passed).toBe(true);
  });

  it('asks for a request the file has twice once, as a read lists it', async () => {
    const [first, last] = [entry(401, 0), entry(201, 1)].map((e, _id) => ({ ...e, _id }));
    asks([{}, {}]);
    const { r, failure } = await replay([first, last, first, last].filter((e) => e !== undefined));
    expect(failure).toBeUndefined();
    expect(r.passed).toBe(true);
  });

  it('fails where an answer was never asked for, and names it', async () => {
    asks([{}, {}]);
    const { r, failure, lines } = await replay(THREE);
    expect(r.passed).toBe(false);
    expect(failure).toMatchObject({
      code: 'CHECK_FAILED',
      step: 'wait 1',
      message:
        'line 2, step 1: not asked for, as the recording has it: POST api.test/pay (request 2: 201)',
    });
    expect(lines.join('\n')).toContain('hint: appdyno test --record-network records it again');
    expect(readFileSync(join(at.dir, 'artifacts', 'j.xml'), 'utf8')).toContain('not asked for');
  });

  it('says how often one given several times in a row was asked for', async () => {
    asks([{}]);
    const { failure } = await replay([entry(202, 0), entry(202, 1), entry(200, 2)]);
    expect(failure?.message).toContain(
      'POST api.test/pay (request 0: 202, 1 of 2 times; request 2: 200)',
    );
  });

  it('fails where one more was asked for than the recording has', async () => {
    asks([{}, {}, {}, {}, {}]);
    const { failure } = await replay(THREE);
    expect(failure?.message).toBe(
      'line 2, step 1: asked for after its last recorded answer: POST api.test/pay (2 more)',
    );
  });

  it('fails where a retry came before the attempt it followed, and where one of its own is missing', async () => {
    const tries = [entry(401, 0, attempt(1)), entry(500, 1, attempt(2)), entry(201, 2, attempt(3))];
    asks([attempt(2), attempt(1), attempt(3)]);
    expect((await replay(tries)).failure?.message).toBe(
      'line 2, step 1: asked for out of the recorded order: POST api.test/pay (request 1: 500, before request 0: 401)',
    );
  });

  it('holds attempts told apart by their bodies to their number too', async () => {
    const tries = [entry(401, 0, attempt(1)), entry(500, 1, attempt(2)), entry(201, 2, attempt(3))];
    asks([attempt(1), attempt(2), attempt(3)], [attempt(1), attempt(3)]);
    expect((await replay(tries)).r.passed).toBe(true);
    expect((await replay(tries)).failure?.message).toContain('(request 1: 500)');
  });

  it('asks no order of requests that were under way at once, nor of those that did not fail', async () => {
    const once = [entry(500, 0, attempt(1)), entry(200, 0, attempt(2))];
    asks([attempt(2), attempt(1), attempt(1)], [attempt(2), attempt(1)]);
    expect((await replay(once)).r.passed).toBe(true);
    const loaded = [entry(200, 0, attempt(1)), entry(201, 1, attempt(2))];
    expect((await replay(loaded)).r.passed).toBe(true);
  });

  it('leaves a request the file answers by a rule of its own to that rule', async () => {
    asks([{}, {}], [{}, {}, {}], []);
    const own = 'mock api.test/pay method=POST status=201';
    expect((await replay(THREE, own)).r.passed).toBe(true);
    // one that runs out takes the first, and the recording's go on from there: none of them is said to be missing
    expect((await replay(THREE, `${own} times=1`)).r.passed).toBe(true);
  });

  it('counts anew on a retry, which passes where it kept to the recording', async () => {
    asks([{}], [{}, {}, {}]);
    const { r } = await replay(THREE, 'wait 1', 1);
    expect(r.passed).toBe(true);
    expect(r.record.cases[0]?.outcome).toBe('flaky');
    // each go set the rules anew: the count of one is not the other's
    const set = at.probe.controls.flatMap(({ rules }) => rules.map((rule) => rule.since));
    expect(new Set(set).size).toBe(2);
  });

  it('refuses, before the first step, bodies that got answers in turn and that nothing tells apart', async () => {
    const mixed = [
      entry(401, 0, { body: { x: 1 } }),
      entry(200, 1, { body: { x: 1, y: 2 } }),
      entry(201, 2, { body: { y: 2 } }),
    ];
    const { r, failure } = await replay(mixed);
    expect(r.passed).toBe(false);
    expect(failure?.message).toBe(
      'flows/a.har: a replay cannot tell which answer is due: POST api.test/pay (request 0: 401; last, request 2: 201)',
    );
    expect(at.probe.started).toEqual([]);
  });
});
