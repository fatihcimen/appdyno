import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { spawn } from 'node:child_process';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_POLICY, readWhose, RunRecord, ServerContext } from '@appdyno/ops';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { testCommand } from '../src/test-command.js';
import { childFile } from './child-file.js';

let child: string;

beforeAll(async () => {
  child = await childFile(
    'test/lane.child.ts',
    join(mkdtempSync(join(tmpdir(), 'appdyno-lane-')), 'lane.mjs'),
  );
});

describe('a parallel run', () => {
  let dir: string;
  let flows: string;
  let out: string[];
  /** The secrets the run is given, as a program gives them: a lane hides them with none from the shell. */
  let given: string[];
  /**
   * `appdyno test --parallel` with lanes that are processes of the fake lane: its record. Past this Mac's cores, as a
   * runner with few has them.
   */
  const run = async (...words: string[]) => {
    const artifacts = join(dir, 'artifacts');
    const code = await testCommand(
      [flows, '--parallel', '--force', '--artifacts', artifacts, ...words],
      () =>
        new ServerContext({ ...DEFAULT_POLICY, secrets: [...given] }, [], {
          tool: 'appdyno test',
          app: 'dev.app',
        }),
      (line) => out.push(line),
      [process.execPath, child],
    );
    const record = RunRecord.parse(JSON.parse(readFileSync(join(artifacts, 'run.json'), 'utf8')));
    return { code, record, artifacts };
  };
  const flow = (name: string, text: string) =>
    writeFileSync(join(flows, name), `app dev.app\n${text}\n`);
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-lanes-'));
    flows = join(dir, 'flows');
    mkdirSync(flows);
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    // a shell's own, as a person's may name a file that is gone: the run's lanes go by what the run was given
    vi.stubEnv('APPDYNO_SECRETS_FILE', join(dir, 'not-there'));
    vi.stubEnv('APPDYNO_SECRETS', '');
    // a run on GitHub's runners writes its failures as annotations too, the last line among them
    vi.stubEnv('GITHUB_ACTIONS', '');
    given = [];
    out = [];
    vi.spyOn(console, 'log').mockImplementation((line: string) => out.push(line));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('runs each file once across its lanes, says their lines whole under each device, and merges one verdict', async () => {
    for (const name of ['a.flow', 'b.flow', 'c.flow', 'd.flow'])
      flow(name, 'assert text="Ana sayfa"');
    flow('e.flow', 'assert text="Yok" timeoutMs=200');
    const { code, record, artifacts } = await run(
      '--device',
      'emulator-5554',
      '--device',
      'emulator-5556',
    );
    expect(code).toBe(1);
    expect(record.cases.map((c) => c.label).sort()).toEqual([
      'a.flow',
      'b.flow',
      'c.flow',
      'd.flow',
      'e.flow',
    ]);
    expect(record).toMatchObject({ verdict: 'FAIL', why: ['1 failed'] });
    // made here, the lanes' own records too
    expect([artifacts, join(artifacts, 'lane-1')].map((d) => readWhose(d).own)).toEqual([
      true,
      true,
    ]);
    expect(record.command).toEqual(expect.arrayContaining(['--parallel']));
    expect(record.devices.map((d) => [d.serial, d.lane]).sort()).toEqual([
      ['emulator-5554', 1],
      ['emulator-5556', 2],
    ]);
    // a lane's evidence is under its folder, and the run's record names it there
    const failed = record.cases.find((c) => c.label === 'e.flow');
    const lane = record.devices.find((d) => d.serial === failed?.device)?.lane;
    expect(failed?.attempts[0]?.evidence.tree).toBe(
      `lane-${String(lane)}/${String(failed?.device)}/e.flow/tree.json`,
    );
    expect(
      readFileSync(join(artifacts, String(failed?.attempts[0]?.evidence.tree)), 'utf8'),
    ).toContain('Ana sayfa');
    // every line of a lane is whole, under the device it ran on
    const laneLines = out.filter((l) => l.startsWith('['));
    expect(laneLines.some((l) => /^\[emulator-555[46]\] {3}ok {3}a\.flow /.test(l))).toBe(true);
    // and says which file it takes, before it runs it
    const took = laneLines.findIndex((l) => /^\[emulator-555[46]\] {3}starting a\.flow$/.test(l));
    const ran = laneLines.findIndex((l) => / {3}ok {3}a\.flow /.test(l));
    expect([took >= 0, took < ran]).toEqual([true, true]);
    expect(laneLines.every((l) => /^\[(emulator-555[46])\] /.test(l))).toBe(true);
    expect(out).toEqual(
      expect.arrayContaining([
        // a real emulator of that port, which the night's sweep runs, is the one whose memory a lane reads
        expect.stringMatching(
          /^lane 1: emulator-5554, \d files?(, memory \d+\.\d GB at the peak)?$/,
        ),
        expect.stringMatching(/ at the end; free memory \d+\.\d GB at the lowest$/),
      ]),
    );
    expect(out.at(-1)).toBe('4 passed, 0 flaky, 1 failed');
  });

  it('ends a lane, putting back what it changed, once the run that started it ends however it ends: its stdin closes', async () => {
    for (const name of ['a.flow', 'b.flow']) flow(name, 'assert text="Yok" timeoutMs=15000');
    const lane = spawn(
      process.execPath,
      [
        child,
        'test',
        flows,
        '--lane',
        '1/1',
        '--artifacts',
        join(dir, 'run', 'lane-1'),
        '--no-report',
        '--device',
        'emulator-5556',
      ],
      // as a run gives a lane its environment: the shell's secrets file is the run's to read
      { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, APPDYNO_SECRETS_FILE: '' } },
    );
    let said = '';
    for (const s of [lane.stdout, lane.stderr]) s.on('data', (b: Buffer) => (said += String(b)));
    const exited = new Promise<number | null>((r) => lane.once('exit', (code) => r(code)));
    try {
      await vi.waitFor(() => expect(said).toContain('starting a.flow'), {
        timeout: 15_000,
        interval: 100,
      });
      // the run's process gone: a kill of it alone, which no signal of its group passed to the lane
      lane.stdin.end();
      const ended = await Promise.race([
        exited,
        new Promise((r) => setTimeout(() => r('still running'), 10_000)),
      ]);
      expect(ended, said).toBe(130);
    } finally {
      lane.kill('SIGKILL');
    }
  }, 40_000);

  it('refuses more lanes than one for each two of this Mac’s cores before any starts', async () => {
    flow('a.flow', 'assert text="Ana sayfa"');
    const most = Math.max(1, Math.floor(availableParallelism() / 2));
    const artifacts = join(dir, 'artifacts');
    await expect(
      testCommand(
        [
          flows,
          '--parallel',
          '--artifacts',
          artifacts,
          '--device',
          `pool:android:${String(most + 1)}`,
        ],
        () => new ServerContext(DEFAULT_POLICY, [], { tool: 'appdyno test' }),
        (line) => out.push(line),
        [process.execPath, child],
      ),
    ).rejects.toMatchObject({
      message: `${String(most + 1)} devices up would pass ${String(most)}, one for each two of this Mac's ${String(availableParallelism())} cores`,
      hint: '--force goes past it',
    });
    expect(existsSync(join(artifacts, 'lane-1'))).toBe(false);
  });

  it("leaves a dead lane's untaken files to the others, and the one it ran not run", async () => {
    for (const name of ['a.flow', 'c.flow', 'd.flow']) flow(name, 'assert text="Ana sayfa"');
    flow('b.flow', 'open_link "app://die"');
    const { code, record } = await run('--device', 'emulator-5554', '--device', 'emulator-5556');
    expect(code).toBe(1);
    expect(record.cases.map((c) => [c.label, c.outcome]).sort()).toEqual([
      ['a.flow', 'passed'],
      ['b.flow', 'not_run'],
      ['c.flow', 'passed'],
      ['d.flow', 'passed'],
    ]);
    const dead = record.cases.find((c) => c.label === 'b.flow');
    expect(dead?.attempts[0]?.failure?.message).toMatch(
      new RegExp(`^its lane, lane [12] on ${String(dead?.device)}, ended while it ran it$`),
    );
    expect(record.why[0]).toBe('1 not run');
  });

  /** appdyno's pool, of these emulators. */
  const pool = (...serials: string[]) => {
    mkdirSync(join(dir, 'state', 'pool'), { recursive: true });
    const devices = serials.map((serial) => ({
      serial,
      platform: 'android',
      name: serial,
      from: 'Pixel_9',
      made: '2026-11-18T10:00:00.000Z',
    }));
    writeFileSync(join(dir, 'state', 'pool', 'pool.json'), JSON.stringify({ devices }));
  };

  it('leases a device of the pool for each lane of pool:android:2, and says its lines under it once leased', async () => {
    pool('emulator-5554', 'emulator-5556');
    for (const name of ['a.flow', 'b.flow', 'c.flow']) flow(name, 'open_link "app://slow"');
    const { code, record } = await run('--device', 'pool:android:2');
    expect(code).toBe(0);
    expect(record.devices.map((d) => [d.serial, d.pool]).sort()).toEqual([
      ['emulator-5554', true],
      ['emulator-5556', true],
    ]);
    expect(record.cases.map((c) => c.label).sort()).toEqual(['a.flow', 'b.flow', 'c.flow']);
    // a lane is its number until it says the device it leased, then that device
    expect(out).toEqual(
      expect.arrayContaining([expect.stringMatching(/^\[lane [12]\] emulator-555[46]:$/)]),
    );
    expect(out.some((l) => /^\[emulator-555[46]\] {3}ok {3}[abc]\.flow /.test(l))).toBe(true);
  });

  it('takes no more files on a lane whose device was not put back, and the other lane runs them', async () => {
    const names = ['a', 'b', 'c', 'd', 'e', 'f'].map((n) => `${n}.flow`);
    for (const name of names) flow(name, 'open_link "app://slow"\nsetting dark_mode on');
    const { code, record } = await run('--device', 'emulator-5554', '--device', 'emulator-5556');
    expect(code).toBe(1);
    expect(record.cases.map((c) => c.label).sort()).toEqual(names);
    const on = (serial: string) => record.cases.filter((c) => c.device === serial);
    // the one file that left emulator-5554 as it was, and nothing after it there
    expect(on('emulator-5554').map((c) => [c.outcome, c.cleanup?.ok])).toEqual([['passed', false]]);
    expect(on('emulator-5556').every((c) => c.outcome === 'passed' && !c.cleanup)).toBe(true);
    expect(record.why).toEqual(['1 cleanup failed']);
  });

  it('fails a run with a lane that opened no device, its files run by the other', async () => {
    pool('emulator-5554');
    for (const name of ['a.flow', 'b.flow', 'c.flow', 'd.flow', 'e.flow'])
      flow(name, 'open_link "app://slow"');
    const { code, record } = await run('--device', 'pool:android:2', '--wait', '1');
    expect(code).toBe(1);
    expect(record.cases.map((c) => [c.device, c.outcome])).toEqual(
      Array.from({ length: 5 }, () => ['emulator-5554', 'passed']),
    );
    expect(record.why).toEqual([
      expect.stringMatching(
        /^pool:android opened no device: queued: 1st of 1 for pool:android; held: emulator-5554 by pid/,
      ),
    ]);
    // the lane that leased none keeps its number
    expect(out).toEqual(
      expect.arrayContaining([expect.stringMatching(/^\[lane [12]\] pool:android:$/)]),
    );
  });

  it('measures the files tagged perf in this process once the lanes have ended, and runs the rest in lanes', async () => {
    writeFileSync(join(flows, 'a-perf.flow'), 'tag perf\napp dev.app\nassert text="Ana sayfa"\n');
    for (const name of ['b.flow', 'c.flow']) flow(name, 'assert text="Ana sayfa"');
    const { record } = await run('--device', 'emulator-5554', '--measure', '--iterations', '1');
    expect(record.cases.map((c) => [c.label, c.outcome]).sort()).toEqual([
      // this test's own process has no device to measure on
      ['a-perf.flow', 'not_run'],
      ['b.flow', 'passed'],
      ['c.flow', 'passed'],
    ]);
    const lane = out.findLastIndex((l) => l.startsWith('[emulator-5554]'));
    const measured = out.findIndex((l) => l.startsWith('[measured]'));
    expect(lane).toBeLessThan(measured);
    expect(out.some((l) => l.startsWith('[emulator-5554]') && l.includes('a-perf.flow'))).toBe(
      false,
    );
    expect(out[measured - 1]).toBe('measuring the 1 file tagged perf, one device at a time:');
  });

  it('runs its part of a split in lanes, and is that part', async () => {
    for (const name of ['a.flow', 'b.flow', 'c.flow', 'd.flow'])
      flow(name, 'assert text="Ana sayfa"');
    const { record } = await run(
      '--device',
      'emulator-5554',
      '--device',
      'emulator-5556',
      '--shard',
      '1/2',
    );
    expect(record.shard).toEqual({ i: 1, n: 2 });
    expect(record.cases.map((c) => c.label).sort()).toEqual(['a.flow', 'c.flow']);
    expect(record.verdict).toBe('PASS');
  });

  it('runs every file on each device with --each-device', async () => {
    for (const name of ['a.flow', 'b.flow']) flow(name, 'assert text="Ana sayfa"');
    const { record } = await run(
      '--device',
      'emulator-5554',
      '--device',
      'emulator-5556',
      '--each-device',
    );
    expect(record.cases.map((c) => `${c.device} ${c.label}`).sort()).toEqual([
      'emulator-5554 a.flow',
      'emulator-5554 b.flow',
      'emulator-5556 a.flow',
      'emulator-5556 b.flow',
    ]);
  });

  it('gives each lane its own account, by {lane} and {serial} in a value', async () => {
    flow('a.flow', 'param WHO\nassert text="${WHO}" timeoutMs=200');
    const { record } = await run('--device', 'emulator-5556', '--param', 'WHO=qa+{lane}-{serial}');
    expect(record.cases[0]?.attempts[0]?.failure?.message).toContain('qa+1-emulator-5556');
  });

  it('keeps no secret its files hold as they are, in a lane’s record, the merged one or a line it says', async () => {
    const LISTED = 'fake-listed-4242';
    const PIN = 'fake-pin-7777';
    given = [LISTED];
    flow(
      'a.flow',
      `secret PIN\nopen_link "app://x?pin=\${PIN}"\nopen_link "app://x?token=${LISTED}"\nassert text="Ana sayfa"`,
    );
    flow(
      'b.flow',
      `secret PIN\nopen_link "app://x?pin=\${PIN}"\nassert text="${PIN} ${LISTED}" timeoutMs=200`,
    );
    const { record, artifacts } = await run(
      '--device',
      'emulator-5554',
      '--device',
      'emulator-5556',
      '--param',
      `PIN=${PIN}`,
    );
    const files = readdirSync(artifacts, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => join(f.parentPath, f.name));
    const said = [...files.map((f) => [f, readFileSync(f, 'utf8')]), ['its lines', out.join('\n')]];
    expect(said.filter(([, text]) => [LISTED, PIN].some((v) => text?.includes(v)))).toEqual([]);
    // the steps ran and are kept, with the values hidden, by the lane that ran them and in the run's own record
    const lines = (r: RunRecord) =>
      r.cases.flatMap((c) => [
        ...(c.steps ?? []).map((st) => st.step),
        ...c.attempts.flatMap((a) => a.failure?.step ?? []),
      ]);
    const hidden = ['open_link "app://x?token=•••"', 'assert text="••• •••" timeoutMs=200'];
    const lanes = files.filter((f) => /lane-\d+\/run\.json$/.test(f));
    expect(
      lanes.flatMap((f) => lines(RunRecord.parse(JSON.parse(readFileSync(f, 'utf8'))))),
    ).toEqual(expect.arrayContaining(hidden));
    expect(lines(record)).toEqual(expect.arrayContaining(hidden));
    expect(record.cases.map((c) => [c.label, c.outcome]).sort()).toEqual([
      ['a.flow', 'passed'],
      ['b.flow', 'failed'],
    ]);
  });

  it('records in each lane with --video, where its device has a recorder', async () => {
    flow('a.flow', 'assert text="Ana sayfa"');
    const { record } = await run('--device', 'emulator-5556', '--video', 'always');
    expect(record.cases.map((c) => c.outcome)).toEqual(['passed']);
    expect(out.join('\n')).toContain('no video on emulator-5556: this fake has no recorder');
  });

  it('refuses what two lanes cannot share, before a lane starts', async () => {
    flow('a.flow', 'assert text="Ana sayfa"');
    const refused = (...words: string[]) =>
      testCommand(
        [flows, '--parallel', '--artifacts', join(dir, 'artifacts'), ...words],
        () =>
          new ServerContext(DEFAULT_POLICY, [], {
            ...(words.includes('--update-baselines') && { updateBaselines: true }),
          }),
        (line) => out.push(line),
        [process.execPath, child],
      );
    await expect(refused('--update-baselines')).rejects.toThrow(/two lanes would write one file/);
    await expect(refused('--device', 'emulator-5554', '--device', 'emulator-5554')).rejects.toThrow(
      /named twice/,
    );
    await expect(refused('--device', 'pool:ios:2', '--each-device')).rejects.toThrow(/alike/);
    // a usage error, said before anything opens
    await expect(refused('--measure', '--retries', '1')).resolves.toBe(2);
    await expect(refused('--measure', '--video', 'on-failure')).rejects.toThrow(/not recorded/);
    expect(out.filter((l) => l.startsWith('['))).toEqual([]);
  });
});
