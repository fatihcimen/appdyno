import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IpStack } from '../ipstack.js';
import { RemoteXpc } from '../remotexpc.js';
import { screenNow, takeScreenshot, type ServiceList } from '../services.js';
import type { DecodedDict } from '../xpc-codec.js';

const CAPTURE = 'com.apple.coredevice.screencaptureservice';
const INFO = 'com.apple.coredevice.deviceinfo';
const IMAGE = Buffer.from('a picture');

const display = (uniqueId: string, active: boolean, type = 'integrated') => ({
  uniqueId,
  active,
  type: { [type]: {} },
});

/** A phone whose own list of its displays is `told`, and the ports of it that were closed again. */
function phone(told: DecodedDict | Error | undefined, onAsked: (input: unknown) => void = vi.fn()) {
  const closed: number[] = [];
  vi.spyOn(RemoteXpc, 'start').mockImplementation((connection) => {
    const port = connection as unknown as number;
    return {
      send: (message: { 'CoreDevice.input'?: unknown }) => {
        if (port === 1) onAsked(message['CoreDevice.input']);
      },
      next: () => {
        if (port === 1) return Promise.resolve({ 'CoreDevice.output': { image: IMAGE } });
        return told instanceof Error
          ? Promise.reject(told)
          : Promise.resolve({ 'CoreDevice.output': told });
      },
      close: () => closed.push(port),
    } as unknown as RemoteXpc;
  });
  const stack = { connect: (port: number) => Promise.resolve(port) } as unknown as IpStack;
  const services: ServiceList = {
    ports: { [CAPTURE]: 1, ...(told !== undefined && { [INFO]: 2 }) },
    properties: {},
    close: () => undefined,
  };
  return { stack, services, closed };
}

/** What the capture service was asked, of such a phone. */
async function askedOf(told: DecodedDict | Error | undefined) {
  let input: unknown;
  const { stack, services, closed } = phone(told, (asked) => (input = asked));
  await expect(takeScreenshot(stack, services)).resolves.toBe(IMAGE);
  expect(closed.sort()).toEqual(told === undefined ? [1] : [1, 2]);
  return input;
}

describe('which display a picture of a phone is of', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is the one a foldable shows, as its first is dark while it is open', async () => {
    const cover = 'the cover';
    const inner = 'the inner one';
    expect(await askedOf({ displays: [display(cover, false), display(inner, true)] })).toEqual({
      requestedFormat: 'png',
      displayUniqueID: inner,
    });
    expect(await askedOf({ displays: [display(cover, true), display(inner, false)] })).toEqual({
      requestedFormat: 'png',
      displayUniqueID: cover,
    });
  });

  it('is left to the phone where it has one of its own, shows none, or does not say', async () => {
    const plain = { requestedFormat: 'png' };
    expect(await askedOf({ displays: [display('one', true)] })).toEqual(plain);
    expect(
      await askedOf({ displays: [display('one', true), display('a cable', true, 'external')] }),
    ).toEqual(plain);
    expect(await askedOf({ displays: [display('a', false), display('b', false)] })).toEqual(plain);
    expect(await askedOf({})).toEqual(plain);
    expect(await askedOf(new Error('not implemented'))).toEqual(plain);
    expect(await askedOf(undefined)).toEqual(plain);
  });
});

describe("whether a phone's screen is dark, by its own word", () => {
  afterEach(() => vi.restoreAllMocks());

  const dark = async (told: DecodedDict | Error | undefined) => {
    const { stack, services } = phone(told);
    return (await screenNow(stack, services)).dark;
  };

  it('is where it is off, and where the lock screen is left on dimmed, with one display and with two', async () => {
    const displays = [display('one', true)];
    expect(await dark({ backlightState: 'activeOn', displays })).toBe(false);
    expect(await dark({ backlightState: 'inactiveOn', displays })).toBe(true);
    expect(await dark({ backlightState: 'off', displays })).toBe(true);
    expect(
      await dark({ backlightState: 'inactiveOn', displays: [...displays, display('b', false)] }),
    ).toBe(true);
  });

  it('is not said of a phone that does not say it, or says another word: its picture tells', async () => {
    expect(await dark({ displays: [display('one', true)] })).toBe(false);
    expect(await dark({ backlightState: 'activeDimmed' })).toBe(false);
    expect(await dark(new Error('not implemented'))).toBe(false);
    expect(await dark(undefined)).toBe(false);
  });
});
