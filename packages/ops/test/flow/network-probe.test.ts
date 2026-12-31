import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { throttleOf, type NetworkDetail, type NetworkEntry } from '@appdyno/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FakeDevice } from '@appdyno/testing/fake-device.js';
import { DEFAULT_POLICY, ServerContext } from '../../src/index.js';
import { captures } from '../../src/network-capture.js';
import { ruleId } from '../../src/network-rules.js';
import { probeSetup, type FakeProbe } from './fake-probe.js';
import { callerOf, flowsFor } from './harness.js';

const POST: NetworkEntry = {
  at: '2026-01-01T00:00:01.000Z',
  method: 'POST',
  url: 'https://api.test/login?token=abc123',
  status: 200,
  ms: 85,
  bytes: 31,
};
const TIMINGS = {
  dns: -1,
  connect: -1,
  tls: -1,
  wait: 118.4,
  receive: 12,
  reused: true,
  cache: false,
  wire: 31,
  proto: 'h2',
  ip: '192.0.2.7',
};
const DETAIL: NetworkDetail = {
  requestHeaders: {
    'Content-Type': 'application/json',
    Authorization: 'Bearer abcdefgh12345678',
    'X-Api-Key': 'key-0042',
    Accept: '*/*',
  },
  requestBody: '{"user":"a","password":"hunter2"}',
  requestBodySize: 33,
  responseHeaders: { 'Content-Type': 'application/json', 'Set-Cookie': 'sid=xyz; Path=/' },
  responseBody: '{"ok":true,"note":"s3cr3t-pass"}',
  responseBodySize: 31,
};

describe('the network probe through its tool and a flow', () => {
  const at = probeSetup();
  let dir: string;
  let device: FakeDevice;
  let probe: FakeProbe;
  const provider = () => ({
    list: () => Promise.resolve([{ serial: device.serial, state: 'device' as const, ready: true }]),
    handles: () => true,
    open: () => device,
  });
  const { context, refusal, recorded } = at.helpers;
  beforeEach(() => {
    ({ dir, device, probe } = at);
  });

  it('keeps bodies only when asked, and gives one request whole with its credentials hidden', async () => {
    const call = callerOf(context(['s3cr3t-pass']));
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    expect(probe.started).toEqual([{ app: 'dev.app', bodies: true }]);
    probe.entries = [POST, { ...POST, method: 'GET', url: 'https://api.test/x', status: 404 }];
    probe.details = { 0: DETAIL };
    const list = await call('capture_network', { action: 'read' });
    // the one refused first and whole, then each host once with its paths, a query by its names
    expect(list.text.split('\n')).toEqual([
      expect.stringMatching(/^2 of 2 from probe since .*; last id 1$/),
      'bodies: read with id gives one request whole',
      '! 1 GET https://api.test/x 404 85 ms 31 B',
      'api.test:',
      '  0 POST /login?token 200 85 ms 31 B',
    ]);
    expect((await call('capture_network', { action: 'read', after: 0 })).text).toMatch(
      /^1 of 1 from probe/,
    );
    expect((await call('capture_network', { action: 'read', after: 1 })).text).toMatch(
      /^0 of 0 from probe/,
    );
    expect(list.text).toContain('bodies: read with id gives one request whole');
    expect((await call('capture_network', { action: 'read', status: '4xx' })).text).toMatch(
      /^1 of 1 /,
    );
    expect((await call('capture_network', { action: 'read', method: 'post' })).text).toMatch(
      /^1 of 1 /,
    );
    const one = await call('capture_network', { action: 'read', id: 0 });
    expect(one.text).toBe(
      [
        '0 POST https://api.test/login?token=••• 200 85 ms 31 B',
        'request headers:',
        '  Content-Type: application/json',
        '  Authorization: •••',
        '  X-Api-Key: •••',
        '  Accept: */*',
        'request body (33 B):',
        '  | {"user":"a","password":"•••"}',
        'response headers:',
        '  Content-Type: application/json',
        '  Set-Cookie: •••',
        'response body (31 B):',
        '  | {"ok":true,"note":"•••"}',
      ].join('\n'),
    );
    expect((await call('capture_network', { action: 'read', id: 1 })).text).toContain(
      'its headers and bodies were not kept',
    );
    expect((await refusal(call('capture_network', { action: 'read', id: 7 }))).code).toBe(
      'NOT_FOUND',
    );
    // one that started and has not ended is no line of the list: it stands after it, and has its number
    probe.entries = [
      { ...POST, timings: TIMINGS },
      {
        at: POST.at,
        method: 'GET',
        url: 'https://api.test/events?token=abc123',
        ms: 41_200,
        inFlight: true,
      },
    ];
    const flying = await call('capture_network', { action: 'read' });
    expect(flying.text).toMatch(/^1 of 1 from probe/);
    expect(flying.text).toMatch(
      /\nin flight: 1 \(GET https:\/\/api\.test\/events\?token=••• 41 s\)$/,
    );
    expect((await call('capture_network', { action: 'read', id: 1 })).text).toBe(
      '1 GET https://api.test/events?token=••• in flight 41 s\nit has not ended: its headers and bodies are kept when it does',
    );
    // what the session measured, said as the probe's own
    expect((await call('capture_network', { action: 'read', id: 0 })).text.split('\n')[1]).toBe(
      "h2, connection reused, wait 118 ms, receive 12 ms, 31 B on the wire, 192.0.2.7 (the probe's own connection, not the app's)",
    );
  });

  it('ends a read with what the app made that the probe cannot see', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe' });
    expect((await call('capture_network', { action: 'read' })).text).not.toContain('not seen here');
    probe.read = () => Promise.resolve({ entries: [], unseen: { background: 1, webview: 2 } });
    const read = await call('capture_network', { action: 'read' });
    expect(read.text).toMatch(/\nnot seen here: 1 background session, 2 web views$/);
    expect(read.data.unseen).toEqual({ background: 1, webview: 2 });
  });

  it('writes a HAR that hides what an answer hides, and reads it back', async () => {
    const call = callerOf(context(['s3cr3t-pass']));
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    probe.entries = [
      { ...POST, timings: TIMINGS },
      { ...POST, how: 'mocked', rule: 'abc' },
      { ...POST, inFlight: true },
    ];
    probe.details = { 0: DETAIL };
    const saved = await call('capture_network', { action: 'stop', save: 'out/capture' });
    const file = join(dir, 'appdyno-network/out/capture.har');
    expect(saved.text).toContain(
      `saved 2 requests as HAR 1.2 in ${file}; it holds 1 response body: keep it out of git`,
    );
    const text = readFileSync(file, 'utf8');
    for (const hidden of ['abc123', 'abcdefgh12345678', 'key-0042', 'hunter2', 'sid=xyz', 's3cr3t'])
      expect(text).not.toContain(hidden);
    const har = JSON.parse(text) as { log: { version: string; entries: Record<string, never>[] } };
    expect(har.log.version).toBe('1.2');
    expect(har.log.entries[0]).toMatchObject({
      startedDateTime: '2026-01-01T00:00:00.915Z',
      time: 85,
      request: {
        method: 'POST',
        queryString: [{ name: 'token', value: '•••' }],
        postData: { mimeType: 'application/json', text: '{"user":"a","password":"•••"}' },
      },
      // of what is written, a byte less than came: a size above its text would say that the body was cut
      response: { status: 200, content: { size: 30, mimeType: 'application/json' } },
    });
    // what was measured is in it, and what was not is the whole time as its wait; one under way is not in it
    expect(har.log.entries[0]).toMatchObject({
      request: { httpVersion: 'h2' },
      serverIPAddress: '192.0.2.7',
      timings: { blocked: -1, dns: -1, connect: -1, ssl: -1, send: 0, wait: 118, receive: 12 },
    });
    expect(har.log.entries[1]).toMatchObject({
      _how: 'mocked',
      request: { httpVersion: 'unknown' },
      timings: { send: 0, wait: 85, receive: 0 },
    });
    expect(har.log.entries).toHaveLength(2);
    const back = await call('capture_network', { action: 'read', har: file });
    expect(back.text).toMatch(/^2 of 2 from/);
    expect(back.text).toContain('api.test:\n  POST /login?token ×2 200 median 85 ms');
    // outside the folders this server writes to
    await call('capture_network', { action: 'start', via: 'probe' });
    const out = await refusal(call('capture_network', { action: 'read', save: '/tmp/x.har' }));
    expect(out.code).toBe('POLICY_DENIED');
  });

  it('answers with no file a tool may not read: none of the state folder, none from a server at the root', async () => {
    writeFileSync(join(dir, 'items.json'), '[]');
    mkdirSync(join(dir, 'state'), { recursive: true });
    writeFileSync(join(dir, 'state', 'http-token'), 'token');
    const call = callerOf(context());
    const rule = (file: string) =>
      refusal(call('capture_network', { action: 'mock', rules: [`api.test/x body=@${file}`] }));
    const own = await rule(join(dir, 'state', 'http-token'));
    expect([own.code, own.message]).toEqual([
      'POLICY_DENIED',
      expect.stringContaining("is in appdyno's own state folder"),
    ]);
    vi.spyOn(process, 'cwd').mockReturnValue('/');
    const root = await rule(join(dir, 'items.json'));
    expect([root.code, root.message]).toEqual([
      'POLICY_DENIED',
      expect.stringContaining('is outside the folders this server reads and writes in'),
    ]);
    expect(probe.started).toEqual([]);
  });

  it('sets, adds to, lists and clears rules, starting a capture where none runs', async () => {
    const call = callerOf(context());
    writeFileSync(join(dir, 'items.json'), '[]');
    const set = await call('capture_network', {
      action: 'mock',
      rules: ['api.test/items* body=@items.json', 'api.test/pay fail=timeout off'],
    });
    expect(set.text).toMatch(/^started a capture by the probe: dev\.app was restarted with it\n/);
    expect(probe.told?.rules).toMatchObject([
      { host: '^api\\.test$', path: '^/items.*$', status: 200, bodyFile: join(dir, 'items.json') },
      { fail: 'timeout', off: true },
    ]);
    const first = probe.told?.rules[0]?.id;
    probe.entries = [{ ...POST, how: 'mocked', rule: String(first) }];
    await call('capture_network', { action: 'mock', rules: ['*.test/new status=204'], add: true });
    expect(probe.started).toHaveLength(1);
    const listed = await call('capture_network', { action: 'mock' });
    // each by its id, which the probe counts what it took by
    const items = ruleId('api.test/items* body=@items.json');
    const pay = ruleId('api.test/pay fail=timeout');
    const added = ruleId('*.test/new status=204');
    expect(items).toBe(first);
    expect(listed.text).toBe(
      [
        `rule ${items}: "api.test/items*" body=@items.json (1 taken)`,
        `rule ${pay} (off): "api.test/pay" fail=timeout off (0 taken)`,
        `rule ${added}: "*.test/new" status=204 (0 taken)`,
      ].join('\n'),
    );
    expect(listed.data.rules?.map((r) => r.id)).toEqual([items, pay, added]);
    expect((await call('capture_network', { action: 'read' })).text).toMatch(
      /\napi\.test:\n {2}0 POST \/login\?token 200 85 ms 31 B \[mocked\]\nrule \w{6}: .*\nrule \w{6} \(off\): .*\nrule \w{6}: /,
    );
    await call('capture_network', { action: 'mock', rules: [] });
    expect(probe.told?.rules).toEqual([]);
    expect((await call('capture_network', { action: 'mock' })).text).toBe('no rule is set');
    // a file outside the server's folder, one that is not there, and what is no rule: nothing is told
    const told = probe.controls.length;
    const rule = (line: string) =>
      refusal(call('capture_network', { action: 'mock', rules: [line] }));
    expect((await rule('a.test body=@/etc/hosts')).code).toBe('POLICY_DENIED');
    expect((await rule('a.test body=@none.json')).code).toBe('NOT_FOUND');
    expect((await rule('a.test')).message).toMatch(/^not a rule: a\.test: say what it does/);
    expect(probe.controls).toHaveLength(told);
    // the probe fails a request each way the proxy does: each word is told to it as written
    await call('capture_network', {
      action: 'mock',
      rules: ['a.test fail=dns', 'b.test fail=tls', 'c.test fail=stall', 'd.test fail=cut'],
    });
    expect(probe.controls.at(-1)?.rules.map((r) => r.fail)).toEqual(['dns', 'tls', 'stall', 'cut']);
  });

  it('sends requests only to this Mac or its own network, unless the person listed the host', async () => {
    const call = callerOf(context());
    const to = (host: string) =>
      call('capture_network', { action: 'mock', rules: [`api.test to=${host}`] });
    for (const near of [
      'localhost:8080',
      '127.0.0.1:9',
      '10.0.0.5',
      '192.168.1.20:3000',
      '172.20.1.1',
      'mac.local',
    ])
      await to(near);
    expect(probe.told?.rules[0]?.to).toEqual({ host: 'mac.local' });
    for (const far of ['evil.example', '172.32.0.1', '8.8.8.8', 'http://localhost.evil.example']) {
      const e = await refusal(to(far));
      expect(e.code).toBe('POLICY_DENIED');
      expect(e.message).toMatch(/a rule sends requests only to this Mac or its own network/);
      expect(e.hint).toMatch(/--allow-urls/);
    }
    // nothing of a refused list was told
    expect(probe.told?.rules[0]?.to).toEqual({ host: 'mac.local' });
    const listed = callerOf(
      new ServerContext(
        { ...DEFAULT_POLICY, urls: /^https:\/\/staging\.example\.com/ },
        [provider()],
        {
          app: 'dev.app',
        },
      ),
    );
    await listed('capture_network', { action: 'mock', rules: ['api.test to=staging.example.com'] });
    expect(probe.told?.rules[0]?.to).toEqual({ host: 'staging.example.com' });
  });

  it('says of rules and of a throttle what the probe reaches on the device it is on', async () => {
    const said = async (platform: 'android' | 'ios') => {
      Object.assign(device, { platform });
      const call = callerOf(context());
      const rules = await call('capture_network', { action: 'mock', rules: ['a.test status=500'] });
      const slow = await call('capture_network', { action: 'throttle', throttle: 'slow' });
      await call('capture_network', { action: 'stop' });
      return [rules, slow].map((r) => /^(?:rules set|throttle slow): for (.*)$/m.exec(r.text)?.[1]);
    };
    const android =
      "only this app's requests by HttpURLConnection and OkHttp, which ask the system for a proxy: other apps are not touched; ended by appdyno capture-network stop";
    expect(await said('android')).toEqual([android, android]);
    const ios =
      "only the app's URLSession requests: the system still reads the Mac's network as it is; ended by appdyno capture-network stop";
    expect(await said('ios')).toEqual([ios, ios]);
  });

  it('slows by a name, a number or its parts, and stop ends it', async () => {
    const call = callerOf(context());
    const slow = await call('capture_network', { action: 'throttle', throttle: 'slow' });
    expect(slow.text).toMatch(/throttle slow: for only this app's requests/);
    expect(probe.told?.throttle).toEqual({ delayMs: [40, 100], down: 29_600, up: 14_800, loss: 0 });
    await call('capture_network', {
      action: 'throttle',
      throttle: 'delayMs=300 down=50000 loss=5',
    });
    expect(probe.told?.throttle).toEqual({ delayMs: [300, 300], down: 50_000, up: 0, loss: 5 });
    expect((await call('capture_network', { action: 'throttle' })).data.throttle).toBe(
      'delayMs=300 down=50000 loss=5',
    );
    await call('capture_network', { action: 'throttle', throttle: 'full' });
    expect(probe.told?.throttle).toBeUndefined();
    expect(throttleOf('30000')).toEqual({ delayMs: [0, 0], down: 30_000, up: 0, loss: 0 });
    expect(throttleOf('lte')?.down).toBe(21_625_000);
    expect(throttleOf('3g')).toEqual(throttleOf('umts'));
    expect(throttleOf('offline')).toEqual({ delayMs: [0, 0], down: 0, up: 0, loss: 100 });
    for (const wrong of ['warp', 'loss=101', 'down=', 'delayMs=-1'])
      expect(() => throttleOf(wrong)).toThrow(/throttle is full, slow, gsm/);
    await call('capture_network', { action: 'stop' });
    expect(probe.stopped).toBe(1);
    expect(captures.read(device.serial)).toBeUndefined();
  });

  it('refuses rules and a throttle on a device with no probe, saying what it has', async () => {
    Object.assign(device, { network: undefined });
    const call = callerOf(context());
    const e = await refusal(call('capture_network', { action: 'throttle', throttle: 'slow' }));
    expect(e.code).toBe('UNSUPPORTED');
    expect(e.hint).toMatch(/an Android device is slowed by set_device network/);
  });

  const flowFile = (body: string) => at.flowFile(body);

  it('holds a mock step’s rule while its file runs, a file found from the flow’s folder, and takes it out after', async () => {
    const ctx = context();
    const call = callerOf(ctx);
    await call('capture_network', { action: 'mock', rules: ['api.test/mine status=500'] });
    const file = flowFile('mock api.test/items body=@items.json\nmock api.test/pay fail=offline');
    writeFileSync(join(dir, 'flows', 'items.json'), '[]');
    const during: number[] = [];
    probe.control = (_, c) => {
      probe.controls.push(c);
      during.push(c.rules.length);
    };
    expect((await flowsFor(ctx).replay(file)).passed).toBe(true);
    // one more with each step, then back to the one that was there
    expect(during).toEqual([2, 3, 1]);
    expect(probe.controls.at(-2)?.rules[1]?.bodyFile).toBe(join(dir, 'flows', 'items.json'));
    expect(captures.read(device.serial)?.rules).toEqual(['"api.test/mine" status=500']);
  });

  it('takes a mock step’s rule out when the flow fails', async () => {
    const ctx = context();
    const file = flowFile(
      'mock api.test/pay fail=offline\nassert text="never there" timeoutMs=100',
    );
    const r = await flowsFor(ctx).replay(file);
    expect(r.passed).toBe(false);
    expect(probe.told?.rules).toEqual([]);
    expect(captures.read(device.serial)?.rules).toEqual([]);
  });

  it('fails a run whose mock rules could not be taken out, though its steps passed', async () => {
    const ctx = context();
    const file = flowFile('mock api.test/pay fail=offline');
    let told = 0;
    probe.control = (_, c) => {
      if (++told > 1) throw new Error('EACCES: control.json');
      probe.controls.push(c);
    };
    const r = await flowsFor(ctx).replay(file);
    expect(r.passed).toBe(true);
    expect(r.cleanup).toEqual([
      'take out its mock rules failed: the probe still answers by the rules it had: EACCES: control.json',
    ]);
    told = 0;
    const e = await refusal(callerOf(ctx)('run_flow', { action: 'run', file }));
    expect(e.code).toBe('CHECK_FAILED');
    expect(e.message).toBe(
      'passed: 1 step\ntake out its mock rules failed: the probe still answers by the rules it had: EACCES: control.json',
    );
  });

  it('records each rule set as a mock step, a throttle as its own, and what has no step as unrecorded', async () => {
    const call = callerOf(context());
    const { text } = await recorded(call, async () => {
      await call('capture_network', { action: 'mock', rules: ['api.test/pay fail=offline'] });
      await call('capture_network', { action: 'mock' });
      await call('capture_network', { action: 'throttle', throttle: 'slow' });
      // a rule changed by its id has no step: a replay would add it beside the one it replaced
      const pay = ruleId('api.test/pay fail=offline');
      await call('capture_network', {
        action: 'mock',
        rule: pay,
        rules: ['api.test/pay fail=offline off'],
      });
    });
    expect(text).toContain('mock "api.test/pay" fail=offline\n');
    expect(text).toContain('network throttle slow\n');
    expect(text).toContain('unrecorded "capture_network mock rule"');
    expect(text.match(/^mock /gm)).toHaveLength(1);
  });

  it('changes, switches and takes out one rule by its id, the others left where they are', async () => {
    const call = callerOf(context());
    const mock = (args: Record<string, unknown>) =>
      call('capture_network', { action: 'mock', ...args });
    // with no capture there is no rule to name, and none is started to look for one
    expect(await refusal(mock({ rule: 'abcdef', rules: [] }))).toMatchObject({
      code: 'NOT_FOUND',
      message: 'no rule has that id: none is set',
    });
    expect(probe.started).toHaveLength(0);
    await mock({
      rules: ['a.test/one status=500', 'a.test/two fail=offline', 'a.test/three delayMs=300'],
    });
    const lines = () => captures.read(device.serial)?.rules;
    // in its place
    await mock({ rule: ruleId('a.test/two fail=offline'), rules: ['a.test/two status=404'] });
    expect(lines()).toEqual([
      '"a.test/one" status=500',
      '"a.test/two" status=404',
      '"a.test/three" delayMs=300',
    ]);
    // off is the same line with the word, by the same id
    const two = ruleId('a.test/two status=404');
    await mock({ rule: two, rules: ['a.test/two status=404 off'] });
    expect(probe.told?.rules[1]).toMatchObject({ id: two, off: true });
    // several take its place in their order, one of them there already moved among them
    const three = ruleId('a.test/three delayMs=300');
    await mock({
      rule: three,
      rules: ['a.test/one status=500', 'a.test/four status=204', 'a.test/three delayMs=300'],
    });
    expect(lines()).toEqual([
      '"a.test/two" status=404 off',
      '"a.test/one" status=500',
      '"a.test/four" status=204',
      '"a.test/three" delayMs=300',
    ]);
    await mock({ rule: ruleId('a.test/four status=204'), rules: [] });
    // one changed into another that is there already is that one, once
    await mock({ rule: three, rules: ['a.test/one status=500'] });
    expect(lines()).toEqual(['"a.test/two" status=404 off', '"a.test/one" status=500']);
    // and none takes it out
    await mock({ rule: two, rules: [] });
    expect(lines()).toEqual(['"a.test/one" status=500']);
    // one that is not there is refused with the ids there are, and nothing is told
    const told = probe.controls.length;
    expect(await refusal(mock({ rule: two, rules: ['a.test/two status=200'] }))).toMatchObject({
      code: 'NOT_FOUND',
      message: `no rule has that id: the rules are ${ruleId('a.test/one status=500')}`,
    });
    // it goes with mock and the rules that take its place, and nothing else that sets rules
    for (const args of [
      { action: 'mock', rule: two },
      { action: 'mock', rule: two, rules: [], add: true },
      { action: 'mock', rule: two, rules: [], from: '0' },
      { action: 'throttle', rule: two, throttle: '3g' },
    ])
      expect((await refusal(call('capture_network', args))).code).toBe('INVALID_ARGUMENT');
    expect(probe.controls).toHaveLength(told);
    expect(lines()).toEqual(['"a.test/one" status=500']);
  });
});
