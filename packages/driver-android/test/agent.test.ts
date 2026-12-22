import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deviceStateFile, must, olderThan } from '@appdyno/core';
import { DeviceError, type Hello } from '@appdyno/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeAgentStream, HELLO, TOKEN, wireTree } from '@appdyno/testing/fake-agent.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import type { Adb } from '../src/adb.js';
import { AGENT_MINOR, AndroidAgentLauncher, agentApk, leftovers } from '../src/agent.js';
import { AndroidDevice } from '../src/device.js';

const SERIAL = 'emulator-5640';
const LISTENING = '0000: 00000002 00000000 00010000 0001 01 138017 @appdyno_f40fc8831e0ed474\n';
const CONNECTED = '0000: 00000003 00000000 00000000 0001 03 142134 @appdyno_f40fc8831e0ed474\n';

describe('a phone in its two ways in', () => {
  it('has one agent: what is kept of it goes by the phone', async () => {
    const state = mkdtempSync(join(tmpdir(), 'appdyno-agent-'));
    process.env.APPDYNO_STATE_DIR = state;
    writeFileSync(
      join(state, 'android-R68.json'),
      JSON.stringify({ socket: 'appdyno_a', token: 't'.repeat(32), sha256: 'a' }),
    );
    const network = new AndroidAgentLauncher({} as Adb, 'adb-R68-Ab._adb-tls-connect._tcp');
    await expect(network.address()).resolves.toMatchObject({ socket: 'appdyno_a' });
    rmSync(state, { recursive: true, force: true });
  });

  /**
   * A device reached by the network name of phone R68, whose agent the phone's state file finds: the one of each pid in
   * turn, the first of which closes its connection under a read.
   */
  const byNetwork = async (pids: number[]) => {
    const state = mkdtempSync(join(tmpdir(), 'appdyno-agent-'));
    process.env.APPDYNO_STATE_DIR = state;
    process.env.APPDYNO_ANDROID_AGENT = join(state, 'agent.apk');
    writeFileSync(process.env.APPDYNO_ANDROID_AGENT, 'an agent');
    const { sha256 } = await agentApk();
    const keep = () =>
      writeFileSync(
        join(state, 'android-R68.json'),
        JSON.stringify({ socket: 'appdyno_a', token: TOKEN, sha256, pid: 10 }),
      );
    keep();
    const agents = pids.map((pid, n) =>
      fakeAgentStream({
        hello: () => ({ result: { ...HELLO, platform: 'android', pid } }),
        'tree.get': () =>
          n === 0
            ? { error: 'AGENT_UNAVAILABLE', message: 'the agent closed the connection' }
            : { result: wireTree([{ t: 'Merhaba' }]) },
      }),
    );
    const adb = {
      open: () => {
        const agent = agents.shift();
        return agent
          ? Promise.resolve({ socket: agent.host, rest: Buffer.alloc(0) })
          : Promise.reject(new Error('no such socket'));
      },
      exec: () => Promise.resolve(''),
    } as unknown as Adb;
    const said = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const d = new AndroidDevice('adb-R68-Ab._adb-tls-connect._tcp', adb);
    return { d, state, keep, said };
  };
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.APPDYNO_ANDROID_AGENT;
  });

  it('says who ended its agent by the network, as the host that did wrote it under the phone', async () => {
    const { d, state, said } = await byNetwork([10, 20]);
    // another host of this Mac, on the cable or by the network, replaced the agent this one has
    const why = 'it was of protocol 2.1, where 2.3 is needed';
    mkdirSync(join(state, 'agent-ended'));
    writeFileSync(
      deviceStateFile('agent-ended', 'R68'),
      JSON.stringify({ pid: 10, by: process.pid + 1, why }),
    );
    await d.open();
    await d.tree();
    d.close();
    expect(said).toHaveBeenCalledWith(
      `the agent on R68 stopped (pid ${String(process.pid + 1)} ended it: ${why}), and another took its place\n`,
    );
    rmSync(state, { recursive: true, force: true });
  });

  it('takes the agent after one it stopped by the network for no news', async () => {
    const { d, state, keep, said } = await byNetwork([10, 20]);
    await d.open();
    await d.stopAgent();
    said.mockClear();
    // another host started the next
    keep();
    await d.open();
    d.close();
    expect(said.mock.calls.map(String).filter((l) => l.includes('stopped'))).toEqual([]);
    rmSync(state, { recursive: true, force: true });
  });
});

describe('an agent that holds a device and that this host has no state of', () => {
  let state: string;

  beforeEach(() => {
    state = mkdtempSync(join(tmpdir(), 'appdyno-agent-'));
    process.env.APPDYNO_STATE_DIR = state;
    process.env.APPDYNO_ANDROID_AGENT = join(state, 'agent.apk');
    writeFileSync(process.env.APPDYNO_ANDROID_AGENT, 'an agent');
  });
  afterEach(() => {
    delete process.env.APPDYNO_ANDROID_AGENT;
    rmSync(state, { recursive: true, force: true });
  });

  /** A device where every start is refused, as UI automation is held, and `sockets` is its table of them. */
  const device = async (
    sockets: string,
    { answer = new Error('no such socket'), log = 'AGENT_CONFLICT: UI automation is held\n' } = {},
  ) => {
    const { sha256 } = await agentApk();
    const ran: string[] = [];
    const adb = {
      exec: (_: string, command: string) => {
        ran.push(command);
        if (command.startsWith('sha256sum')) return Promise.resolve(`${sha256} agent.apk`);
        if (command.startsWith('cat ')) return Promise.resolve(log);
        if (command.includes('/proc/net/unix')) return Promise.resolve(sockets);
        if (command.startsWith('pgrep')) return Promise.resolve('1234\n');
        return Promise.resolve('');
      },
      execIn: (_: string, command: string, input: string) => {
        ran.push(`${command} <<< ${input}`);
        return Promise.resolve();
      },
      startDetached: (_: string, command: string) => {
        ran.push(command);
        return Promise.resolve({ close: () => undefined });
      },
      open: () => {
        return Promise.reject(answer);
      },
    } as unknown as Adb;
    return { launcher: new AndroidAgentLauncher(adb, SERIAL), ran };
  };

  it('gives the agent its token in a file only the shell user reads, never on a command line', async () => {
    const { launcher, ran } = await device('');
    await launcher.connect().catch(() => undefined);
    const written = ran.find((c) => c.startsWith('umask 077; cat > '));
    const token = must(/<<< (\w+)$/.exec(must(written, 'the token written'))?.[1], 'the token');
    const started = must(
      ran.find((c) => c.includes('app_process')),
      'the start',
    );
    expect(started).toContain(
      `--token-file ${must(/cat > (\S+)/.exec(written ?? '')?.[1], 'its file')}`,
    );
    expect(ran.filter((c) => c !== written && c.includes(token))).toEqual([]);
  });
  const killed = (ran: string[]) => ran.filter((c) => c.includes('&& kill 1234'));

  it('ends at an agent of another version, which no wait would change', async () => {
    const answer = new DeviceError('AGENT_VERSION_MISMATCH', 'agent protocol 1, host 2');
    const { launcher, ran } = await device('', { answer, log: '' });
    await expect(launcher.connect()).rejects.toMatchObject({
      code: 'AGENT_VERSION_MISMATCH',
      hint: expect.stringContaining('assembleDebug') as unknown,
    });
    // the first answer ended it: a poll reads the log before it asks again
    expect(ran.filter((c) => c.startsWith('cat '))).toEqual([]);
  });

  it('is left to a host connected to it, as a test run from a state folder of its own is', async () => {
    const { launcher, ran } = await device(LISTENING + CONNECTED);
    await expect(launcher.connect()).rejects.toMatchObject({
      code: 'AGENT_CONFLICT',
      message: expect.stringContaining('state folder of its own') as unknown,
    });
    expect(killed(ran)).toEqual([]);
  });

  it('is replaced once when nobody is connected to it, as one from a cleared cache is', async () => {
    const { launcher, ran } = await device(LISTENING);
    await expect(launcher.connect()).rejects.toMatchObject({ code: 'AGENT_CONFLICT' });
    expect(killed(ran)).toHaveLength(1);
  });

  it('is replaced as it was where a device keeps its sockets from a shell', async () => {
    const { launcher, ran } = await device('');
    await expect(launcher.connect()).rejects.toMatchObject({ code: 'AGENT_CONFLICT' });
    expect(killed(ran)).toHaveLength(1);
  });

  it('is taken off the device with its files once nothing uses it, and left to a host still connected', async () => {
    const free = await device(LISTENING);
    expect(await free.launcher.remove()).toBe(true);
    expect(killed(free.ran)).toHaveLength(1);
    expect(free.ran.at(-1)).toBe('rm -rf /data/local/tmp/appdyno /data/local/tmp/appdyno-*');
    const held = await device(LISTENING + CONNECTED);
    expect(await held.launcher.remove()).toBe(false);
    expect(killed(held.ran)).toEqual([]);
    expect(held.ran.filter((c) => c.startsWith('rm '))).toEqual([]);
  });

  it('takes away what earlier starts left before it starts', async () => {
    const { launcher, ran } = await device('');
    await launcher.connect().catch(() => undefined);
    const { sha256 } = await agentApk();
    const left = ran.findIndex((c) => c === leftovers(`agent-${sha256.slice(0, 16)}.apk`));
    expect(left).toBeGreaterThan(-1);
    expect(left).toBeLessThan(ran.findIndex((c) => c.includes('app_process')));
  });
});

describe('what earlier starts left on a device', () => {
  it('goes, but for this build and a recording or a token file written to within the hour', () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-left-'));
    for (const f of [
      'agent-0000000000000001.apk',
      'agent-0000000000000002.apk',
      'agent.log',
      'appdyno_old.token',
      'appdyno_now.token',
    ])
      writeFileSync(join(dir, f), 'x');
    for (const d of ['video-old', 'video-now']) {
      mkdirSync(join(dir, d));
      writeFileSync(join(dir, d, 'seg1.mp4'), 'x');
    }
    const hoursAgo = new Date(Date.now() - 2 * 3_600_000);
    for (const p of ['video-old/seg1.mp4', 'video-old', 'appdyno_old.token'])
      utimesSync(join(dir, p), hoursAgo, hoursAgo);
    const run = spawnSync('sh', ['-c', leftovers('agent-0000000000000001.apk', dir)]);
    expect(run.status).toBe(0);
    expect(readdirSync(dir).sort()).toEqual([
      'agent-0000000000000001.apk',
      'agent.log',
      'appdyno_now.token',
      'video-now',
    ]);
    // a folder that is not there takes nothing away elsewhere
    rmSync(dir, { recursive: true });
    expect(spawnSync('sh', ['-c', leftovers('agent-1.apk', dir)]).status).toBe(0);
  });
});

describe("an agent older than this host's", () => {
  const results = JSON.parse(
    readFileSync(new URL('../../protocol/fixtures/results.json', import.meta.url), 'utf8'),
  ) as Record<'hello.android', { result: Hello }>;
  const hello = results['hello.android'].result;

  it("is not this host's: the agent says the minor this host needs, as its test holds its hello to the same fixture", () => {
    expect(hello.protocol.minor).toBe(AGENT_MINOR);
    expect(olderThan(AGENT_MINOR)(hello)).toBeUndefined();
  });

  it('is one with no minor, from before text.set took secret: it would paste a secret, and is replaced', () => {
    const before = { ...hello, protocol: { major: hello.protocol.major } };
    expect(olderThan(AGENT_MINOR)(before)).toBe(
      `of protocol 2.0, where 2.${AGENT_MINOR} is needed`,
    );
  });
});

describe('an agent that ends before it is ready', () => {
  let state: string;

  beforeEach(() => {
    state = mkdtempSync(join(tmpdir(), 'appdyno-agent-'));
    process.env.APPDYNO_STATE_DIR = state;
    process.env.APPDYNO_ANDROID_AGENT = join(state, 'agent.apk');
    writeFileSync(process.env.APPDYNO_ANDROID_AGENT, 'an agent');
  });
  afterEach(() => {
    delete process.env.APPDYNO_ANDROID_AGENT;
    rmSync(state, { recursive: true, force: true });
  });

  /**
   * A device whose process list holds the shell that keeps the start's session open, as adbd runs it, command line and
   * all, and the agent itself while `alive`: `pgrep -f` answers by that list, and a `grep` of a process by its line.
   */
  const device = async (alive: boolean) => {
    const { sha256 } = await agentApk();
    let processes: string[] = [];
    const adb = {
      exec: (_: string, command: string) => {
        if (command.startsWith('sha256sum')) return Promise.resolve(`${sha256} agent.apk`);
        const pattern = /pgrep -f '([^']+)'.*echo yes/.exec(command)?.[1];
        if (!pattern) return Promise.resolve('');
        const left = /grep -qF '([^']+)'/.exec(command)?.[1];
        const found = processes
          .filter((line) => new RegExp(pattern).test(line))
          .filter((line) => !left || !line.includes(left));
        return Promise.resolve(found.length ? 'yes\n' : '');
      },
      execIn: () => Promise.resolve(),
      startDetached: (_: string, command: string, holdMs: number) => {
        const agent = /app_process .* --token-file \S+/.exec(command)?.[0] ?? '';
        processes = [
          `sh -c (${command}) ; sleep ${String(Math.ceil(holdMs / 1000))}`,
          ...(alive ? [agent] : []),
        ];
        return Promise.resolve({ close: () => (processes = processes.slice(1)) });
      },
      open: () => Promise.reject(new Error('no such socket')),
    } as unknown as Adb;
    return new AndroidAgentLauncher(adb, SERIAL);
  };

  it(
    'is said to have ended, though the shell that holds its session open names its socket too',
    fakeTimed(async () => {
      await expect((await device(false)).connect()).rejects.toMatchObject({
        code: 'AGENT_UNAVAILABLE',
        message: 'the Android agent process ended before it was ready',
      });
    }),
  );

  it(
    'is waited for its whole time while its process is there',
    fakeTimed(async () => {
      await expect((await device(true)).connect()).rejects.toMatchObject({
        code: 'AGENT_UNAVAILABLE',
        message: 'the Android agent did not start within 60000 ms',
      });
    }),
  );
});

describe('two hosts that find no agent at once', () => {
  let state: string;

  beforeEach(() => {
    state = mkdtempSync(join(tmpdir(), 'appdyno-agent-'));
    process.env.APPDYNO_STATE_DIR = state;
    process.env.APPDYNO_ANDROID_AGENT = join(state, 'agent.apk');
    writeFileSync(process.env.APPDYNO_ANDROID_AGENT, 'an agent');
  });
  afterEach(() => {
    delete process.env.APPDYNO_ANDROID_AGENT;
    rmSync(state, { recursive: true, force: true });
  });

  /**
   * A device whose agent answers its socket a moment after its start, as a JVM takes a moment to start; `missed` hears
   * each socket that did not answer.
   */
  const device = async (missed: (socket: string) => void = () => undefined) => {
    const { sha256 } = await agentApk();
    const starts: string[] = [];
    const killed: string[] = [];
    const ready = new Set<string>();
    const adb = {
      exec: (_: string, command: string) => {
        if (command.startsWith('sha256sum')) return Promise.resolve(`${sha256} agent.apk`);
        if (command.includes('&& kill ')) killed.push(command);
        return Promise.resolve(command.includes('echo yes') ? 'yes\n' : '');
      },
      execIn: () => Promise.resolve(),
      startDetached: (_: string, command: string) => {
        const socket = must(/--socket (\S+)/.exec(command)?.[1], 'its socket');
        starts.push(socket);
        setTimeout(() => ready.add(socket), 150);
        return Promise.resolve({ close: () => undefined });
      },
      open: (_: string, where: string) => {
        const socket = where.replace('localabstract:', '');
        if (!ready.has(socket)) {
          missed(socket);
          return Promise.reject(new Error('no such socket'));
        }
        const agent = fakeAgentStream({
          hello: () => ({ result: { ...HELLO, platform: 'android', pid: 4242 } }),
        });
        return Promise.resolve({ socket: agent.host, rest: Buffer.alloc(0) });
      },
    } as unknown as Adb;
    return { adb, starts, killed, ready };
  };

  it('start one: the other waits for it and uses it, and ends nothing', async () => {
    const { adb, starts, killed } = await device();
    const both = await Promise.all([
      new AndroidAgentLauncher(adb, SERIAL).connect(),
      new AndroidAgentLauncher(adb, SERIAL).connect(),
    ]);
    for (const { rpc } of both) rpc.close();
    expect(starts).toHaveLength(1);
    expect(both.map((c) => c.started).sort()).toEqual([false, true]);
    expect(killed).toEqual([]);
  });

  it('take the agent the other started as this one found the last gone, and end only a process of the state it found', async () => {
    const { sha256 } = await agentApk();
    const agent = (socket: string, pid: number) =>
      writeFileSync(
        join(state, `android-${SERIAL}.json`),
        JSON.stringify({ socket, token: 't'.repeat(48), sha256, pid }),
      );
    const { adb, starts, killed, ready } = await device((socket) => {
      if (socket !== 'appdyno_old') return;
      // the other host's start has just ended: its agent answers, and the state is its own
      ready.add('appdyno_new');
      agent('appdyno_new', 9999);
    });
    agent('appdyno_old', 1111);
    const c = await new AndroidAgentLauncher(adb, SERIAL).connect();
    c.rpc.close();
    expect(killed.filter((k) => k.includes('9999'))).toEqual([]);
    expect(starts).toEqual([]);
    expect(c.started).toBe(false);
  });
});
