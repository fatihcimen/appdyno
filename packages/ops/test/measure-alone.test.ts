import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { inCall, must, stateDir, type DeviceProvider } from '@appdyno/core';
import {
  DEFAULT_POLICY,
  flowFiles,
  flowsFor,
  ServerContext,
  testExit,
  type RunRecord,
} from '../src/index.js';
import { perfOps } from '../src/perf/index.js';
import { ANYWHERE } from './flow/harness.js';
import { checkedOps, opCaller } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { CALL_MS, WAIT_MS } from '../src/context-options.js';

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

const context = (waitMs = 800) => {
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
    defaultWaitMs: waitMs,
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

  it(
    "answers a client within its time, saying the same call made again waits again, where the host's wait is longer",
    fakeTimed(async () => {
      const lane = heldBy('busy/1-0.json', 'appdyno test');
      const call = opCaller(checkedOps(context(WAIT_MS)));
      const from = Date.now();
      const kept = await inCall({ deadline: from + CALL_MS }, () =>
        call('measure_performance', { metric: 'snapshot', scenario: 'idle' }),
      );
      expect(Date.now() - from).toBeLessThan(WAIT_MS);
      expect(kept).toMatchObject({ error: true, data: { code: 'TIMEOUT' } });
      expect(kept.text).toBe(
        `TIMEOUT: inconclusive: host busy, pid ${String(lane.pid)} (appdyno test) since 10:02 runs functional files as this call's time ran out: nothing was measured\nhint: make the same call again: it waits for the host again`,
      );
    }),
  );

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
      files: flowFiles(ANYWHERE, [join(dir, 'flows')]),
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

describe('a measured test run on a busy host', () => {
  const flows = () => {
    mkdirSync(join(dir, 'flows'));
    writeFileSync(join(dir, 'flows', 'a.flow'), 'assert text="Ana sayfa"\n');
    return join(dir, 'flows');
  };

  it('leaves the file not run and undecided, not failed, and exits 3, which --inconclusive pass does not make 0', async () => {
    const lane = heldBy('busy/1-0.json', 'appdyno test');
    const lines: string[] = [];
    const { record } = await flowsFor(context()).test({
      files: flowFiles(ANYWHERE, [flows()]),
      devices: [],
      artifacts: join(dir, 'artifacts'),
      junit: join(dir, 'artifacts', 'j.xml'),
      iterations: 5,
      log: (l) => void lines.push(l),
    });
    const busy = `host busy, pid ${String(lane.pid)} (appdyno test) since 10:02 runs functional files: nothing was measured`;
    expect(record.cases).toMatchObject([
      {
        outcome: 'not_run',
        measured: { scenario: 'journey-a', outcome: 'inconclusive', reasons: [busy] },
      },
    ]);
    expect(record.verdict).toBe('PASS');
    // in the words appdyno measure says it in
    expect(lines).toContain(`  INCONCLUSIVE a.flow: ${busy}; the file was not run`);
    expect(readFileSync(join(dir, 'artifacts', 'verdict.txt'), 'utf8')).toMatch(
      /^INCONCLUSIVE: 0 passed, 0 flaky, 0 failed, 1 not run on 1 device in \d+s\nNOT RUN .* a\.flow inconclusive: host busy, /,
    );
    expect([testExit(record), testExit(record, 'pass'), testExit(record, 'fail')]).toEqual([
      3, 3, 1,
    ]);
    expect(existsSync(join(dir, 'measurements'))).toBe(false);
    // JUnit skips it, inconclusive, as a CI system shows what was not decided: no failure, no retry, no case of the gate's
    const xml = readFileSync(join(dir, 'artifacts', 'j.xml'), 'utf8');
    expect(xml).toContain(`<skipped message="inconclusive: ${busy}"/>`);
    expect(xml).not.toMatch(/<failure|Failure|\(measure\)/);
    expect(xml).toContain('failures="0" errors="0" flakes="0" skipped="1"');
    expect(lines.at(-1)).toBe('0 passed, 0 flaky, 0 failed, 1 not run');
    const page = readFileSync(join(dir, 'artifacts', 'index.html'), 'utf8');
    expect(page).toContain('<td class="flaky"><a href="#c1">not run</a></td>');
    // its card to look at is as amber as its cell: undecided, not failed
    expect(page).toContain(
      '<article class="step card undecided"><div><h3 id="c1"><span class="flaky">NOT RUN</span>',
    );
    expect(page).not.toMatch(/class="step card failed"|<span class="bad">NOT RUN/);
  });

  it('leaves a file of a parallel run’s measured phase not run and undecided as well', async () => {
    mkdirSync(join(dir, 'flows'));
    writeFileSync(join(dir, 'flows', 'a.flow'), 'tag perf\nassert text="Ana sayfa"\n');
    heldBy('busy/1-0.json', 'appdyno test');
    // every file holds the tag: no lane starts, and the measured phase runs them here
    const { record } = await flowsFor(context()).test({
      files: flowFiles(ANYWHERE, [join(dir, 'flows')]),
      devices: [],
      artifacts: join(dir, 'artifacts'),
      junit: join(dir, 'artifacts', 'j.xml'),
      iterations: 5,
      parallel: { command: ['false'], words: [] },
    });
    expect(record.cases).toMatchObject([
      { outcome: 'not_run', measured: { scenario: 'journey-a', outcome: 'inconclusive' } },
    ]);
    expect([record.verdict, testExit(record)]).toEqual(['PASS', 3]);
    // the run's JUnit and its measured phase's own
    for (const xml of ['j.xml', join('measured', 'junit.xml')].map((f) =>
      readFileSync(join(dir, 'artifacts', f), 'utf8'),
    )) {
      expect(xml).toContain('<skipped message="inconclusive: host busy, ');
      expect(xml).not.toContain('<failure');
    }
  });

  it('refuses run_flow run with iterations as measure_performance is refused, word for word', async () => {
    const file = join(flows(), 'a.flow');
    heldBy('busy/1-0.json', 'appdyno test');
    const call = opCaller(checkedOps(context()));
    const run = await call('run_flow', { action: 'run', file, iterations: 5 });
    const look = await call('measure_performance', { metric: 'snapshot', scenario: 'idle' });
    expect(run).toMatchObject({ error: true, data: { code: 'TIMEOUT' } });
    expect(run.text).toBe(look.text);
    expect(run.text).toContain('nothing was measured');
  });

  it(
    "waits for the host whole in a flow's run, in a client's call too, as a run lasts as long as its steps",
    fakeTimed(async () => {
      const file = join(flows(), 'a.flow');
      heldBy('busy/1-0.json', 'appdyno test');
      const call = opCaller(checkedOps(context(WAIT_MS)));
      const from = Date.now();
      const run = await inCall({ deadline: from + CALL_MS }, () =>
        call('run_flow', { action: 'run', file, iterations: 5 }),
      );
      expect(Date.now() - from).toBeGreaterThanOrEqual(WAIT_MS);
      expect(run.text).toContain('runs functional files: nothing was measured');
    }),
  );
});

describe("a test run's exit code", () => {
  const gate = (outcome: string, ran = true): RunRecord['cases'][number] => ({
    device: 'emulator-5554',
    file: 'a.flow',
    label: 'a.flow',
    outcome: ran ? 'passed' : 'not_run',
    ms: 1,
    start: { changed: {} },
    attempts: [],
    rerun: 'appdyno test a.flow',
    ...(outcome && { measured: { scenario: 'journey-a', outcome } }),
  });
  const run = (verdict: 'PASS' | 'FAIL', ...cases: RunRecord['cases']) =>
    ({ verdict, cases }) as RunRecord;

  it.each([
    ['a FAIL, whatever else', run('FAIL', gate('inconclusive')), [1, 1, 1]],
    ['a pass', run('PASS', gate('pass'), gate('')), [0, 0, 0]],
    ['a file the gate could not decide', run('PASS', gate('inconclusive')), [3, 0, 1]],
    ['a file a busy host kept from running', run('PASS', gate('inconclusive', false)), [3, 3, 1]],
  ] as const)('%s', (_, r, codes) => {
    expect([testExit(r), testExit(r, 'pass'), testExit(r, 'fail')]).toEqual(codes);
  });
});
