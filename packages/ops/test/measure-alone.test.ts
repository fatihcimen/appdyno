import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { must, stateDir, type DeviceProvider } from '@appdyno/core';
import { DEFAULT_POLICY, flowFiles, flowsFor, ServerContext } from '../src/index.js';
import { perfOps } from '../src/perf/index.js';
import { checkedOps, opCaller } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';

let device: FakeDevice;
let dir: string;
const children: ChildProcess[] = [];

beforeEach(() => {
  openedWithHost = [];
  device = new FakeDevice();
  dir = mkdtempSync(join(tmpdir(), 'appdyno-alone-'));
});
afterEach(async () => {
  // gone before the next test: a killed process is listed for a moment more, and what it holds with it
  await Promise.all(
    children.splice(0).map(
      (c) =>
        new Promise((r) => {
          if (c.exitCode !== null || c.signalCode !== null) r(undefined);
          else c.once('exit', r).kill('SIGKILL');
        }),
    ),
  );
});

/** Whether the host was held for a measure each time a device was opened. */
let openedWithHost: boolean[] = [];

const context = () => {
  const provider: DeviceProvider = {
    list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
    handles: () => true,
    open: () => {
      openedWithHost.push(existsSync(join(stateDir(), 'host', 'measuring.lock')));
      return device;
    },
  };
  return new ServerContext({ ...DEFAULT_POLICY, writeDirs: [dir] }, [provider], {
    app: 'dev.app',
    tool: 'appdyno mcp',
    defaultWaitMs: 800,
    storage: { measurements: join(dir, 'measurements') },
  });
};

/** Another live process, written into the host's `under` as its holder. */
function heldBy(under: string, tool: string) {
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']);
  children.push(child);
  const pid = must(child.pid, "the child's pid");
  const started = execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], {
    encoding: 'utf8',
  }).trim();
  const file = join(stateDir(), 'host', under);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ pid, started, tool, since: '10:02' }));
  return child;
}

describe('a measure that keeps a run', () => {
  it('waits for another process’s functional files, and past its wait measures nothing, inconclusive', async () => {
    const lane = heldBy('busy/1-0.json', 'appdyno test');
    const call = opCaller(checkedOps(context()));
    const kept = await call('measure_performance', { metric: 'snapshot', scenario: 'idle' });
    expect(kept).toMatchObject({ error: true, data: { code: 'TIMEOUT' } });
    expect(kept.text).toContain(
      `inconclusive: host busy, pid ${String(lane.pid)} (appdyno test) since 10:02 runs functional files: nothing was measured`,
    );
    expect(existsSync(join(dir, 'measurements'))).toBe(false);
    // a look with no scenario keeps no run of a name, and waits for nothing
    expect((await call('measure_performance', { metric: 'snapshot' })).error).toBe(false);
  });

  it('opens its device before it takes the host, as a device waited for would hold up the runs that hold theirs', async () => {
    // the part itself, as a step reaches it, with no recorder before it to open the device
    const snapshot = must(
      perfOps(context(), undefined as never).find((p) => p.name === 'perf_snapshot'),
      'the snapshot part',
    );
    await snapshot.handler({ scenario: 'idle' });
    expect(openedWithHost).toEqual([false]);
  });
});

describe('a functional test run', () => {
  it('keeps a file of its own while it runs, and steps aside before a file while another process measures', async () => {
    mkdirSync(join(dir, 'flows'));
    writeFileSync(join(dir, 'flows', 'a.flow'), 'assert text="Ana sayfa"\n');
    const measuring = heldBy('measuring.lock', 'appdyno bench');
    const mine = () =>
      readdirSync(join(stateDir(), 'host', 'busy')).filter((f) => f.startsWith(`${process.pid}-`));
    const lines: string[] = [];
    const run = flowsFor(context()).test({
      files: flowFiles([join(dir, 'flows')]),
      devices: [],
      artifacts: join(dir, 'artifacts'),
      junit: join(dir, 'artifacts', 'j.xml'),
      log: (l) => void lines.push(l),
    });
    for (let i = 0; i < 400 && !lines.some((l) => l.startsWith('waiting')); i++)
      await new Promise((r) => setTimeout(r, 50));
    expect(lines).toContain(
      `waiting while pid ${String(measuring.pid)} (appdyno bench) since 10:02 measures`,
    );
    // stepped aside: no file of its own while it waits, and the file has not begun
    expect(mine()).toEqual([]);
    expect(lines.filter((l) => l.includes('a.flow'))).toEqual([]);
    measuring.kill('SIGKILL');
    expect((await run).passed).toBe(true);
    expect(mine()).toEqual([]);
  });
});
