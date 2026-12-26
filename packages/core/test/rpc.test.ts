import { describe, expect, it } from 'vitest';
import { DeviceError } from '@appdyno/protocol';
import { inCall } from '../src/call.js';
import { HELLO, TOKEN, fakeAgent, wireTree } from '@appdyno/testing/fake-agent.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';

describe('rpc client', () => {
  it('validates results and passes the deadline to the agent', async () => {
    const { rpc, seen } = fakeAgent({ 'tree.get': () => ({ result: wireTree([{ t: 'x' }]) }) });
    expect(
      (await rpc.call('hello', { token: TOKEN, protocol: 2 }, { timeoutMs: 1000 })).result,
    ).toEqual(HELLO);
    const { result } = await rpc.call('tree.get', {}, { timeoutMs: 2500 });
    expect(result.nodes).toHaveLength(2);
    expect(seen[1]).toEqual({
      method: 'tree.get',
      params: { maxDepth: 128, maxNodes: 5_000, _deadlineMs: 2500 },
    });
  });

  it('sends what the schema makes of the params: its defaults, and no word it does not know', async () => {
    const { rpc, seen } = fakeAgent({
      'text.set': () => ({ result: { mode: 'keys', focusMs: 1 } }),
    });
    const text = { text: 'a', extra: 1 } as Parameters<typeof rpc.call<'text.set'>>[1];
    await rpc.call('text.set', text, { timeoutMs: 1000 });
    expect(seen[0]?.params).toEqual({
      text: 'a',
      replace: false,
      submit: false,
      focusTimeoutMs: 5_000,
      read: 'none',
      _deadlineMs: 1000,
    });
  });

  it('refuses params the protocol does not allow, before anything is sent', async () => {
    const { rpc, seen } = fakeAgent();
    await expect(
      rpc.call('wait', { timeoutMs: 60_001 }, { timeoutMs: 1000 }),
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(seen).toEqual([]);
  });

  it('returns a typed error with its code and hint', async () => {
    const { rpc } = fakeAgent({ 'text.set': () => ({ error: 'NO_FOCUS', message: 'no field' }) });
    const e = await rpc
      .call('text.set', { text: 'a' }, { timeoutMs: 1000 })
      .catch((x: unknown) => x);
    expect(e).toBeInstanceOf(DeviceError);
    expect((e as DeviceError).code).toBe('NO_FOCUS');
    expect((e as DeviceError).retryable).toBe(false);
  });

  it('refuses a result that does not match the protocol', async () => {
    const { rpc } = fakeAgent({ 'tree.get': () => ({ result: { nodes: 'nope' } }) });
    await expect(rpc.call('tree.get', {}, { timeoutMs: 1000 })).rejects.toMatchObject({
      code: 'INTERNAL',
    });
  });

  it(
    'times out a call the agent never answers and asks it to cancel',
    fakeTimed(async () => {
      const { rpc, seen } = fakeAgent({ 'tree.get': () => new Promise(() => undefined) });
      const t = Date.now();
      await expect(rpc.call('tree.get', {}, { timeoutMs: 50 })).rejects.toMatchObject({
        code: 'TIMEOUT',
      });
      expect(Date.now() - t).toBeGreaterThanOrEqual(50);
      expect(seen.at(-1)?.method).toBe('cancel');
    }),
    5_000,
  );

  describe('past its time', () => {
    const after = (ms: number, reply: { result: unknown }) =>
      new Promise<typeof reply>((r) => setTimeout(() => r(reply), ms));
    const never = () => new Promise<never>(() => undefined);
    const pong = () => ({ result: { uptimeMs: 1, atMs: 1 } });

    it(
      'waits its late time for an agent that answers a ping, which is told the whole deadline',
      fakeTimed(async () => {
        const { rpc, seen } = fakeAgent({
          'tree.get': () => after(2_500, { result: wireTree([]) }),
          ping: pong,
        });
        const { result } = await rpc.call('tree.get', {}, { timeoutMs: 50, lateMs: 5_000 });
        expect(result.nodes).toHaveLength(1);
        expect(seen.map((s) => s.method)).toEqual(['tree.get', 'ping']);
        expect(seen[0]?.params._deadlineMs).toBe(5_050);
      }),
    );

    it(
      'gives up at its own time on an agent that answers no ping',
      fakeTimed(async () => {
        const { rpc } = fakeAgent({ 'tree.get': never, ping: never });
        const t = Date.now();
        await expect(
          rpc.call('tree.get', {}, { timeoutMs: 50, lateMs: 60_000 }),
        ).rejects.toMatchObject({
          code: 'TIMEOUT',
          message: 'tree.get did not answer within 50 ms',
        });
        expect(Date.now() - t).toBeLessThan(10_000);
      }),
    );

    it(
      'gives up at its own time on an agent that takes no ping, as one in this process refuses it at once',
      fakeTimed(async () => {
        const { rpc, seen } = fakeAgent({
          'tree.get': never,
          ping: () => ({ error: 'UNSUPPORTED', message: 'ping needs the signed runner' }),
        });
        await expect(
          rpc.call('tree.get', {}, { timeoutMs: 50, lateMs: 60_000 }),
        ).rejects.toMatchObject({
          code: 'TIMEOUT',
          message: 'tree.get did not answer within 50 ms',
        });
        // it was asked, and its refusal is what gave the call up
        expect(seen.map((s) => s.method).slice(0, 2)).toEqual(['tree.get', 'ping']);
      }),
    );

    it(
      'gives up at the end of its late time too, and asks the agent to cancel',
      fakeTimed(async () => {
        const { rpc, seen } = fakeAgent({ 'tree.get': never, ping: pong });
        await expect(
          rpc.call('tree.get', {}, { timeoutMs: 50, lateMs: 2_000 }),
        ).rejects.toMatchObject({
          code: 'TIMEOUT',
          message: 'tree.get did not answer within 2050 ms',
        });
        expect(seen.at(-1)).toEqual({ method: 'cancel', params: { id: 1 } });
      }),
    );
  });

  it(
    'leaves nothing on the signal of a call that timed out: a cancel later sends no second word',
    fakeTimed(async () => {
      const { rpc, seen } = fakeAgent({ 'tree.get': () => new Promise(() => undefined) });
      const abort = new AbortController();
      await expect(
        inCall({ signal: abort.signal }, () => rpc.call('tree.get', {}, { timeoutMs: 20 })),
      ).rejects.toMatchObject({ code: 'TIMEOUT' });
      const sent = seen.length;
      abort.abort();
      await new Promise((r) => setTimeout(r, 10));
      expect(seen).toHaveLength(sent);
    }),
    5_000,
  );

  it('gives up a call when the client cancels, and tells the agent', async () => {
    const { rpc, seen } = fakeAgent({ 'tree.get': () => new Promise(() => undefined) });
    const abort = new AbortController();
    const call = inCall({ signal: abort.signal }, () =>
      rpc.call('tree.get', {}, { timeoutMs: 60_000 }),
    );
    setTimeout(() => abort.abort(), 10);
    await expect(call).rejects.toMatchObject({ code: 'CANCELLED' });
    await new Promise((r) => setTimeout(r, 10));
    expect(seen.at(-1)?.method).toBe('cancel');
    await expect(
      inCall({ signal: abort.signal }, () => rpc.call('tree.get', {}, { timeoutMs: 1000 })),
    ).rejects.toMatchObject({ code: 'CANCELLED' });
  }, 5_000);

  it('fails every pending call when the stream ends, and later calls at once', async () => {
    const { rpc, agent } = fakeAgent({ 'tree.get': () => new Promise(() => undefined) });
    const pending = rpc.call('tree.get', {}, { timeoutMs: 5_000 });
    agent.destroy();
    await expect(pending).rejects.toMatchObject({ code: 'AGENT_UNAVAILABLE' });
    await expect(rpc.call('ping', {}, { timeoutMs: 100 })).rejects.toMatchObject({
      code: 'AGENT_UNAVAILABLE',
    });
  });

  it('delivers a binary attachment with its response', async () => {
    const png = Buffer.from([137, 80, 78, 71]);
    const { rpc } = fakeAgent({
      screenshot: () => ({ result: { w: 1, h: 1, format: 'png', bytes: 4 }, binary: png }),
    });
    const r = await rpc.call('screenshot', { format: 'png' }, { timeoutMs: 1000 });
    expect(r.binary).toEqual(png);
  });
});
