import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { bodyHas, bodyMatch, pathKeys } from '@appdyno/flows';
import { describe, expect, it } from 'vitest';
import { opsFor } from '../../src/index.js';
import { probeSetup } from './fake-probe.js';
import { callerOf, flowsFor } from './harness.js';

const PUT: NetworkEntry = {
  at: '2026-01-01T00:00:01.000Z',
  method: 'PUT',
  url: 'https://api.test/v1/profile?token=abc123',
  status: 409,
  ms: 40,
  bytes: 20,
};
const SENT: NetworkDetail = {
  requestHeaders: {},
  responseHeaders: {},
  requestBody: '{"name":"Ada","password":"hunter2","tags":["a",{"k":1}]}',
  responseBody: '{"ok":false,"error":{"code":7}}',
};

describe('what a body is asked for', () => {
  it('reads a path with its value, and any other words as text', () => {
    expect(pathKeys('data.items[0].price')).toEqual(['data', 'items', 0, 'price']);
    expect(pathKeys('[2].id')).toEqual([2, 'id']);
    expect(pathKeys('"name":"Ada"')).toBeUndefined();
    expect(bodyMatch('tags[1].k=1')).toEqual({
      text: 'tags[1].k=1',
      path: ['tags', 1, 'k'],
      equals: '1',
    });
    expect(bodyMatch('"operationName":"Cart"')).toEqual({ text: '"operationName":"Cart"' });
    const body = String(SENT.requestBody);
    for (const yes of ['name=Ada', 'tags[1].k=1', 'tags[0]=a', '"name":"Ada"', 'hunter'])
      expect(bodyHas(body, bodyMatch(yes)), yes).toBe(true);
    for (const no of ['name=Grace', 'tags[2]=a', 'name.first=Ada', 'ada'])
      expect(bodyHas(body, bodyMatch(no)), no).toBe(false);
    expect(bodyHas('{"ok":false,"n":null}', bodyMatch('ok=false'))).toBe(true);
    expect(bodyHas('{"ok":false,"n":null}', bodyMatch('n=null'))).toBe(true);
    // a form has no paths: the same words are looked for as they are written
    expect(bodyHas('name=Grace&city=Van', bodyMatch('name=Grace'))).toBe(true);
    expect(bodyHas('name=Ada&city=Van', bodyMatch('name=Grace'))).toBe(false);
    expect(bodyHas(undefined, bodyMatch('a'))).toBe(false);
    // JSON cut or broken has no paths to read, and its words are no value of it
    for (const cut of [
      '{"note":"n=1","n":2',
      '[{"note":"n=1"},',
      ' {\n "note": "n=1"',
      '{"note":"n=1"}}',
    ])
      expect(bodyHas(cut, bodyMatch('n=1')), cut).toBe(false);
    expect(bodyHas('{"note":"n=1","n":2', bodyMatch('"n=1"'))).toBe(true);
    // a line of a log begins with a bracket too
    expect(bodyHas('[INFO] n=1', bodyMatch('n=1'))).toBe(true);
    expect(bodyHas('[2026-12-26] n=1', bodyMatch('n=1'))).toBe(true);
  });
});

describe('a check of a request', () => {
  const at = probeSetup();
  const { context, refusal, recorded } = at.helpers;
  const start = async (secrets: string[] = []) => {
    const call = callerOf(context(secrets));
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    return call;
  };

  it('finds the request by its address, method, status and what its body holds', async () => {
    const call = await start();
    at.probe.entries = [{ ...PUT, method: 'GET', status: 200 }, PUT];
    at.probe.details = { 1: SENT };
    const found = await call('capture_network', {
      action: 'check',
      contains: '/v1/profile',
      method: 'put',
      status: '4xx',
      has: 'name=Ada',
    });
    expect(found.text).toMatch(
      /^found: 1 PUT https:\/\/api\.test\/v1\/profile\?token=••• 409 40 ms 20 B, \d+ s before this check; after: 1 waits for a newer one$/,
    );
    expect(found.data.entries?.[0]?.id).toBe(1);
    // the answer's body by its word, and only what came after the one named
    await call('capture_network', { action: 'check', has: 'response: error.code=7' });
    const late = await refusal(
      call('capture_network', { action: 'check', after: 1, timeoutMs: 0 }),
    );
    expect(late.message).toBe('no request in 0 ms after id 1: the capture has none');
  });

  it('waits for one that comes, and for one still in flight to end', async () => {
    const call = await start();
    at.probe.entries = [{ ...PUT, inFlight: true }];
    let reads = 0;
    at.probe.read = () => {
      const entries = at.probe.entries.map((e, id) => ({
        ...e,
        id,
        ...(++reads > 6 && { inFlight: undefined }),
      }));
      return Promise.resolve({
        entries: entries.map(({ inFlight, ...e }) => (inFlight ? { ...e, inFlight } : e)),
      });
    };
    const found = await call('capture_network', {
      action: 'check',
      status: '409',
      timeoutMs: 5_000,
    });
    expect(found.text).toMatch(/^found: 0 PUT /);
    expect(reads).toBeGreaterThan(6);
  });

  it('keeps a credential it found hidden by its name, where no secret names its value', async () => {
    const call = await start();
    at.probe.entries = [PUT];
    at.probe.details = { 0: SENT };
    const hidden = await refusal(
      call('capture_network', {
        action: 'check',
        contains: '/v1/profile',
        has: 'password=other',
        timeoutMs: 500,
      }),
    );
    expect(hidden.message).toMatch(/its request body has \{"password":"•••"\}$/);
    expect(hidden.message).not.toContain('hunter2');
  });

  it('names a newer request it could not look in whole beside the one it found', async () => {
    const call = await start();
    const kept = (body: string, size = body.length): NetworkDetail => ({
      requestHeaders: {},
      responseHeaders: {},
      responseBody: body,
      responseBodySize: size,
    });
    at.probe.entries = [PUT, PUT];
    at.probe.details = { 0: kept('{"state":"declined"}'), 1: kept('{"items":[', 90_000) };
    const found = await call('capture_network', {
      action: 'check',
      has: 'response: state=declined',
    });
    const [line, newer, ...rest] = found.text.split('\n');
    expect(line).toMatch(/^found: 0 PUT /);
    expect(newer).toMatch(
      /^a newer one could not be looked in whole: .*\(id 1\): the first 10 B of its response body's 90000 were kept$/,
    );
    expect(rest).toEqual([]);
    // the newest is the one found: nothing newer to say
    at.probe.details = { 0: kept('{"items":[', 90_000), 1: kept('{"state":"declined"}') };
    const newest = await call('capture_network', {
      action: 'check',
      has: 'response: state=declined',
    });
    expect(newest.text).not.toContain('newer ones');
    expect(newest.text).not.toContain('could not be looked in');
  });

  it('refuses a miss with the nearest request and what of it differed', async () => {
    const call = await start(['hunter2']);
    at.probe.entries = [{ ...PUT, method: 'GET', url: 'https://api.test/other', status: 200 }, PUT];
    at.probe.details = { 1: SENT };
    const miss = (args: Record<string, unknown>) =>
      refusal(
        call('capture_network', {
          action: 'check',
          contains: '/v1/profile',
          timeoutMs: 500,
          ...args,
        }),
      );
    const status = await miss({ method: 'PUT', status: '2xx' });
    expect(status.code).toBe('CHECK_FAILED');
    expect(status.message).toBe(
      'no request PUT /v1/profile 2xx in 500 ms; nearest: PUT api.test/v1/profile 409 (id 1): 409, not 2xx',
    );
    expect((await miss({ method: 'POST' })).message).toMatch(/\(id 1\): PUT, not POST$/);
    expect((await miss({ contains: '/v2/' })).message).toMatch(/: its address has no \/v2\/$/);
    expect((await miss({ has: 'name=Grace' })).message).toMatch(
      /has name=Grace in 500 ms; nearest: .* \(id 1\): its request body has \{"name":"Ada"\}$/,
    );
    expect((await miss({ has: 'city=Van' })).message).toMatch(/its request body has no city=Van$/);
    // what it found goes out with its key, so a credential stays hidden by its name
    const hidden = await miss({ has: 'password=other' });
    expect(hidden.message).toMatch(/its request body has \{"password":"•••"\}$/);
    expect(hidden.message).not.toContain('hunter2');
    at.probe.details = {};
    expect((await miss({ has: 'response: ok=true' })).message).toMatch(
      /\(id 1\): its headers and bodies were not kept$/,
    );
    at.probe.entries = [{ ...PUT, inFlight: true }];
    expect((await miss({})).message).toMatch(
      /PUT api\.test\/v1\/profile in flight \(id 0\): it has not ended$/,
    );
  });

  it('refuses has where the capture keeps no bodies, and a check with no capture', async () => {
    const ctx = context();
    // a wait for a request holds no turn on the device: a tap sent beside it goes on
    const { capture_network: network } = opsFor(ctx);
    expect(['check', 'read', 'paths'].map((action) => network?.readsOnly?.({ action }))).toEqual([
      true,
      true,
      true,
    ]);
    expect(network?.readsOnly?.({ action: 'mock' })).toBe(false);
    const call = callerOf(ctx);
    expect((await refusal(call('capture_network', { action: 'check' }))).code).toBe('NOT_FOUND');
    await call('capture_network', { action: 'start', via: 'probe', bodies: false });
    const e = await refusal(call('capture_network', { action: 'check', has: 'a=1' }));
    expect(e.message).toBe(
      'has looks in headers and bodies, and this capture keeps none: appdyno capture-network start --bodies keeps them from then on',
    );
  });

  it('is a request step in a flow, which looks only at what came since the run began', async () => {
    const ctx = context();
    const call = callerOf(ctx);
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    at.probe.entries = [PUT];
    const flows = flowsFor(ctx);
    const old = await flows.replay(at.flowFile('request "/v1/profile" status=409 timeoutMs=300'));
    expect(old.failure?.message).toBe(
      'no request /v1/profile 409 in 300 ms after id 0: the capture has none',
    );
    // one that comes while the flow runs
    at.probe.read = () => Promise.resolve({ entries: [PUT, PUT].map((e, id) => ({ ...e, id })) });
    at.probe.read = ((first) => () => {
      const entries = (first ? [PUT] : [PUT, PUT]).map((e, id) => ({ ...e, id }));
      first = false;
      return Promise.resolve({ entries });
    })(true);
    at.probe.details = { 1: SENT };
    const now = await flows.replay(
      at.flowFile('request "/v1/profile" method=PUT status=4xx has="name=Ada"'),
    );
    expect(now.passed).toBe(true);
    const bad = await refusal(flows.replay(at.flowFile('request /x status=ok')));
    expect(bad.message).toContain('request: status is 404, 4xx, problem or failed: ok');
    const { text } = await recorded(call, () =>
      call('capture_network', {
        action: 'check',
        contains: '/v1/profile',
        method: 'PUT',
        has: 'name=Ada',
      }),
    );
    expect(text).toContain('request "/v1/profile" method=PUT has="name=Ada"\n');
  });

  it('is a request step by a header too, and a miss says where else the words are', async () => {
    const ctx = context();
    const flows = flowsFor(ctx);
    at.probe.entries = [PUT];
    at.probe.details = { 0: { ...SENT, responseHeaders: { 'X-Trace-Id': 'trace-09' } } };
    const step = (has: string) =>
      flows.replay(
        at.flowFile(
          `mock api.test/v1/other status=204\nrequest "/v1/profile" has="${has}" timeoutMs=300`,
        ),
      );
    expect((await step('header: x-trace-id=trace-09')).failure?.message).toBeUndefined();
    // the next run begins a capture of its own, so that the request counts in it
    await callerOf(ctx)('capture_network', { action: 'stop' });
    expect((await step('trace-09')).failure?.message).toContain(
      'its request body has no trace-09, and its response headers have: header: trace-09',
    );
  });

  it('keeps bodies in the capture a flow starts, and in one that runs, where a request step of it reads one', async () => {
    const ctx = context();
    const flows = flowsFor(ctx);
    at.probe.entries = [PUT];
    at.probe.details = { 0: SENT };
    const flow = at.flowFile(
      'mock api.test/v1/other status=204\nrequest "/v1/profile" has="name=Ada" timeoutMs=300',
    );
    // no tool call before it: the capture is the one its mock step starts
    const alone = await flows.replay(flow);
    expect(alone.failure?.message).toBeUndefined();
    expect(alone.passed).toBe(true);
    expect(at.probe.started).toEqual([{ app: 'dev.app', bodies: true }]);
    // a flow with no such step starts one that keeps none, and the next flow's step turns them on in it
    const call = callerOf(ctx);
    await call('capture_network', { action: 'stop' });
    const plain = at.flowFile('mock api.test/v1/other status=204');
    expect((await flows.replay(plain)).passed).toBe(true);
    expect(at.probe.started.at(-1)).toEqual({ app: 'dev.app', bodies: false });
    expect(at.probe.told?.bodies).toBe(false);
    at.probe.read = () => Promise.resolve({ entries: [] });
    const later = at.flowFile(
      'mock api.test/v1/other status=204\nrequest "/v1/profile" has="name=Ada" timeoutMs=300',
    );
    expect((await flows.replay(later)).failure?.message).toBe(
      'no request /v1/profile has name=Ada in 300 ms: the capture has none',
    );
    expect(at.probe.started).toHaveLength(2);
    expect(at.probe.told?.bodies).toBe(true);
  });
});
