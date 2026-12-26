import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceState, InputEvent } from '@appdyno/core';
import { PhoneMirror } from '../src/mirror-phone.js';
import { MAIN_DISPLAY, PhoneDisplay } from '../src/phone-display.js';
import type { PhoneStreamEvent, PhoneStreamModule } from '../src/phone-stream-port.js';
import { displaysOf } from '../src/sim-fold.js';

/**
 * What `devicectl device info displays` answered for an iPhone Duo simulator, iOS 27.2, closed and open; a real Duo is
 * taken to answer alike, which no run on one has shown yet.
 */
const answer = (open: boolean) => ({
  info: { outcome: 'success', jsonVersion: 5 },
  result: {
    displays: [
      {
        active: !open,
        backlightState: open ? 'off' : 'activeOn',
        displayId: 1,
        name: 'LCD',
        nativeSize: [1398, 2034],
        pointScale: 3,
        primary: true,
        type: { integrated: {} },
      },
      {
        active: open,
        backlightState: open ? 'activeOn' : 'unknown',
        displayId: 3,
        name: 'LCD-1',
        nativeSize: [2007, 2853],
        pointScale: 3,
        primary: false,
        type: { integrated: {} },
      },
    ],
  },
});
/** A phone of one display, as any iPhone but the Duo. */
const ONE = {
  result: {
    displays: [
      {
        active: true,
        displayId: 1,
        nativeSize: [1179, 2556],
        pointScale: 3,
        primary: true,
        type: { integrated: {} },
      },
    ],
  },
};

let serial = 0;
const OPTIONS = { quality: 'auto' as const };

const handleOf = () => ({
  attach: vi.fn(),
  input: vi.fn<(e: InputEvent) => void>(),
  keyframe: vi.fn(),
  stop: vi.fn(() => Promise.resolve(true)),
});

/** A Duo, its hinge set by `open`, behind a stream module that keeps what each start asked for. */
function duo(open: boolean, answered: (open: boolean) => unknown = answer) {
  // each its own phone: what one learns of a phone's displays is kept for the process
  const udid = `00008160-${String(++serial).padStart(16, '0')}`;
  const pose = { open };
  const asked = vi.fn((_udid: string) => Promise.resolve(displaysOf(answered(pose.open))));
  const listeners: ((e: PhoneStreamEvent) => void)[] = [];
  const handles: ReturnType<typeof handleOf>[] = [];
  const start = vi.fn<PhoneStreamModule['start']>((_udid, _options, listener) => {
    listeners.push(listener);
    const handle = handleOf();
    handles.push(handle);
    return handle;
  });
  const module = {
    check: () => Promise.resolve({ ok: true }),
    onWifi: () => Promise.resolve(false),
    start,
  } as unknown as PhoneStreamModule;
  const mirror = new PhoneMirror(
    udid,
    () => Promise.resolve(module),
    () => Promise.resolve(),
    undefined,
    undefined,
    undefined,
    new PhoneDisplay(udid, asked),
  );
  const seen: DeviceState[] = [];
  mirror.watch((s) => seen.push(s));
  const displays = () => start.mock.calls.map(([, o]) => o.display);
  const say = (e: PhoneStreamEvent) => listeners.at(-1)?.(e);
  return { mirror, pose, asked, start, handles, seen, displays, say };
}

describe("a foldable phone's stream", () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout'] }));
  afterEach(() => void vi.useRealTimers());

  it('is of the display the phone shows: the inner one open, the cover closed', async () => {
    const open = duo(true);
    await open.mirror.open(OPTIONS);
    const closed = duo(false);
    await closed.mirror.open(OPTIONS);
    expect([open.displays(), closed.displays()]).toEqual([[3], [MAIN_DISPLAY]]);
  });

  it('is a new stream of the inner display when the phone opens under it, with no wait for a person', async () => {
    const d = duo(false);
    await d.mirror.open(OPTIONS);
    d.pose.open = true;
    // the cover goes dark under the stream: what the stream says of a screen gone off
    d.say({ kind: 'state', state: 'asleep' });
    await vi.waitFor(() => expect(d.seen).toEqual(['reopen']));
    // the session ends the stream and opens again, as it does on `reopen`
    await d.mirror.close();
    await expect(d.mirror.check()).resolves.toMatchObject({ ok: true });
    await d.mirror.open(OPTIONS);
    expect(d.displays()).toEqual([MAIN_DISPLAY, 3]);
    // and the cover again when it closes
    d.pose.open = false;
    d.say({ kind: 'state', state: 'asleep' });
    await vi.waitFor(() => expect(d.seen).toEqual(['reopen', 'reopen']));
  });

  it('is a dark screen where the display streamed is still the one shown, and a press lights it', async () => {
    const d = duo(true);
    await d.mirror.open(OPTIONS);
    d.say({ kind: 'state', state: 'asleep' });
    await vi.waitFor(() => expect(d.seen).toEqual(['asleep']));
    await expect(d.mirror.check()).resolves.toMatchObject({ ok: false, need: 'asleep' });
    await d.mirror.wake();
    expect(d.handles[0]?.input).toHaveBeenCalledWith({ kind: 'button', name: 'home' });
  });

  it('follows a phone opened while its window waits for the screen, by a look every few seconds', async () => {
    const d = duo(false);
    await d.mirror.open(OPTIONS);
    d.say({ kind: 'state', state: 'asleep' });
    await vi.waitFor(() => expect(d.seen).toEqual(['asleep']));
    d.pose.open = true;
    await vi.advanceTimersByTimeAsync(5_000);
    await vi.waitFor(() => expect(d.seen).toEqual(['asleep', 'reopen']));
    // and asks no more once the stream is lit, or gone
    const asked = d.asked.mock.calls.length;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(d.asked.mock.calls.length).toBe(asked);
  });

  it('takes Try Again on a phone opened under a dark stream as a new stream, and presses nothing', async () => {
    const d = duo(false);
    await d.mirror.open(OPTIONS);
    d.say({ kind: 'state', state: 'asleep' });
    await vi.waitFor(() => expect(d.seen).toEqual(['asleep']));
    d.pose.open = true;
    await d.mirror.wake();
    expect(d.seen).toEqual(['asleep', 'reopen']);
    expect(d.handles[0]?.input).not.toHaveBeenCalled();
  });

  it('asks a phone of one display once, and one that says nothing not again for a while', async () => {
    const one = duo(false, () => ONE);
    await one.mirror.open(OPTIONS);
    await one.mirror.close();
    await one.mirror.open(OPTIONS);
    one.say({ kind: 'state', state: 'asleep' });
    expect(one.seen).toEqual(['asleep']);
    await one.mirror.wake();
    expect(one.asked).toHaveBeenCalledTimes(1);
    expect(one.displays()).toEqual([MAIN_DISPLAY, MAIN_DISPLAY]);
    const silent = duo(false, () => ({}));
    await silent.mirror.open(OPTIONS);
    await silent.mirror.close();
    await silent.mirror.open(OPTIONS);
    expect(silent.asked).toHaveBeenCalledTimes(1);
    expect(silent.displays()).toEqual([MAIN_DISPLAY, MAIN_DISPLAY]);
  });
});
