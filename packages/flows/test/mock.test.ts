import { must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { MOCK_VECTORS } from '@appdyno/testing/mock-vectors.js';
import { toMaestro, flowText, mockRule, parseFlow, setIn } from '../src/index.js';

const rule = (line: string) => mockRule(must(parseFlow(`mock ${line}`).steps[0], 'a step'));
const takes = (pattern: string | undefined, text: string) =>
  pattern === undefined || new RegExp(pattern, 'i').test(text);

describe('a mock step', () => {
  it('takes a request by its host and path, where a star is any run', () => {
    for (const [word, host, path, taken] of MOCK_VECTORS) {
      const r = rule(`${word} status=200`);
      expect(takes(r.host, host) && takes(r.path, path), `${word} on ${host}${path}`).toBe(taken);
    }
  });

  it('takes a request to an IPv6 host by its address, which one is told by without its brackets', () => {
    const hosts = (word: string) => {
      const { host } = rule(`${word} status=200`);
      return ['::1', '::1:8080', '::2', '2001:db8::1'].filter((told) => takes(host, told));
    };
    expect(hosts('[::1]:8080/x')).toEqual(['::1:8080']);
    expect(hosts('[::1]/x')).toEqual(['::1']);
    expect(hosts('[2001:DB8::1]')).toEqual(['2001:db8::1']);
  });

  it('becomes what the probe reads: an answer, a failure, another host, a wait', () => {
    expect(rule('a.test/x body="{\\"ok\\":true}"')).toMatchObject({
      status: 200,
      body: '{"ok":true}',
      headers: { 'Content-Type': 'application/json' },
    });
    expect(
      rule('a.test/x method=post query="a=1&b=two" status=404 body=gone header="X-One: 1" times=2'),
    ).toMatchObject({
      method: 'POST',
      query: [
        ['a', '1'],
        ['b', 'two'],
      ],
      status: 404,
      headers: { 'Content-Type': 'text/plain', 'X-One': '1' },
      times: 2,
    });
    expect(rule('a.test body=@items.json type=text/csv')).toMatchObject({
      bodyFile: 'items.json',
      headers: { 'Content-Type': 'text/csv' },
    });
    expect(rule('a.test regex="/v\\\\d+/items" fail=timeout')).toMatchObject({
      path: '^(?:/v\\d+/items)$',
      fail: 'timeout',
    });
    expect(rule('a.test to=http://localhost:8080 delayMs=300')).toMatchObject({
      to: { scheme: 'http', host: 'localhost', port: 8080 },
      delayMs: 300,
    });
    expect(rule('a.test delayMs=300').status).toBeUndefined();
    // a bare localhost is this Mac by its address, in plain HTTP; one with a scheme stays as written
    expect(rule('a.test to=localhost:8080').to).toEqual({
      scheme: 'http',
      host: '127.0.0.1',
      port: 8080,
    });
    expect(rule('a.test to=https://localhost:8443').to).toEqual({
      scheme: 'https',
      host: 'localhost',
      port: 8443,
    });
    expect(rule('a.test to=staging.example.com').to).toEqual({ host: 'staging.example.com' });
  });

  it('keeps its id on and off, and has another for another rule', () => {
    const on = rule('a.test/x status=500');
    const off = rule('a.test/x status=500 off');
    expect(off).toMatchObject({ id: on.id, off: true });
    expect(rule('a.test/x status=501').id).not.toBe(on.id);
  });

  it('is refused at its line where it is no rule', () => {
    const refused = (line: string) => {
      try {
        parseFlow(`launch\nmock ${line}`);
      } catch (e) {
        return (e as Error).message;
      }
      return 'taken';
    };
    expect(refused('a.test')).toBe(
      'line 2: mock: say what it does: status, body, set, fail, to, hold or delayMs',
    );
    expect(refused('a.test status=200 fail=offline')).toMatch(
      /one of an answer .* fail, to or hold/,
    );
    expect(refused('a.test fail=slow')).toMatch(
      /fail is offline, timeout, reset, dns, tls, stall, cut: slow/,
    );
    expect(refused('a.test/x regex=x status=200')).toMatch(/a path or regex, not both/);
    expect(refused('a.test regex="(" status=200')).toMatch(/regex is not a pattern/);
    expect(refused('a.test status=99')).toMatch(/status is a whole number from 100 to 599/);
    expect(refused('a.test to=a/b')).toMatch(/to is a host/);
    expect(refused('a.test status=200 header=none')).toMatch(/a header is "Name: value"/);
    expect(refused('status=200')).toMatch(/mock needs request/);
    // a key alone would take only a request that gives it no value
    expect(refused('a.test query=term status=503')).toMatch(
      /query is name=value pairs joined by &, each as the request has it: term has no =/,
    );
    expect(refused('a.test query="page=2&term" status=503')).toMatch(/: term has no =/);
    expect(rule('a.test query=term= status=503').query).toEqual([['term', '']]);
  });

  it('holds a request, or its answer, for its time or 30 s, and is one thing a rule does', () => {
    expect(rule('a.test/pay hold').hold).toEqual({ at: 'request', ms: 30_000 });
    expect(rule('a.test/pay hold=answer holdMs=5000').hold).toEqual({ at: 'answer', ms: 5_000 });
    const refused = (line: string) => () => rule(line);
    expect(refused('a.test hold=later')).toThrow(/hold is hold or hold=answer: later/);
    expect(refused('a.test status=200 holdMs=5000')).toThrow(/holdMs goes with hold/);
    expect(refused('a.test hold status=503')).toThrow(/one of an answer .* fail, to or hold/);
    expect(refused('a.test hold holdMs=10')).toThrow(
      /holdMs is a whole number from 1000 to 600000/,
    );
    // written back as it was given, and read again the same
    expect(flowText(parseFlow('mock a.test/pay hold=answer')).trim()).toBe(
      'mock "a.test/pay" hold=answer',
    );
    expect(flowText(parseFlow('mock a.test/pay hold')).trim()).toBe('mock "a.test/pay" hold');
  });

  it('takes a request by what its body holds and by a header, so one address answers each operation apart', () => {
    const r = rule(
      'api.test/graphql has="\\"operationName\\":\\"Cart\\"" has=variables.id=7 when="X-Api-Version: 2*" body="{}"',
    );
    expect(r.has).toEqual([
      { text: '"operationName":"Cart"' },
      { text: 'variables.id=7', path: ['variables', 'id'], equals: '7' },
    ]);
    expect(r.when).toEqual([{ name: 'X-Api-Version', value: '^2.*$' }]);
    // another operation is another rule, by its id too
    expect(rule('api.test/graphql has=operationName=Pay body="{}"').id).not.toBe(
      rule('api.test/graphql has=operationName=Cart body="{}"').id,
    );
    expect(() => rule('a.test when=none status=200')).toThrow(/a when is "Name: value": none/);
    const text =
      'mock "api.test/graphql" status=200 has="\\"operationName\\":\\"Cart\\"" when="A: b"\n';
    expect(flowText(parseFlow(text))).toBe(text);
  });

  it('takes a GraphQL operation by its name: in the body, and in the query of one sent by GET', () => {
    const r = rule('api.test/graphql op=GetCart has=variables.id=7 body="{}"');
    expect(r.has).toEqual([
      { text: 'variables.id=7', path: ['variables', 'id'], equals: '7' },
      { text: 'operationName=GetCart', path: ['operationName'], equals: 'GetCart' },
    ]);
    expect(r.query).toBeUndefined();
    expect(rule('api.test/graphql method=post op=GetCart status=200').has).toEqual([
      { text: 'operationName=GetCart', path: ['operationName'], equals: 'GetCart' },
    ]);
    // a persisted query sent by GET has no body: its name is a pair of its query, beside those asked for
    const get = rule('api.test/graphql method=get query="v=2" op=GetCart status=200');
    expect(get.has).toBeUndefined();
    expect(get.query).toEqual([
      ['v', '2'],
      ['operationName', 'GetCart'],
    ]);
    expect(rule('api.test/graphql method=GET op=GetCart status=200').query).toEqual([
      ['operationName', 'GetCart'],
    ]);
    // another operation is another rule, and so is the same written as has
    const ids = [
      'api.test/graphql op=GetCart body="{}"',
      'api.test/graphql op=AddItem body="{}"',
      'api.test/graphql has=operationName=GetCart body="{}"',
    ].map((line) => rule(line).id);
    expect(new Set(ids).size).toBe(3);
    expect(() => rule('api.test/graphql op="a b" status=200')).toThrow(
      /op is a GraphQL operation's name, as GetCart: a b/,
    );
    const text = 'mock "api.test/graphql" op=GetCart status=200\n';
    expect(mockRule(must(parseFlow(text).steps[0], 'a step')).has).toHaveLength(1);
    expect(parseFlow(flowText(parseFlow(text))).steps[0]?.args).toEqual({
      request: 'api.test/graphql',
      op: 'GetCart',
      status: 200,
    });
  });

  it('lets a request go to its server and changes it and the real answer, by its set words', () => {
    const r = rule(
      'api.test/v1/me set="data.user.plan=premium" set=data.count=3 set="data.flags[0]=null" set="X-Plan: p" set="request Authorization: Bearer x" status=203 header="X-Changed: 1"',
    );
    expect(r).toMatchObject({
      set: {
        fields: [
          { path: ['data', 'user', 'plan'], value: 'premium' },
          { path: ['data', 'count'], value: 3 },
          { path: ['data', 'flags', 0], value: null },
        ],
        headers: { 'X-Plan': 'p', 'X-Changed': '1' },
        request: { Authorization: 'Bearer x' },
        status: 203,
      },
    });
    // the real answer's: no answer of its own, which a status alone would make
    expect(r.status).toBeUndefined();
    expect(r.headers).toBeUndefined();
    expect(rule('a.test set="data.code=\\"7\\""').set?.fields).toEqual([
      { path: ['data', 'code'], value: '7' },
    ]);
    const refused = (line: string) => () => rule(line);
    expect(refused('a.test set=nothing')).toThrow(
      'mock: a set is path=value, "Name: value" or "request Name: value": nothing',
    );
    expect(refused('a.test set=a=1 body="{}"')).toThrow(/set changes the real answer/);
    expect(refused('a.test set=a=1 fail=cut')).toThrow(
      /one of an answer .*, a change \(set\), fail, to or hold/,
    );
    const text = 'mock "api.test/v1/me" status=203 set="data.plan=premium" set="X-A: b"\n';
    expect(flowText(parseFlow(text))).toBe(text);
  });

  it('puts each value at its path of a JSON body, and says why where it cannot', () => {
    const body = JSON.stringify({ data: { user: { plan: 'free' }, items: [{ n: 1 }] } });
    const set = (path: (string | number)[], value: unknown) => setIn(body, [{ path, value }]);
    expect(set(['data', 'user', 'plan'], 'premium')).toEqual({
      body: '{"data":{"user":{"plan":"premium"},"items":[{"n":1}]}}',
    });
    // a key new to its object is added; an index is of an element there already
    expect(set(['data', 'user', 'beta'], true)).toEqual({
      body: '{"data":{"user":{"plan":"free","beta":true},"items":[{"n":1}]}}',
    });
    expect(set(['data', 'items', 0, 'n'], 2)).toEqual({
      body: '{"data":{"user":{"plan":"free"},"items":[{"n":2}]}}',
    });
    expect(set(['data', 'items', 1], 2)).toEqual({ unset: 'its body has no data.items[1]' });
    expect(set(['data', 'team', 'name'], 'x')).toEqual({ unset: 'its body has no data.team.name' });
    expect(setIn('<html>', [{ path: ['a'], value: 1 }])).toEqual({ unset: 'its body is not JSON' });
    // every number beside it stays as it was written, one too long for a double among them, and one put there too
    const ids = '{"id":1234567890123456789,"price":1.50,"title":"A"}';
    expect(setIn(ids, [{ path: ['title'], value: 'B' }])).toEqual({
      body: '{"id":1234567890123456789,"price":1.50,"title":"B"}',
    });
    const [long] = rule('a.test set=id=9007199254740993').set?.fields ?? [];
    expect(long && setIn(ids, [long])).toEqual({
      body: '{"id":9007199254740993,"price":1.50,"title":"A"}',
    });
    expect(set(['data', 'items', 0, 'n', 'x'], 1)).toEqual({
      unset: 'its body has no data.items[0].n.x',
    });
    expect(setIn(ids, [{ path: ['id', 'x'], value: 1 }])).toEqual({
      unset: 'its body has no id.x',
    });
    // what every object shares is no path's
    expect(set(['__proto__', 'polluted'], 1)).toEqual({
      unset: 'its body has no __proto__.polluted',
    });
    expect(setIn('{}', [{ path: ['__proto__'], value: { polluted: 1 } }])).toEqual({
      body: '{"__proto__":{"polluted":1}}',
    });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('is written as it was read, and has no form in the other format', () => {
    const text =
      'mock "api.example.com/v1/*" status=503 body="{}" header="A: b" header="C: d" off\n';
    const flow = parseFlow(text);
    expect(flowText(flow)).toBe(text);
    expect(() => toMaestro({ ...flow, app: 'dev.app' })).toThrow(/no rule for an app's requests/);
  });
});
