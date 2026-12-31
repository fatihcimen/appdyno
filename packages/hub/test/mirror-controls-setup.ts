import type { Device, InputEvent } from '@appdyno/core';
import { vi, type Mock } from 'vitest';
import { windowControls, type WindowSession } from '../src/controls.js';
import type { JourneyKept, MeasureWords } from '../src/measures.js';
import { DEFAULT_POLICY, type JourneyAnswer, type Policy } from '@appdyno/ops';

/** A gesture takes real time, and more of it on a loaded Mac: a test waits for its end, not for a guess at it. */
export const WAIT = { timeout: 10_000 };

/** The fake device's members, as the mocks they are. */
export const mocks = (d: Device) =>
  d as unknown as Record<'open' | 'setOrientation' | 'launch' | 'terminate', Mock>;

export function fixture(
  platform: 'ios' | 'android',
  device: Partial<Device> = {},
  streams = false,
  policy: Policy = DEFAULT_POLICY,
) {
  const sent: InputEvent[] = [];
  const told: Record<string, unknown>[] = [];
  const recording = {
    start: vi.fn<WindowSession['recording']['start']>(),
    stop: vi.fn(() => Promise.resolve({ frames: 12 })),
  };
  const picture = { w: 1080, h: 2400 };
  const session = {
    send: (e: InputEvent) => sent.push(e),
    tell: (m: Record<string, unknown>) => told.push(m),
    status: { state: 'live', picture },
    recording,
    streamsItsOwn: streams,
    askAgain: vi.fn(),
  } as unknown as WindowSession;
  const whole = {
    serial: 'S',
    mirror: {},
    open: vi.fn(() => Promise.resolve(undefined)),
    foreground: vi.fn(() => Promise.resolve('dev.app')),
    setOrientation: vi.fn(() => {
      [picture.w, picture.h] = [picture.h, picture.w];
      return Promise.resolve();
    }),
    screenshot: vi.fn(() => Promise.resolve({ meta: {}, data: Buffer.from('png') })),
    launch: vi.fn(() => Promise.resolve('')),
    appRunning: vi.fn(() => Promise.resolve(true)),
    terminate: vi.fn(() => Promise.resolve(undefined)),
    ...device,
  } as unknown as Device;
  // a simulator lists the system's apps too, as the Apple driver says
  const hardware = { platform, controls: [], model: 'Test Phone', systemApps: platform === 'ios' };
  const measured = {
    title: 'Cold launch',
    value: '412 ms',
    detail: 'median of 5',
    why: 'dev.app',
    flagged: false,
  };
  const measures = {
    launch: vi.fn((_app: string, say: (line: string) => void) => {
      say('launch 1 of 5');
      return Promise.resolve(measured);
    }),
    scroll: vi.fn(() => Promise.resolve(measured)),
    journey: vi.fn((_file: string, _app: string | undefined) =>
      Promise.resolve({
        said: measured,
        ran: { totalMs: 412, scenario: 'journey-x' } as JourneyAnswer,
      }),
    ),
    again: vi.fn((_kept: JourneyKept) =>
      Promise.resolve<MeasureWords>({ ...measured, verdict: 'pass', title: 'Journey' }),
    ),
    goal: vi.fn(() => Promise.resolve({})),
    dashboard: vi.fn(() => Promise.resolve(undefined)),
    history: vi.fn(() => Promise.resolve([])),
  };
  const turned = vi.fn<(rotation: 0 | 1 | 2 | 3) => void>();
  const controls = windowControls(whole, hardware, () => session, measures, policy, turned);
  return { controls, sent, told, device: whole, session, recording, measures, turned };
}
