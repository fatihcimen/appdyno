import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { stateDir } from '@appdyno/core';
import { fakeAgentStream, HELLO, TOKEN, wireTree } from '@appdyno/testing/fake-agent.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Adb } from '../src/adb.js';
import { gone } from '../src/adb-wire.js';
import { agentApk } from '../src/agent.js';
import { AndroidDevice } from '../src/device.js';

const SERIAL = 'emulator-5640';
const PID = 4242;
const tree = () => ({ result: wireTree([{ t: 'Merhaba' }]) });
const lost = () => ({
  error: 'AGENT_UNAVAILABLE' as const,
  message: 'the agent closed the connection',
});

/**
 * A device whose agent runs, reached through an adb that says `device not found` for as many calls as `goAway` gives
 * it, or 3 once the first connection drops, as adb's reconnect leaves a device for about 110 ms: what was run on the
 * device is in `ran`.
 */
function device(reconnectWaitMs: number) {
  const ran: string[] = [];
  let away = 0;
  const notFound = () => gone(`device '${SERIAL}' not found`, SERIAL);
  const agents = [0, 1].map((n) =>
    fakeAgentStream({
      hello: () => ({ result: { ...HELLO, platform: 'android', pid: PID } }),
      // the first connection drops under its read, and the device goes with it
      'tree.get': () => {
        if (n > 0) return tree();
        away = 3;
        return lost();
      },
    }),
  );
  const adb = {
    open: () => {
      if (away > 0 && away--) return Promise.reject(notFound());
      const agent = agents.shift();
      return agent
        ? Promise.resolve({ socket: agent.host, rest: Buffer.alloc(0) })
        : Promise.reject(new Error('no such socket'));
    },
    exec: (_: string, command: string) => {
      ran.push(command);
      return away > 0 && away-- ? Promise.reject(notFound()) : Promise.resolve('');
    },
    execIn: (_: string, command: string) => {
      ran.push(command);
      return Promise.reject(notFound());
    },
    run: (args: string[]) => {
      ran.push(args.join(' '));
      return Promise.reject(notFound());
    },
    startDetached: (_: string, command: string) => {
      ran.push(command);
      return Promise.reject(notFound());
    },
    // a device adb has dropped is not in its list
    devices: () => Promise.resolve(away > 0 && away-- ? [] : [{ serial: SERIAL, state: 'device' }]),
  } as unknown as Adb;
  const d = new AndroidDevice(SERIAL, adb, { reconnectWaitMs });
  return { d, ran, goAway: (calls: number) => (away = calls) };
}

describe('a device briefly gone, as adb reconnect leaves it', () => {
  let state: string;

  beforeEach(async () => {
    state = mkdtempSync(join(tmpdir(), 'appdyno-gone-'));
    process.env.APPDYNO_ANDROID_AGENT = join(state, 'agent.apk');
    writeFileSync(process.env.APPDYNO_ANDROID_AGENT, 'an agent');
    // the agent this host started before: its state file finds it again
    const { sha256 } = await agentApk();
    writeFileSync(
      join(stateDir(), `android-${SERIAL}.json`),
      JSON.stringify({ socket: 'appdyno_f40fc8831e0ed474', token: TOKEN, sha256, pid: PID }),
    );
  });
  afterEach(() => {
    delete process.env.APPDYNO_ANDROID_AGENT;
    rmSync(state, { recursive: true, force: true });
  });

  /** Nothing was ended or started on the device: no kill, no agent pushed or launched. */
  const leftAlone = (ran: string[]) =>
    expect(ran.filter((c) => /kill|app_process|sha256sum|push/.test(c))).toEqual([]);

  it('a read whose connection dropped waits for it, and finds the same agent again', async () => {
    const { d, ran } = device(30_000);
    await d.open();
    const t = await d.tree();
    expect(t.nodes.some((n) => n.t === 'Merhaba')).toBe(true);
    expect(d.hello?.pid).toBe(PID);
    leftAlone(ran);
    d.close();
  });

  it('a first call waits for it as well, before it reaches the agent', async () => {
    const { d, ran, goAway } = device(30_000);
    goAway(2);
    await d.open();
    expect(d.hello?.pid).toBe(PID);
    leftAlone(ran);
    d.close();
  });

  it('with no wait asked for, says the device is gone at once, and leaves its agent running', async () => {
    const { d, ran, goAway } = device(0);
    goAway(2);
    await expect(d.open()).rejects.toMatchObject({ code: 'DEVICE_GONE' });
    leftAlone(ran);
  });
});
