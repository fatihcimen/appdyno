import type { InputEvent } from '@appdyno/core';
import { describe, expect, it, vi } from 'vitest';
import type { PhoneHid } from '../phone-hid.js';
import { openInput, PhoneInput } from '../phone-input.js';
import type { RemoteXpc } from '../remotexpc.js';
import { HID_INDIGO, HID_UNIVERSAL } from '../services.js';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A test's body on fake time, run on past the longest wait here. */
const fakeTimed = (body: () => Promise<void>) => async () => {
  vi.useFakeTimers();
  try {
    await Promise.all([body(), vi.advanceTimersByTimeAsync(700_000)]);
  } finally {
    vi.useRealTimers();
  }
};
const KEY = { kind: 'key', page: 7, usage: 4, state: 1 } as const;
const DOWN = { kind: 'touch', p: 0, x: 0, y: 0 } as const;

/** Input whose services take `startMs` to start; what went to the phone, by which opening and how long after it began. */
function input(startMs = 0) {
  const sent: { by: number; after: number; e: InputEvent; turns: number; display: number }[] = [];
  const closed: number[] = [];
  const ended = new Set<number>();
  let opened = 0;
  const open = vi.fn(async () => {
    const by = ++opened;
    const at = Date.now();
    if (startMs) await pause(startMs);
    const hid = {
      turns: 0,
      display: 1,
      send(e: InputEvent) {
        sent.push({ by, after: Date.now() - at, e, turns: this.turns, display: this.display });
        return Promise.resolve();
      },
    };
    return {
      hid: hid as unknown as PhoneHid,
      ended: () => ended.has(by),
      close: () => closed.push(by),
    };
  });
  return { on: new PhoneInput(open), open, sent, closed, ended };
}

/** A flick of 100 ms, its events handed over as a window does: each at its time, none waited for. */
async function flick(on: PhoneInput) {
  void on.send({ kind: 'touch', p: 0, x: 0.5, y: 0.8 });
  await pause(50);
  void on.send({ kind: 'touch', p: 1, x: 0.5, y: 0.5 });
  await pause(50);
  void on.send({ kind: 'touch', p: 2, x: 0.5, y: 0.2 });
}

describe("a person's input to an iPhone", () => {
  it(
    'goes at once where its services were opened ahead, however long before',
    fakeTimed(async () => {
      const { on, open, sent } = input(2_000);
      void on.ready();
      await pause(600_000);
      await flick(on);
      await pause(1);
      expect(sent.map((s) => s.after)).toEqual([600_000, 600_050, 600_100]);
      expect(open).toHaveBeenCalledTimes(1);
    }),
  );

  it(
    'waits for a service the phone still starts, and goes at its own pace then, as a flick sent in one go is a jump',
    fakeTimed(async () => {
      const { on, sent } = input(2_000);
      await flick(on);
      // the next flick 300 ms after this one, both before the service is there
      await pause(300);
      await flick(on);
      await pause(3_000);
      expect(sent.map((s) => s.after)).toEqual([2_000, 2_050, 2_100, 2_400, 2_450, 2_500]);
    }),
  );

  it(
    'holds a finger as long as the person did, though it went late',
    fakeTimed(async () => {
      const { on, sent } = input(1_000);
      void on.send(DOWN);
      await pause(1_500);
      void on.send({ ...DOWN, p: 2 });
      await pause(3_000);
      expect(sent.map((s) => s.after)).toEqual([1_000, 2_500]);
      // and is late no more with the next
      void on.send(DOWN);
      await pause(1);
      expect(sent.at(-1)?.after).toBe(4_500);
    }),
  );

  it('opens anew where the phone ended them, or did not open them', async () => {
    const { on, open, sent, closed, ended } = input();
    open.mockRejectedValueOnce(new Error('the phone lists no input service'));
    await expect(on.send(KEY)).rejects.toThrow('no input service');
    await on.send(KEY);
    ended.add(1);
    await on.send(KEY);
    expect(sent.map((s) => s.by)).toEqual([1, 2]);
    expect(closed).toEqual([1]);
    on.close();
    await vi.waitFor(() => expect(closed).toEqual([1, 2]));
  });

  it('keeps the order of what comes, and sends a finger as the phone stands by then', async () => {
    const { on, sent } = input();
    on.stands(1, 1);
    await Promise.all([on.send(DOWN), on.send({ ...DOWN, p: 2 }), on.send(KEY)]);
    expect(sent.map((s) => s.e.kind)).toEqual(['touch', 'touch', 'key']);
    expect(sent[0]).toMatchObject({ turns: 1, display: 1 });
    on.stands(3, 2);
    await on.send(DOWN);
    expect(sent.at(-1)).toMatchObject({ by: 1, turns: 3, display: 2 });
  });
});

describe("the phone's input services", () => {
  const PORTS = { [HID_INDIGO]: 3, [HID_UNIVERSAL]: 4 };
  /** A connection to each port, whose service answers as told. */
  function services(answered: () => Promise<void>) {
    const closed: number[] = [];
    const over = new Set<number>();
    const connect = (port: number) =>
      Promise.resolve({
        answered,
        get over() {
          return over.has(port);
        },
        close: () => closed.push(port),
      } as unknown as RemoteXpc);
    return { connect, closed, over };
  }

  it('are open once both have answered', async () => {
    const answers: (() => void)[] = [];
    const s = services(() => new Promise((resolve) => answers.push(resolve)));
    let open = false;
    const opening = openInput(s.connect, PORTS).finally(() => (open = true));
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[0]?.();
    await pause(10);
    expect(open).toBe(false);
    answers[1]?.();
    expect((await opening).ended()).toBe(false);
  });

  it('are closed again where one does not answer, and named where the phone lists none', async () => {
    const s = services(() => Promise.reject(new Error('no word')));
    await expect(openInput(s.connect, PORTS)).rejects.toThrow('no word');
    expect(s.closed.sort()).toEqual([3, 4]);
    await expect(openInput(s.connect, {})).rejects.toThrow('no input service');
  });

  it('say the end of either', async () => {
    const s = services(() => Promise.resolve());
    const open = await openInput(s.connect, PORTS);
    expect(open.ended()).toBe(false);
    s.over.add(3);
    expect(open.ended()).toBe(true);
    open.close();
    expect(s.closed.sort()).toEqual([3, 4]);
  });
});
