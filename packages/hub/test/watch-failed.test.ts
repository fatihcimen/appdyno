import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Device, DeviceProvider, Mirror, ViewerLink, ViewerMessage } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { DeviceError } from '@appdyno/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runMirrors } from '../src/run-mirrors.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-watch-')));
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const PHONE = 'R58M';
const SIM = 'SIM-1';

/** A driver whose list a test sets: the serials it lists, or nothing it can say. */
function driver(handles: DeviceProvider['handles'], ...serials: string[]) {
  const state = { serials, down: false };
  const mirror = {
    check: () => Promise.resolve({ ok: true, routes: ['test'] }),
    open: () => new Promise(() => undefined),
    close: () => Promise.resolve(),
    watch: () => () => undefined,
  } as unknown as Mirror;
  const provider: DeviceProvider = {
    list: () =>
      state.down
        ? Promise.reject(new DeviceError('INTERNAL', 'it could not be listed'))
        : Promise.resolve(state.serials.map((serial) => ({ serial, state: 'up', ready: true }))),
    handles,
    open: (serial) =>
      ({
        serial,
        mirror,
        hardware: () => Promise.resolve({ platform: 'ios', controls: [] }),
        close: () => undefined,
      }) as unknown as Device,
  };
  return { state, provider };
}

/**
 * A watch of every device, with windows a test counts and closes as a person does. `androidDown`: adb cannot list from
 * the start.
 */
async function watching(androidDown = false) {
  // as the real ones stand: the first takes any serial, and the last that takes one has it
  const android = driver(() => true, PHONE);
  android.state.down = androidDown;
  const simulators = driver((serial) => serial.startsWith('SIM'), SIM);
  const opened: string[] = [];
  const closes = new Map<string, () => void>();
  const viewer = (serial: string) => (): Promise<ViewerLink> => {
    opened.push(serial);
    let said: (m: ViewerMessage) => void = () => undefined;
    let ended: (tail: string) => void = () => undefined;
    closes.set(serial, () => {
      said({ op: 'closed' });
      ended('');
    });
    return Promise.resolve({
      send: () => undefined,
      onMessage: (l) => (said = l),
      onExit: (l) => (ended = l),
      kill: () => ended(''),
    });
  };
  let end: () => void = () => undefined;
  const done = runMirrors(
    new ServerContext(DEFAULT_POLICY, [android.provider, simulators.provider]),
    {
      serials: [],
      all: true,
      watch: true,
      max: 8,
      options: { quality: 'auto' },
      headless: true,
      viewer,
      noInput: false,
      focus: false,
      inputOnClick: false,
      log: () => undefined,
      ends: new Promise<void>((r) => (end = r)),
    },
  );
  /** Long enough for the watch to look a few times. */
  const looks = () => vi.advanceTimersByTimeAsync(7_000);
  await looks();
  expect(opened.toSorted()).toEqual(androidDown ? [SIM] : [PHONE, SIM]);
  return {
    android: android.state,
    simulators: simulators.state,
    looks,
    close: (serial: string) => closes.get(serial)?.(),
    times: (serial: string) => opened.filter((s) => s === serial).length,
    end: async () => {
      end();
      await vi.advanceTimersByTimeAsync(7_000);
      await done;
    },
  };
}

describe('--all --watch, where one driver cannot list its devices', () => {
  it("opens another driver's device again, once, as it has gone and come back", async () => {
    const w = await watching();
    w.android.down = true;
    w.close(SIM);
    await w.looks();
    expect(w.times(SIM)).toBe(1);
    w.simulators.serials = [];
    await w.looks();
    w.simulators.serials = [SIM];
    await w.looks();
    await w.looks();
    expect(w.times(SIM)).toBe(2);
    await w.end();
  });

  it("opens the other driver's devices where one cannot list from the start, and its own once it can", async () => {
    const w = await watching(true);
    expect(w.times(PHONE)).toBe(0);
    w.android.down = false;
    await w.looks();
    expect(w.times(PHONE)).toBe(1);
    await w.end();
  });

  it('keeps a window a person closed closed while its driver cannot say, and once it can again', async () => {
    const w = await watching();
    w.close(PHONE);
    w.android.down = true;
    await w.looks();
    w.android.down = false;
    await w.looks();
    expect(w.times(PHONE)).toBe(1);
    // gone in truth, and back
    w.android.serials = [];
    await w.looks();
    w.android.serials = [PHONE];
    await w.looks();
    await w.looks();
    expect(w.times(PHONE)).toBe(2);
    await w.end();
  });
});
