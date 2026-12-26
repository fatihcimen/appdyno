import { describe, expect, it, vi } from 'vitest';
import { must } from '@appdyno/core';
import { XpcLine, type Message, type PairingLine } from '../pairing-line.js';
import { PairingChannel } from '../pairing.js';
import { TAG, tlv } from '../pairing-wire.js';
import { NoReply, RemoteXpc } from '../remotexpc.js';
import { PhoneRefusal } from '../tunnel.js';
import {
  decodeObject,
  encodeWrapper,
  WRAPPER_HEADER,
  XpcInt64,
  type XpcValue,
} from '../xpc-codec.js';
import { fakeConnection, framesOf, http2 } from './fake-connection.js';

/** A line with the phone's answers in turn and silence after, and how long each answer was waited for. */
const scripted = (...answers: Message[]) => {
  const waits: number[] = [];
  const line: PairingLine = {
    send: () => undefined,
    next: (ms) => {
      waits.push(ms);
      const answer = answers.shift();
      return answer ? Promise.resolve(answer) : Promise.reject(new NoReply(`no reply in ${ms} ms`));
    },
    close: () => undefined,
  };
  return { channel: new PairingChannel(line), waits };
};
const phoneEvent = (e: Message): Message => ({ message: { plain: { _0: { event: { _0: e } } } } });
const ASKS = phoneEvent({ awaitingUserConsent: {} });

describe('the phone asking a person', () => {
  it('a phone that asks no one is a refusal that says so, after a short wait and with no word to tap', async () => {
    const { channel, waits } = scripted();
    const asked = vi.fn();
    const failure = await channel.pair(asked).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(PhoneRefusal);
    expect(failure).toMatchObject({
      need: 'not-trusted',
      message: 'the phone did not ask anyone to trust this Mac',
      hint: 'Unlock the phone, keep it on its cable, and pair again.',
    });
    expect(asked).not.toHaveBeenCalled();
    expect(waits).toEqual([8_000]);
  });

  it('once it asks, the person is told once and given two minutes; silence then says the question is gone', async () => {
    const { channel, waits } = scripted(ASKS, ASKS);
    const asked = vi.fn();
    const failure = await channel.pair(asked).catch((e: unknown) => e);
    expect(asked).toHaveBeenCalledOnce();
    expect(waits).toEqual([8_000, 120_000, 120_000]);
    expect(failure).toMatchObject({
      need: 'not-trusted',
      message: "nobody answered the phone's question in 2 minutes, and it is gone now",
      hint: 'Pair again with the phone unlocked in your hand, then tap Trust and enter its passcode.',
    });
    expect(String(failure)).not.toContain('no reply');
  });

  it('a phone that will not start a pairing yet says how long to wait', async () => {
    const data = tlv([
      [TAG.state, Buffer.from([2])],
      [TAG.error, Buffer.from([3])],
      [TAG.retryDelay, Buffer.from([0x2c, 0x01])],
    ]);
    const { channel } = scripted(phoneEvent({ pairingData: { _0: { data } } }));
    const failure = await channel.pair(() => undefined).catch((e: unknown) => e);
    expect(failure).toMatchObject({
      need: 'not-trusted',
      message: 'the phone would not start a pairing (error 3)',
      hint: expect.stringMatching(/^Wait 300 s\. Pair again/) as unknown,
    });
  });

  it('a connection that ends is said as it ended, not as a person who did not answer', async () => {
    const line: PairingLine = {
      send: () => undefined,
      next: () => Promise.reject(new Error('the phone closed the pairing connection')),
      close: () => undefined,
    };
    await expect(new PairingChannel(line).pair(() => undefined)).rejects.toThrow(
      'the phone closed the pairing connection',
    );
  });
});

/**
 * By the cable, in the shape an iPhone on iOS 27 answered on a real cable: each message that wants a reply gets an empty
 * one on the reply channel, and the answer comes as a message of the phone's own, by its own number. Every value is made
 * up here.
 */
describe('a new pairing by the cable, as a phone answers it', () => {
  const fromPhone = (flags: number, id: number, stream: number, v?: unknown) => {
    const w = encodeWrapper(flags, v as XpcValue | undefined);
    w.writeBigUInt64LE(BigInt(id), 16);
    return http2(0, 0, stream, w);
  };
  const EMPTY_REPLY = fromPhone(0x20101, 1, 3);
  const envelope = (sequence: number, body: Message) => ({
    mangledTypeName: 'RemotePairingDevice.ControlChannelMessageEnvelope',
    value: {
      message: { plain: { _0: body } },
      sequenceNumber: new XpcInt64(sequence),
      originatedBy: 'device',
    },
  });
  const answer = (id: number, sequence: number, body: Message) =>
    Buffer.concat([EMPTY_REPLY, EMPTY_REPLY, fromPhone(0x101, id, 1, envelope(sequence, body))]);
  const OPENED = Buffer.concat([
    http2(4, 0, 0, Buffer.from('000300000064000400100000', 'hex')),
    http2(4, 1, 0),
    fromPhone(0x1, 0, 1, { ServiceVersion: new XpcInt64(2) }),
    fromPhone(0x201, 0, 1),
    fromPhone(0x400001, 0, 3),
  ]);
  const SHOOK = {
    response: {
      _1: {
        handshake: {
          _0: {
            minimumSupportedWireProtocolVersion: new XpcInt64(8),
            wireProtocolVersion: new XpcInt64(26),
            peerDeviceInfo: { identifier: 'PHONE-IDENTIFIER', udid: 'THE-UDID', name: 'A Phone' },
            deviceOptions: { allowsPairSetup: true, allowsPinlessPairing: true },
          },
        },
      },
      forRequestIdentifier: new XpcInt64(0),
    },
  };
  const VERIFY_M2 = {
    event: {
      _0: {
        pairingData: {
          _0: {
            kind: 'verifyManualPairing',
            startNewSession: false,
            data: tlv([
              [TAG.state, Buffer.from([2])],
              [TAG.publicKey, Buffer.alloc(32, 1)],
              [TAG.encrypted, Buffer.alloc(120, 2)],
            ]),
          },
        },
      },
    },
  };
  /** What this Mac sent, each by what it is. */
  const sentKinds = (written: Buffer[]) =>
    framesOf(written)
      .filter((f) => f.type === 0 && f.stream === 1 && f.payload.length > WRAPPER_HEADER)
      .map(
        (f) =>
          decodeObject(f.payload.subarray(WRAPPER_HEADER)) as {
            value?: { message: { plain: { _0: Record<string, { _0: Record<string, unknown> }> } } };
          },
      )
      .flatMap(({ value }) => (value ? [value.message.plain._0] : []))
      .map((body) => {
        if (body.request) return 'handshake';
        const event = must(body.event, 'an event')._0;
        const data = event.pairingData as { _0: { kind: string } } | undefined;
        return data ? data._0.kind : Object.keys(event).join();
      });

  it('says Tap Trust only once the phone asks, and after two minutes of no answer says what to do', async () => {
    vi.useFakeTimers();
    try {
      const { connection, written, feed } = fakeConnection();
      const channel = new PairingChannel(new XpcLine(RemoteXpc.start(connection)));
      feed(OPENED);
      const shaking = channel.handshake();
      feed(Buffer.concat([EMPTY_REPLY, fromPhone(0x101, 2, 1, envelope(0, SHOOK))]));
      expect(await shaking).toMatchObject({ udid: 'THE-UDID' });
      const verifying = channel.verify();
      feed(answer(4, 1, VERIFY_M2));
      expect(await verifying).toBe(false);

      const asked = vi.fn();
      let ended: unknown;
      void channel.pair(asked).catch((e: unknown) => (ended = e));
      await vi.advanceTimersByTimeAsync(1_000);
      expect(asked).not.toHaveBeenCalled();
      feed(answer(6, 2, { event: { _0: { awaitingUserConsent: {} } } }));
      await vi.advanceTimersByTimeAsync(0);
      expect(asked).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(119_000);
      expect(ended).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(ended).toBeInstanceOf(PhoneRefusal);
      expect(ended).toMatchObject({
        message: expect.stringContaining('nobody answered') as unknown,
      });
      expect(sentKinds(written)).toEqual([
        'handshake',
        'verifyManualPairing',
        'pairVerifyFailed',
        'setupManualPairing',
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('with no question from the phone, says so after a short wait', async () => {
    vi.useFakeTimers();
    try {
      const { connection, feed } = fakeConnection();
      const channel = new PairingChannel(new XpcLine(RemoteXpc.start(connection)));
      feed(OPENED);
      const asked = vi.fn();
      let ended: unknown;
      void channel.pair(asked).catch((e: unknown) => (ended = e));
      feed(Buffer.concat([EMPTY_REPLY, EMPTY_REPLY]));
      await vi.advanceTimersByTimeAsync(8_000);
      expect(asked).not.toHaveBeenCalled();
      expect(ended).toMatchObject({ message: 'the phone did not ask anyone to trust this Mac' });
    } finally {
      vi.useRealTimers();
    }
  });
});
