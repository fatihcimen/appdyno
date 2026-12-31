import { inCall } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { WINDOW } from '../../src/context-options.js';
import { captures } from '../../src/network-capture.js';
import { ruleId } from '../../src/network-rules.js';
import { probeSetup } from './fake-probe.js';
import { callerOf, flowsFor } from './harness.js';

describe('who made what a capture holds, and what a window is told of the whole of it', () => {
  const at = probeSetup();
  const now = () => captures.read(at.device.serial);

  it('says who started the capture, who set its throttle, and who made each rule, for as long as each is the same', async () => {
    const call = callerOf(at.helpers.context());
    const as = <T>(client: string, work: () => Promise<T>) => inCall({ client }, work);
    await call('capture_network', { action: 'start', via: 'probe', app: 'dev.app' });
    expect(now()?.by).toBe('cli');
    await as('acme-agent', () =>
      call('capture_network', { action: 'mock', rules: ['a.test/x status=503'], add: true }),
    );
    await as('acme-agent', () => call('capture_network', { action: 'throttle', throttle: '3g' }));
    const theirs = ruleId('a.test/x status=503');
    // a person switches it off and adds one of their own: the first is still the client's, the speed too
    await as(WINDOW, () =>
      call('capture_network', { action: 'mock', rule: theirs, rules: ['a.test/x status=503 off'] }),
    );
    await as(WINDOW, () =>
      call('capture_network', { action: 'mock', rules: ['a.test/y fail=offline'], add: true }),
    );
    const mine = ruleId('a.test/y fail=offline');
    expect(now()).toMatchObject({
      throttleBy: 'acme-agent',
      rulesBy: { [theirs]: 'acme-agent', [mine]: WINDOW },
    });
    // one changed into another rule is the changer's; one taken out is no one's; a speed changed is its setter's
    await as(WINDOW, () =>
      call('capture_network', { action: 'mock', rule: theirs, rules: ['a.test/x status=500'] }),
    );
    await as(WINDOW, () => call('capture_network', { action: 'mock', rule: mine, rules: [] }));
    await as(WINDOW, () => call('capture_network', { action: 'throttle', throttle: 'edge' }));
    expect(now()).toMatchObject({
      throttleBy: WINDOW,
      rulesBy: { [ruleId('a.test/x status=500')]: WINDOW },
    });
    expect(Object.keys(now()?.rulesBy ?? {})).toHaveLength(1);
    await call('capture_network', { action: 'throttle', throttle: 'full' });
    expect(now()?.throttleBy).toBeUndefined();
  });

  it("says a flow's rule is its file's while the flow runs", async () => {
    const ctx = at.helpers.context();
    await callerOf(ctx)('capture_network', { action: 'start', via: 'probe', app: 'dev.app' });
    const seen: (Record<string, string> | undefined)[] = [];
    at.probe.control = (_, c) => {
      at.probe.controls.push(c);
      // told before it is written: what is written is what came before this change
      seen.push(now()?.rulesBy);
    };
    const file = at.flowFile('mock api.test/a status=500\nmock api.test/b status=501');
    await inCall({ client: 'acme-agent' }, () => flowsFor(ctx).replay(file));
    expect(seen[1]).toEqual({ [ruleId('api.test/a status=500')]: 'flow a.flow' });
  });

  it("counts the whole capture for a window, past the latest it lists, and grows no client's answer", async () => {
    const call = callerOf(at.helpers.context());
    await call('capture_network', { action: 'start', via: 'probe', app: 'dev.app' });
    at.probe.entries = Array.from({ length: 300 }, (_, i) => ({
      method: 'GET',
      url: i % 50 === 0 ? `https://b.test:8443/${i}` : `https://a.test/${i}`,
      status: i < 20 ? 500 : 200,
      ms: 1,
      ...(i === 1 && { how: 'mocked' }),
    }));
    const agent = await inCall({ client: 'acme-agent' }, () =>
      call('capture_network', { action: 'read' }),
    );
    expect(agent.data).not.toHaveProperty('counts');
    expect(agent.data).not.toHaveProperty('failing');
    const window = await inCall({ client: WINDOW }, () =>
      call('capture_network', { action: 'read', limit: 200 }),
    );
    expect(window.data.entries).toHaveLength(200);
    // a request a rule answered went as the rule said, and is not counted among what went wrong
    expect(window.data.counts).toEqual({
      total: 300,
      failed: 19,
      graphql: 0,
      hosts: { 'a.test': [294, 18], 'b.test:8443': [6, 1] },
      endpoints: {
        'GET a.test/{id}': [294, 18, 1, 1],
        'GET b.test:8443/{id}': [6, 1, 1, 1],
      },
    });
    expect(window.data.failing?.map((e) => e.id)).toEqual([
      0,
      ...Array.from({ length: 18 }, (_, i) => i + 2),
    ]);
    // from where a person cleared the list
    const after = await inCall({ client: WINDOW }, () =>
      call('capture_network', { action: 'read', after: 99 }),
    );
    expect(after.data.counts).toMatchObject({ total: 200, failed: 0 });
    // a read by a part of an address says how many it found of how many there are
    const sifted = (contains: string) =>
      call('capture_network', { action: 'read', contains, limit: 5 }).then(
        (r) => r.text.split('\n')[0],
      );
    expect(await sifted('none.test')).toMatch(/^0 of 0 that match, of 300 from probe since /);
    expect(await sifted('b.test')).toMatch(/^5 of 6 that match, of 300 from probe since /);
    expect(await sifted('test')).toMatch(/^5 of 300 from probe since /);
  });

  it('says what ended with a capture that held rules or a throttle, in its first line and not again, and nothing where it held neither', async () => {
    const call = callerOf(at.helpers.context());
    await call('capture_network', {
      action: 'mock',
      app: 'dev.app',
      rules: ['a.test/x status=503', 'a.test/y fail=offline off'],
    });
    await call('capture_network', { action: 'throttle', throttle: '3g' });
    const stopped = await call('capture_network', { action: 'stop' });
    expect(stopped.text.split('\n')[0]).toBe('stopped; 2 rules and the 3g throttle ended with it');
    expect(stopped.text).not.toMatch(/\n(rule \w+|throttle): /);
    await call('capture_network', { action: 'start', via: 'probe', app: 'dev.app' });
    const plain = await call('capture_network', { action: 'stop' });
    expect(plain.text).not.toMatch(/ended with it/);
  });
});
