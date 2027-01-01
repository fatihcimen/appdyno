import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { sleep, stateDir } from '@appdyno/core';
import { fakeAgentStream, HELLO, TOKEN, wireTree } from '@appdyno/testing/fake-agent.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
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
 * it, or 3 once the first connection drops, as adb's reconnect leaves a device for about 110 ms; or for as long as
 * `goneFor` says, or until `back`: what was run on the device is in `ran`, how many connections adb refused in
 * `refused`.
 */
function device(reconnectWaitMs: number) {
  const ran: string[] = [];
  let calls = 0;
  let until = 0;
  let forever = false;
  let listedAs: string | undefined;
  let lateMs = 0;
  const seen = { refused: 0 };
  const away = () => forever || Date.now() < until || (calls > 0 && calls-- > 0);
  // where no emulator left its run file: this Mac's own are not read
  const notFound = () =>
    gone(`device '${SERIAL}' not found`, SERIAL, join(tmpdir(), 'appdyno-no-runs'));
  const agents = [0, 1].map((n) =>
    fakeAgentStream({
      hello: () => ({ result: { ...HELLO, platform: 'android', pid: PID } }),
      // the first connection drops under its read, and the device goes with it
      'tree.get': () => {
        if (n > 0) return tree();
        calls = 3;
        return lost();
      },
      'stream.status': () => ({
        result: { active: 0, on: true, w: 1080, h: 2400, rotation: 0, modes: [], dropped: 0 },
      }),
    }),
  );
  const adb = {
    open: () => {
      if (away()) {
        seen.refused++;
        return sleep(lateMs).then(() => Promise.reject(notFound()));
      }
      const agent = agents.shift();
      return agent
        ? Promise.resolve({ socket: agent.host, rest: Buffer.alloc(0) })
        : Promise.reject(new Error('no such socket'));
    },
    exec: (_: string, command: string) => {
      ran.push(command);
      return away() ? Promise.reject(notFound()) : Promise.resolve('');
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
    devices: () =>
      Promise.resolve([
        { serial: 'emulator-5554', state: 'device' },
        ...(listedAs ? [{ serial: SERIAL, state: listedAs }] : []),
        ...(listedAs || away() ? [] : [{ serial: SERIAL, state: 'device' }]),
      ]),
  } as unknown as Adb;
  const d = new AndroidDevice(SERIAL, adb, { reconnectWaitMs });
  return {
    d,
    ran,
    seen,
    goAway: (n: number) => (calls = n),
    goneFor: (ms: number) => (until = Date.now() + ms),
    goneForGood: () => (forever = true),
    back: () => ((forever = false), (listedAs = undefined)),
    listed: (as: string) => (listedAs = as),
    /** How long adb takes to refuse a connection. */
    refusesIn: (ms: number) => (lateMs = ms),
  };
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

  it('comes back within the wait once, for calls that find it gone at the same time', async () => {
    const { d, seen, goneFor } = device(30_000);
    goneFor(300);
    const began = Date.now();
    await Promise.all([d.open(), d.screenNow()]);
    expect(Date.now() - began).toBeLessThan(2_000);
    // one start, one wait: a second would have asked adb again while the device was away
    expect(seen.refused).toBe(1);
    expect(d.hello?.pid).toBe(PID);
    d.close();
  });

  it('waited for once a drop: a device still gone is refused at once after, until adb lists it again', async () => {
    const { d, ran, seen, goneForGood, back } = device(1_500);
    goneForGood();
    let began = Date.now();
    await expect(d.open()).rejects.toMatchObject({ code: 'DEVICE_GONE' });
    expect(Date.now() - began).toBeGreaterThanOrEqual(1_500);
    const refused = seen.refused;
    began = Date.now();
    await expect(d.open()).rejects.toMatchObject({
      code: 'DEVICE_GONE',
      message: expect.stringMatching(
        /^emulator-5640 is gone: adb has not listed it since \d\d:\d\d:\d\d UTC, when 1\.5 s/,
      ) as unknown,
    });
    expect(Date.now() - began).toBeLessThan(1_000);
    // a look at adb's list, and no connection asked for
    expect(seen.refused).toBe(refused);
    back();
    await d.open();
    expect(d.hello?.pid).toBe(PID);
    leftAlone(ran);
    d.close();
  });

  it(
    'a name adb has never listed is waited for 3 s, not 30, and the refusal says what adb lists',
    fakeTimed(async () => {
      // an agent that wrote a serial wrong waited the whole 30 s for its refusal
      const { d, goneForGood } = device(30_000);
      goneForGood();
      const began = Date.now();
      await expect(d.open()).rejects.toMatchObject({
        code: 'DEVICE_GONE',
        hint: 'adb lists emulator-5554: name one that is connected, or connect this one and try again',
      });
      expect(Date.now() - began).toBeGreaterThanOrEqual(3_000);
      // what it waited by its own word: the fake clock runs on while the agent's files are read, by more on a busy Mac
      await expect(d.open()).rejects.toThrow('when 3 s of waiting for it ran out');
    }),
  );

  it(
    'one adb lists as joining is waited for the whole time',
    fakeTimed(async () => {
      const { d, goneForGood, listed } = device(30_000);
      goneForGood();
      listed('offline');
      const began = Date.now();
      await expect(d.open()).rejects.toMatchObject({ code: 'DEVICE_GONE' });
      expect(Date.now() - began).toBeGreaterThanOrEqual(30_000);
    }),
  );

  it(
    'one adb lists as joining is waited for the whole time too where its first refusal came late, as on a busy Mac',
    fakeTimed(async () => {
      const { d, goneForGood, listed, refusesIn } = device(30_000);
      goneForGood();
      listed('offline');
      refusesIn(4_000);
      await expect(d.open()).rejects.toMatchObject({ code: 'DEVICE_GONE' });
      await expect(d.open()).rejects.toThrow('when 30 s of waiting for it ran out');
    }),
  );

  it('with no wait asked for, says the device is gone at once, and leaves its agent running', async () => {
    const { d, ran, goAway } = device(0);
    goAway(2);
    await expect(d.open()).rejects.toMatchObject({ code: 'DEVICE_GONE' });
    leftAlone(ran);
  });
});
