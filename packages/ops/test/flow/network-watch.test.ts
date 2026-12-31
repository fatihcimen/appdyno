import type { NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { captures } from '../../src/network-capture.js';
import { NOT_TRUSTED } from '../../src/proxy/tunnel.js';
import { probeSetup } from './fake-probe.js';
import { callerOf, flowsFor } from './harness.js';

/** A request that ends in five seconds: after whatever action comes next began, and still in its time. */
const later = (over: Partial<NetworkEntry> = {}): NetworkEntry => ({
  at: new Date(Date.now() + 5_000).toISOString(),
  method: 'POST',
  url: 'https://api.test/v1/pay?card=4111',
  status: 500,
  ms: 85,
  ...over,
});
const TAP = { selector: { text: 'Ana sayfa' } };

describe('a request that failed under an action', () => {
  const at = probeSetup();
  const { context, refusal, recorded } = at.helpers;

  it('is in the answer of the action, once, with what a rule made of it marked', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe' });
    // what ended before the first action is not its own
    at.probe.entries = [later({ at: new Date(Date.now() - 5_000).toISOString() })];
    expect((await call('tap_screen', TAP)).text).not.toMatch(/network:|requests:/);
    at.probe.entries.push(
      later(),
      later({ method: 'GET', url: 'https://api.test/me', status: 404 }),
      later({ status: 200 }),
      // one the app gave up, and one that ended with the app, are no failure of the network's: they are named last
      later({ status: 0, error: 'cancelled', code: -999 }),
      later({ status: 0, error: 'the app ended before it did' }),
      later({ status: 0, error: 'The request timed out.', code: -1001, how: 'failed' }),
    );
    const tap = await call('tap_screen', TAP);
    // the action's own, in the line that names what it began
    const line =
      'requests: ids 1–6; 4 problems: POST api.test/v1/pay 500 (id 1), GET api.test/me 404 (id 2), POST api.test/v1/pay failed: cancelled (id 4) and 1 more; 1 by a rule or the throttle: POST api.test/v1/pay failed: The request timed out. [failed by a rule] (id 6); POST /v1/pay ×5';
    expect(tap.text.split('\n').filter((l) => /^(network|requests):/.test(l))).toEqual([line]);
    expect(tap.data.warnings).toContain(line);
    // told once: the next action says nothing of them
    expect((await call('tap_screen', TAP)).text).not.toMatch(/network:|requests:/);
    // what began before this action and ended after the last answer says so, a line each; past three they are counted
    const before = { at: new Date(Date.now() - 1).toISOString() };
    at.probe.entries.push(
      later({ ...before, status: 0, error: 'cancelled', code: -999 }),
      ...[1, 2, 3, 4].map(() => later(before)),
      later(),
    );
    const many = (await call('tap_screen', TAP)).text
      .split('\n')
      .filter((l) => /^(network|requests):/.test(l));
    expect(many).toEqual([
      'requests: id 12; 1 problem: POST api.test/v1/pay 500 (id 12)',
      'network: POST api.test/v1/pay 500 (id 8, before this action)',
      'network: POST api.test/v1/pay 500 (id 9, before this action)',
      'network: POST api.test/v1/pay 500 (id 10, before this action)',
      'network: 1 more like these: appdyno capture-network read lists them first',
    ]);
  });

  it('says nothing with no capture by the probe, and nothing when the action began no request', async () => {
    const call = callerOf(context());
    expect((await call('tap_screen', TAP)).text).not.toMatch(/network:|requests:/);
    await call('capture_network', { action: 'start', via: 'probe' });
    at.probe.entries = [later({ status: 200, at: new Date(Date.now() - 5_000).toISOString() })];
    expect((await call('tap_screen', TAP)).text).not.toMatch(/network:|requests:/);
  });

  it('names no request this Mac sent again, and strict fails for no 5xx a hold was let go with', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe', strict: true });
    at.probe.entries = [];
    await call('tap_screen', TAP);
    at.probe.entries.push(
      later({ how: 'resent', again: 0 }),
      later({ how: 'held', held: 'let go with status changed', status: 503 }),
      // a web view's connection that refused appdyno's certificate, by the proxy beside the probe: it goes straight
      later({ method: 'CONNECT', url: 'https://web.test', status: 0, error: NOT_TRUSTED }),
    );
    const tap = await call('tap_screen', TAP);
    // the hold's is named, as a person or an agent made it so, and fails nothing
    expect(tap.text.split('\n').filter((l) => /^(network|requests):/.test(l))).toEqual([
      'requests: id 1; 1 problem: POST api.test/v1/pay 503 [held, let go with status changed] (id 1)',
    ]);
  });

  it('fails the action under strict, for a 5xx or a failure no rule made, and says what the action did', async () => {
    const call = callerOf(context());
    const on = await call('capture_network', { action: 'mock', strict: true });
    expect(on.text).toMatch(
      /^started a capture by the probe: dev\.app was restarted with it\nstrict on: /,
    );
    expect(on.text).toContain('\nstrict: on');
    expect(captures.read(at.device.serial)?.strict).toBe(true);
    // refused by the server, or failed by a rule of one's own: said, and no failure of the action
    at.probe.entries = [
      later({ status: 404 }),
      later({ how: 'mocked' }),
      later({ status: 0, error: 'offline', code: -1009, how: 'failed' }),
    ];
    expect((await call('tap_screen', TAP)).text).toContain(
      'requests: ids 0–2; 1 problem: POST api.test/v1/pay 404 (id 0); 2 by a rule or the throttle: POST api.test/v1/pay 500 [mocked] (id 1), POST',
    );
    at.probe.entries.push(later());
    const e = await refusal(call('tap_screen', TAP));
    expect(e.code).toBe('CHECK_FAILED');
    expect(e.message).toMatch(
      /^tapped .*"Ana sayfa"\nnetwork strict: POST api\.test\/v1\/pay 500 \(id 3\)$/,
    );
    expect(e.hint).toContain('capture_network mock strict: false ends this');
    at.probe.entries.push(later({ status: 0, error: 'The request timed out.', code: -1001 }));
    expect((await refusal(call('tap_screen', TAP))).message).toContain(
      'failed: The request timed out.',
    );
    const off = await call('capture_network', { action: 'mock', strict: false });
    expect(off.text).toBe('strict off\nno rule is set');
    at.probe.entries.push(later());
    expect((await call('tap_screen', TAP)).text).toContain(
      'requests: id 5; 1 problem: POST api.test/v1/pay 500 (id 5)',
    );
    // with a capture it starts, and nowhere it has no meaning
    await call('capture_network', { action: 'stop' });
    await call('capture_network', { action: 'start', via: 'probe', strict: true });
    expect(captures.read(at.device.serial)?.strict).toBe(true);
    expect((await refusal(call('capture_network', { action: 'read', strict: true }))).message).toBe(
      'strict goes with start, mock or throttle',
    );
  });

  it('fails a flow’s step under network strict, a step that only looks too, and puts strict back after', async () => {
    const ctx = context();
    const flows = flowsFor(ctx);
    // what fails comes once strict is set: the step's own answer and the look after it read the list first
    const afterStrict = () => {
      let reads = 0;
      at.probe.read = () =>
        Promise.resolve({
          entries: (++reads > 2 ? at.probe.entries : []).map((e, id) => ({ ...e, id })),
        });
    };
    afterStrict();
    const acts = at.flowFile('network strict\ntap text="Ana sayfa"');
    at.probe.entries = [later()];
    const r = await flows.replay(acts);
    expect(r.passed).toBe(false);
    expect(r.failure?.n).toBe(2);
    expect(r.failure?.message).toContain('network strict: POST api.test/v1/pay 500 (id 0)');
    expect(captures.read(at.device.serial)?.strict).toBeUndefined();
    at.probe.entries.push(later());
    afterStrict();
    const looks = await flows.replay(at.flowFile('network strict\nassert text="Ana sayfa"'));
    expect(looks.failure?.message).toBe('network strict: POST api.test/v1/pay 500 (id 1)');
    // a check the run makes itself, with no tool, is a step as any
    for (const [i, step] of ['wait 1', 'assert text="Ana sayfa" check=count min=1'].entries()) {
      at.probe.entries.push(later());
      afterStrict();
      const own = await flows.replay(at.flowFile(`network strict\n${step}`));
      expect([own.failure?.n, own.failure?.message]).toEqual([
        2,
        `network strict: POST api.test/v1/pay 500 (id ${i + 2})`,
      ]);
    }
    // with strict off the same request is a warning of its step, and the flow passes
    at.probe.entries.push(later());
    afterStrict();
    const lax = await flows.replay(at.flowFile('network strict off\nassert text="Ana sayfa"'));
    expect(lax.passed).toBe(true);
    expect(lax.steps[1]?.warnings).toEqual(['network: POST api.test/v1/pay 500 (id 4)']);
  });

  it('fails an action under strict when the capture cannot be read, and says so where strict is off', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'mock', strict: true });
    const { read } = at.probe;
    const unreadable = () => Promise.reject(new Error('EACCES: log.jsonl'));
    at.probe.read = unreadable;
    const e = await refusal(call('tap_screen', TAP));
    expect(e.code).toBe('CHECK_FAILED');
    expect(e.message).toMatch(
      /^tapped .*"Ana sayfa"\nnetwork strict: the capture could not be read: EACCES: log\.jsonl$/,
    );
    // in a flow, the step fails: never a pass
    const r = await flowsFor(context()).replay(at.flowFile('tap text="Ana sayfa"'));
    expect(r.passed).toBe(false);
    expect(r.failure?.message).toContain('network strict: the capture could not be read');
    at.probe.read = read;
    await call('capture_network', { action: 'mock', strict: false });
    at.probe.read = unreadable;
    expect((await call('tap_screen', TAP)).text).toContain(
      'network: the capture could not be read: EACCES: log.jsonl',
    );
  });

  it('refuses a run with request steps whose capture cannot be read as it begins', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe' });
    at.probe.entries = [later({ status: 200 })];
    at.probe.read = () => Promise.reject(new Error('EACCES: log.jsonl'));
    const e = await refusal(
      flowsFor(context()).replay(at.flowFile('request "/v1/pay" method=POST status=200')),
    );
    expect(e.code).toBe('CHECK_FAILED');
    expect(e.message).toContain("cannot tell this run's requests from earlier ones: EACCES");
  });

  it('records strict as a step, and reads only strict, on or off, after network', async () => {
    const call = callerOf(context());
    const { text } = await recorded(call, async () => {
      await call('capture_network', { action: 'mock', strict: true });
      await call('capture_network', { action: 'mock', strict: false });
    });
    expect(text).toContain('network strict\nnetwork strict off\n');
    const bad = await refusal(flowsFor(context()).replay(at.flowFile('network loud')));
    expect(bad.message).toContain(
      'network: strict, strict on, strict off, or throttle and its name',
    );
  });
});
