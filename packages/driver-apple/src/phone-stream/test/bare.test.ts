import { afterEach, describe, expect, it, vi } from 'vitest';
import { FrontApp, Input } from '../bare.js';
import type { DtxClient, DtxMessage } from '../dtx.js';
import type { PhoneHid } from '../phone-hid.js';

const notice = (pid: number, state: string): DtxMessage => ({
  id: 1,
  channel: -2,
  reply: false,
  selector: 'applicationStateNotification:',
  args: [{ pid, appName: 'An app', state_description: state }],
});

/** The instruments' connection as the front app reads it: the notices it pushes and its list of processes. */
function fakeHub(processes: { pid: number; bundleIdentifier: string }[]) {
  const asked: string[] = [];
  const dtx = {
    onPush: (_m: DtxMessage) => undefined,
    callOn: (_channel: number, selector: string) => {
      asked.push(selector);
      return Promise.resolve(processes);
    },
  };
  const front = new FrontApp(dtx as unknown as DtxClient);
  return { front, push: (m: DtxMessage) => dtx.onPush(m), asked };
}

describe("the app in front, by the phone's own notices", () => {
  it('is the last to start running, and none is the home screen', async () => {
    const { front, push } = fakeHub([
      { pid: 10, bundleIdentifier: 'dev.appdyno.fixture' },
      { pid: 20, bundleIdentifier: 'com.apple.Preferences' },
    ]);
    expect(await front.bundle()).toBeUndefined();
    push(notice(10, 'Running'));
    push(notice(20, 'Running'));
    // the one behind says it was suspended a moment after the next ran
    push(notice(10, 'Suspended'));
    expect(await front.bundle()).toBe('com.apple.Preferences');
    push(notice(10, 'Running'));
    expect(await front.bundle()).toBe('dev.appdyno.fixture');
    push(notice(10, 'Terminated'));
    push(notice(20, 'Suspended'));
    expect(await front.bundle()).toBeUndefined();
  });

  it('asks the list of processes only for a process it has not met', async () => {
    const { front, push, asked } = fakeHub([{ pid: 10, bundleIdentifier: 'dev.appdyno.fixture' }]);
    push(notice(10, 'Running'));
    await front.bundle();
    await front.bundle();
    expect(asked).toEqual(['runningProcesses']);
  });
});

describe('input to a phone with nothing installed', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is opened again after a quiet the phone drops a connection in, each way on its own', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let opened = 0;
    const closed: number[] = [];
    const input = new Input(() => {
      const n = ++opened;
      return Promise.resolve({
        hid: { send: () => Promise.resolve() } as unknown as PhoneHid,
        close: () => closed.push(n),
      });
    });
    const touch = { kind: 'touch', p: 0, x: 0.5, y: 0.5 } as const;
    const key = { kind: 'key', page: 7, usage: 4, state: 1 } as const;
    await input.send(touch);
    await input.send(key);
    expect(opened).toBe(1);
    vi.advanceTimersByTime(10_000);
    await input.send(touch);
    expect(opened).toBe(1);
    // a finger 20 s after the one before went nowhere on the phone; the keys' connection opens again with it
    vi.advanceTimersByTime(20_000);
    await input.send(touch);
    expect(opened).toBe(2);
    expect(closed).toEqual([1]);
    await input.send(key);
    expect(opened).toBe(2);
    // a screen gone dark
    input.fresh();
    await input.send(key);
    expect(opened).toBe(3);
  });
});
