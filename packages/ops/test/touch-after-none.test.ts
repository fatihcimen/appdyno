import { must, TRANSITION_MS, type DeviceProvider } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, ServerContext } from '../src/index.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { linkedClient } from '@appdyno/testing/calls.js';

/** When each touch reached the device, by the clock a wait runs on: the wall clock can be set while one runs. */
async function connect(platform: 'ios' | 'android' = 'ios') {
  const device = new FakeDevice();
  Object.defineProperty(device, 'platform', { value: platform });
  const at: number[] = [];
  const act = device.act.bind(device);
  Object.assign(device, {
    act: (...a: Parameters<FakeDevice['act']>) => (at.push(performance.now()), act(...a)),
  });
  const provider: DeviceProvider = {
    list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  };
  const client = await linkedClient(
    new ServerContext(DEFAULT_POLICY, [provider], {}),
    () => undefined,
  );
  /** A call that is refused fails here, by what it said: a touch it never made would read as one made at once. */
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args });
    expect(r.isError, JSON.stringify(r.content)).toBeFalsy();
  };
  return {
    call,
    at,
    gap: () => must(at.at(-1), 'the last touch') - must(at.at(-2), 'the touch before'),
  };
}

// the home screen's Form button, which opens another screen, and empty space below the buttons
const FORM = { x: 540, y: 350 };
const NOTHING = { x: 540, y: 2_300 };

describe('a touch after one that skipped its settle', () => {
  it('waits out the slide of a screen that touch brought, which no read shows', async () => {
    const { call, gap, at } = await connect();
    await call('read_screen');
    await call('tap_screen', { ...FORM, read: 'none' });
    await call('tap_screen', { ...NOTHING, read: 'none' });
    // when each touch reached the device, for a failure to be read by: seen once at 595 ms on a loaded Mac
    expect(at, 'two touches, one each').toHaveLength(2);
    expect(gap(), `touches at ${at.join(', ')}`).toBeGreaterThanOrEqual(TRANSITION_MS - 20);
  });

  it("is left to Android's agent, which waits for rest before each action", async () => {
    const { call, gap } = await connect('android');
    await call('read_screen');
    await call('tap_screen', { ...FORM, read: 'none' });
    await call('tap_screen', { ...NOTHING, read: 'none' });
    expect(gap()).toBeLessThan(TRANSITION_MS / 2);
  });

  it('goes at once where that touch changed nothing, and after a settled one', async () => {
    const { call, gap } = await connect();
    await call('read_screen');
    await call('tap_screen', { ...NOTHING, read: 'none' });
    await call('tap_screen', { ...NOTHING, read: 'none' });
    expect(gap()).toBeLessThan(TRANSITION_MS / 2);
    await call('tap_screen', FORM);
    await call('tap_screen', NOTHING);
    expect(gap()).toBeLessThan(TRANSITION_MS / 2);
  });
});
