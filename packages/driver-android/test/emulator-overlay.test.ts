import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { overlaid } from '../src/emulator-overlay.js';

const line = (on: boolean, of = 'pixel_7') =>
  `[${on ? 'x' : ' '}] com.android.internal.emulation.${of}`;
/** What a guest says: its overlays, and the count its system keeps of changes to what an app draws with. */
const guest = (on: boolean, assets: number) =>
  `${line(false, 'pixel_7_pro')}\n    ${line(on)}\n  mGlobalConfiguration={1.0 420dpi winConfig={ mRotation=ROTATION_0} as.${assets} s.12 fontWeightAdjustment=0}`;

describe("the wait for the display's look an emulator gives a guest just made", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** How long it waited where the guest says each of these in turn, the last of them from then on. */
  const waited = async (says: (string | Error)[], profile?: string) => {
    const exec = vi.fn(() => {
      const now = says.length > 1 ? says.shift() : says[0];
      return now instanceof Error ? Promise.reject(now) : Promise.resolve(now ?? '');
    });
    const from = Date.now();
    const done = overlaid({ exec }, 'emulator-5554', profile).then(() => Date.now() - from);
    await vi.runAllTimersAsync();
    return { ms: await done, asked: exec.mock.calls.length };
  };

  it('ends once the look is on and the system has drawn its apps again for it', async () => {
    const says = [guest(false, 21), guest(false, 22), guest(true, 22), guest(true, 22)];
    const { ms, asked } = await waited([...says, guest(true, 23)], 'pixel_7');
    expect(asked).toBe(5);
    expect(ms).toBe(1_000);
  });

  it('is none for a guest that has it from an earlier start, after one question', async () => {
    expect(await waited([guest(true, 35)], 'pixel_7')).toEqual({ ms: 0, asked: 1 });
  });

  it.each([
    ['whose system has no look for its model', line(false, 'pixel_7_pro')],
    ['of a system that lists none', ''],
    ['that does not answer', new Error('device offline')],
  ])('is none for a guest %s', async (_, says) => {
    expect(await waited([says], 'pixel_7')).toEqual({ ms: 0, asked: 1 });
  });

  it('asks nothing where the model is not known', async () => {
    expect(await waited([guest(false, 1)])).toEqual({ ms: 0, asked: 0 });
  });

  it('ends at 12 s where the look never comes: the guest is up all the same', async () => {
    const { ms } = await waited([guest(false, 21)], 'pixel_7');
    expect(ms).toBe(12_000);
  });
});
