import { must } from '@appdyno/core';
import { describe, expect, it, vi } from 'vitest';
import { PhoneHid, touchReport } from '../phone-hid.js';

describe('a finger, as a report', () => {
  it('holds its place as sixteen bits of the screen, kept within it', () => {
    const r = touchReport(0xc2, 0.5, 1.5, 0x123456789abcn);
    expect(r).toHaveLength(58);
    expect(r[0]).toBe(0x09);
    expect(r[3]).toBe(0xc2);
    expect(r.readUInt16LE(4)).toBe(32_768);
    expect(r.readUInt16LE(6)).toBe(65_535);
    expect(r.readUIntLE(44, 6)).toBe(0x123456789abc);
    expect(touchReport(2, -1, 0, 0n).readUInt16LE(4)).toBe(0);
  });

  it('a touch on a stood-up picture is turned back to where the phone has that point', async () => {
    const universal = { send: vi.fn() };
    const hid = new PhoneHid({ send: vi.fn() } as never, universal as never, () =>
      Promise.resolve(undefined),
    );
    hid.turns = 1;
    await hid.send({ kind: 'touch', p: 0, x: 0.25, y: 0.5 });
    const { _0: report } = (
      must(universal.send.mock.calls[0], 'a report')[0] as { payload: { send: { _0: Buffer } } }
    ).payload.send;
    expect(report.readUInt16LE(4)).toBe(32_768);
    expect(report.readUInt16LE(6)).toBe(16_384);
  });

  it("goes to the display streamed, as an iPhone Duo's inner one", async () => {
    const surfaceOf = async (display?: number) => {
      const universal = { send: vi.fn() };
      const hid = new PhoneHid({ send: vi.fn() } as never, universal as never);
      if (display) hid.display = display;
      await hid.send({ kind: 'touch', p: 0, x: 0.5, y: 0.5 });
      return (
        must(universal.send.mock.calls[0], 'a report')[0] as { payload: { send: { _1: bigint } } }
      ).payload.send._1;
    };
    expect([await surfaceOf(), await surfaceOf(1), await surfaceOf(2)]).toEqual([257n, 257n, 258n]);
  });

  it('a touch goes to one service, a button and a key to the other', async () => {
    const indigo = { send: vi.fn() };
    const universal = { send: vi.fn() };
    const hid = new PhoneHid(indigo as never, universal as never, () => Promise.resolve(undefined));
    await hid.send({ kind: 'touch', p: 0, x: 0.1, y: 0.2 });
    await hid.send({ kind: 'touch', p: 2, x: 0.1, y: 0.2 });
    const state = (c: unknown[]) =>
      (c[0] as { payload: { send: { _0: Buffer } } }).payload.send._0[3];
    expect(universal.send.mock.calls.map(state)).toEqual([0xc2, 0x02]);
    expect(indigo.send).not.toHaveBeenCalled();
    await hid.send({ kind: 'key', page: 7, usage: 4, state: 1 });
    expect(indigo.send.mock.calls[0]?.[0]).toMatchObject({
      messageType: 'IndigoButtonEvent',
      payload: { state: 1n, usagePage: 7n, usageCode: 4n },
    });
    indigo.send.mockClear();
    await hid.send({ kind: 'text', s: 'aB' });
    expect(indigo.send).toHaveBeenCalledTimes(6);
    // what was typed may be a secret: the words never hold it
    await expect(hid.send({ kind: 'text', s: 'ç' })).rejects.toThrow(/^[^ç]*US keyboard[^ç]*$/);
  });
});
