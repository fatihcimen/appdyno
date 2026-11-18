import { inCall, must, type NetworkMessage, type NetworkSource } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { checkedOps } from '@appdyno/testing/calls.js';
import { captures } from '../src/network-capture.js';
import { DEFAULT_POLICY, ServerContext, WINDOW } from '../src/index.js';

/** A capture by the probe that holds one WebSocket, open, with these messages kept. */
function socketCapture(messages: NetworkMessage[]) {
  const device = new FakeDevice('emulator-5990');
  const socket = {
    id: 0,
    method: 'GET',
    url: 'ws://live.test/s',
    kind: 'ws' as const,
    inFlight: true,
    ms: 10,
    messages: { in: messages.length - 1, out: 1 },
  };
  const network: NetworkSource = {
    paths: () => Promise.resolve([{ via: 'probe', sees: 'the requests' }]),
    start: (via) => Promise.resolve({ via }),
    read: () => Promise.resolve({ entries: [socket] }),
    stop: () => Promise.resolve({ entries: [socket] }),
    detail: () => Promise.resolve({ requestHeaders: {}, responseHeaders: {}, messages }),
  };
  Object.assign(device, { network });
  const ctx = new ServerContext(
    { ...DEFAULT_POLICY, secrets: ['s3cr3t'] },
    [
      {
        list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
        handles: () => true,
        open: () => device,
      },
    ],
    { device: device.serial },
  );
  captures.write(device.serial, {
    via: 'probe',
    since: Date.now(),
    handle: { via: 'probe' },
    bodies: true,
  });
  const op = must(checkedOps(ctx).capture_network, 'the op');
  return (args: Record<string, unknown>) => op.handler(args);
}

describe("a socket's messages read by its id", () => {
  const long = `pass s3cr3t ${'x'.repeat(5_000)}`;
  const read = socketCapture([
    { at: '2026-11-18T10:00:00.100Z', dir: 'out', type: 'text', bytes: 5, text: 'hello' },
    { at: '2026-11-18T10:00:00.200Z', dir: 'in', type: 'binary', bytes: 3 },
    { at: '2026-11-18T10:00:00.300Z', dir: 'in', type: 'text', bytes: long.length, text: long },
  ]);

  it("give an agent its lines alone, and a person's window the same messages in their parts", async () => {
    const agent = await read({ action: 'read', id: 0, contains: 'pass' });
    expect(agent.data).not.toHaveProperty('messages');
    expect(agent.data).not.toHaveProperty('matched');
    const window = await inCall({ client: WINDOW }, () =>
      read({ action: 'read', id: 0, contains: 'pass', limit: 200 }),
    );
    // the same words take the same messages, cleaned alike, and the agent's text is its own as it was
    expect(window.blocks).toEqual(agent.blocks);
    expect(window.data).toMatchObject({
      matched: 1,
      kept: 3,
      messages: [{ at: '2026-11-18T10:00:00.300Z', dir: 'in', type: 'text', bytes: long.length }],
    });
    const text = String((window.data as { messages: { text: string }[] }).messages[0]?.text);
    expect(text).toHaveLength(4_000);
    expect(text).not.toContain('s3cr3t');
    const all = await inCall({ client: WINDOW }, () => read({ action: 'read', id: 0 }));
    expect(all.data).toMatchObject({ matched: 3, kept: 3 });
    expect((all.data as { messages: NetworkMessage[] }).messages.map((m) => m.type)).toEqual([
      'text',
      'binary',
      'text',
    ]);
  });
});
