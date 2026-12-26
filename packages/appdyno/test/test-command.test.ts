import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DeviceProvider } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { annotates, testCommand } from '../src/test-command.js';

/** A run's folder as a part of a split left it: one file that passed, and `videos` it holds. */
function partIn(dir: string, i: number, n: number, videos = 0) {
  const label = `f${i}.flow`;
  const record = {
    schema: 1,
    id: `20261116T101500Z-000${i}`,
    began: '2026-11-16T10:15:00.000Z',
    ended: '2026-11-16T10:15:42.000Z',
    verdict: 'PASS',
    why: [],
    command: ['appdyno', 'test', 'flows', '--shard', `${i}/${n}`],
    shard: { i, n },
    left: [],
    tool: { version: '1.3.0' },
    host: { os: 'darwin 25.6.0', arch: 'arm64', load1: 1 },
    repo: { commit: 'c'.repeat(40), dirty: false },
    devices: [],
    cases: [
      {
        device: 'emulator-5554',
        file: `flows/${label}`,
        label,
        outcome: 'passed',
        ms: 900,
        start: { changed: {} },
        attempts: [{ n: 1, outcome: 'passed', ms: 900, evidence: {} }],
        rerun: `appdyno test flows/${label} --device emulator-5554`,
      },
    ],
    contents: {
      shots: 0,
      painted: 0,
      videos,
      trees: 0,
      logs: 0,
      crashes: 0,
      hars: 0,
      bytes: 0,
      secretsListed: 0,
    },
  };
  const part = join(dir, `part-${i}`);
  mkdirSync(part, { recursive: true });
  writeFileSync(join(part, 'run.json'), JSON.stringify(record));
  for (let k = 1; k <= videos; k++) writeFileSync(join(part, `clip-${k}.mp4`), 'a video');
  return part;
}

/** The `i`th of two parts, in `dir`, whose file the gate measured to `outcome`, with what `over` sets on its case. */
function measuredIn(dir: string, i: number, outcome: string, over: Record<string, unknown> = {}) {
  const part = partIn(dir, i, 2);
  const file = join(part, 'run.json');
  const r = JSON.parse(readFileSync(file, 'utf8')) as { cases: Record<string, unknown>[] };
  r.cases[0] = {
    ...r.cases[0],
    measured: { scenario: `journey-f${i}`, outcome, reasons: ['x'] },
    ...over,
  };
  writeFileSync(file, JSON.stringify(r));
  return part;
}

describe('appdyno test, of runs that are already there', () => {
  let dir: string;
  let out: string[];
  let errors: string[];
  /** No device is opened by any of these. */
  const run = (...words: string[]) =>
    testCommand(
      words,
      () => {
        throw new Error('a context was opened');
      },
      (line) => errors.push(line),
      [],
    );
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-test-command-'));
    out = [];
    errors = [];
    vi.spyOn(console, 'log').mockImplementation((line: string) => out.push(line));
  });
  afterEach(() => vi.restoreAllMocks());

  it('merges the parts of a split and exits 0, with the verdict and the page said', async () => {
    const whole = join(dir, 'whole');
    const code = await run('merge', partIn(dir, 1, 2), partIn(dir, 2, 2), '--out', whole);
    expect(code).toBe(0);
    expect(out[0]).toBe('PASS: 2 passed, 0 flaky, 0 failed on 1 device in 42s');
    expect(out.at(-1)).toBe(`report: ${join(whole, 'index.html')}`);
    expect(existsSync(join(whole, 'junit.xml'))).toBe(true);
  });

  it("writes the merged run's SARIF log where --sarif names a file, and none unasked", async () => {
    const [whole, sarif] = [join(dir, 'whole'), join(dir, 'scan', 'appdyno.sarif')];
    const parts = [partIn(dir, 1, 2), partIn(dir, 2, 2)];
    expect(await run('merge', ...parts, '--out', whole)).toBe(0);
    expect(existsSync(sarif)).toBe(false);
    expect(await run('merge', ...parts, '--out', whole, '--sarif', sarif)).toBe(0);
    const log = JSON.parse(readFileSync(sarif, 'utf8')) as {
      version: string;
      runs: { tool: { driver: { name: string; version: string } }; results: unknown[] }[];
    };
    expect(log.version).toBe('2.1.0');
    expect(log.runs).toHaveLength(1);
    expect(log.runs[0]?.tool.driver).toMatchObject({ name: 'appdyno', version: '1.3.0' });
    expect(log.runs[0]?.results).toEqual([]);
  });

  it('exits 1 where a part is missing, and 2 where the folders cannot be one run, one is no run or none is named', async () => {
    const [one, three] = [partIn(dir, 1, 3), partIn(dir, 3, 3)];
    expect(await run('merge', one, three, '--out', join(dir, 'short'))).toBe(1);
    expect(out.join('\n')).toContain('because: shard 2/3 did not run');
    expect(await run('merge', one, one, '--out', join(dir, 'twice'))).toBe(2);
    expect(errors.at(-1)).toContain('f1.flow on emulator-5554');
    expect(await run('merge', one)).toBe(2);
    expect(errors.at(-1)).toContain('usage: appdyno test merge <dir>... --out dir');
    // a folder that holds no run is a wrong argument too
    expect(await run('merge', one, dir, '--out', join(dir, 'none'))).toBe(2);
    expect(errors.at(-1)).toBe(`no run.json in ${dir}: it is not a test run's folder`);
  });

  it('exits 3 where the gate could not decide a file a part measured, and 1 where it calls one slower', async () => {
    const measured = (i: number, outcome: string, over: Record<string, unknown> = {}, at = dir) =>
      measuredIn(at, i, outcome, over);
    const [undecided, slower] = [measured(1, 'inconclusive'), measured(2, 'regression')];
    const plain = partIn(join(dir, 'plain'), 2, 2);
    const read = (out: string, f: string) => readFileSync(join(dir, out, f), 'utf8');
    expect(await run('merge', undecided, plain, '--out', join(dir, 'a'))).toBe(3);
    expect(out[0]?.split('\n')).toEqual([
      'INCONCLUSIVE: 2 passed, 0 flaky, 0 failed on 1 device in 42s',
      'INCONCLUSIVE emulator-5554 f1.flow: x',
    ]);
    expect(read('a', 'junit.xml')).toContain(
      '<testcase name="f1.flow (measure)" classname="emulator-5554" time="0.000">\n      <skipped message="inconclusive: x"/>',
    );
    expect(read('a', 'index.html')).toContain('<span class="flaky">measured: inconclusive</span>');
    expect(await run('merge', undecided, slower, '--out', join(dir, 'b'))).toBe(1);
    expect(out.join('\n')).toContain('because: 1 measured slower');
    expect(read('b', 'junit.xml')).toContain(
      '<testcase name="f2.flow (measure)" classname="emulator-5554" time="0.000">\n      <failure message="x">x</failure>',
    );
    expect(read('b', 'junit.xml')).toContain('failures="1" errors="0" skipped="1"');
    expect(read('b', 'index.html')).toContain('<span class="bad">measured: regression</span>');
    // a part's file a busy host kept from being measured: not run, skipped, and 3
    const busy = measured(2, 'inconclusive', { outcome: 'not_run' }, join(dir, 'busy'));
    expect(await run('merge', partIn(join(dir, 'one'), 1, 2), busy, '--out', join(dir, 'c'))).toBe(
      3,
    );
    expect(read('c', 'verdict.txt')).toMatch(
      /^INCONCLUSIVE: 1 passed, 0 flaky, 0 failed, 1 not run /,
    );
    expect(read('c', 'junit.xml')).toContain('<skipped message="inconclusive: x"/>');
    expect(read('c', 'junit.xml')).not.toContain('<failure');
  });

  it('exits 1 where a part stopped before a file of its own, and says of an older part that it cannot tell', async () => {
    const [one, two] = [partIn(dir, 1, 2), partIn(dir, 2, 2)];
    const file = join(one, 'run.json');
    const { left: _left, ...old } = JSON.parse(readFileSync(file, 'utf8')) as { left?: string[] };
    writeFileSync(file, JSON.stringify(old));
    expect(await run('merge', one, two, '--out', join(dir, 'old'))).toBe(0);
    expect(out[0]).toContain(
      '\nNOTE shard 1/2 may have files that did not run: recorded by an earlier version, which does not say',
    );
    writeFileSync(file, JSON.stringify({ ...old, left: ['f3.flow on emulator-5554'] }));
    expect(await run('merge', one, two, '--out', join(dir, 'short'))).toBe(1);
    expect(out.join('\n')).toContain('because: shard 1/2 stopped before f3.flow on emulator-5554');
    expect(readFileSync(join(dir, 'short', 'junit.xml'), 'utf8')).toContain('<failure ');
  });

  it('takes --inconclusive as test does: an undecided merge exits 1 or 0 by it, one a busy host kept from running stays 3 under pass', async () => {
    const parts = [measuredIn(dir, 1, 'inconclusive'), partIn(join(dir, 'plain'), 2, 2)];
    const merged = (as: string) =>
      run('merge', ...parts, '--out', join(dir, as), '--inconclusive', as);
    expect([await merged('fail'), await merged('pass')]).toEqual([1, 0]);
    // the verdict and JUnit stay as they were: the flag decides the exit alone
    expect(readFileSync(join(dir, 'pass', 'verdict.txt'), 'utf8')).toMatch(/^INCONCLUSIVE: /);
    expect(readFileSync(join(dir, 'pass', 'junit.xml'), 'utf8')).toContain(
      '<skipped message="inconclusive: x"/>',
    );
    const busy = measuredIn(join(dir, 'busy'), 2, 'inconclusive', { outcome: 'not_run' });
    const one = partIn(join(dir, 'one'), 1, 2);
    expect(await run('merge', one, busy, '--out', join(dir, 'c'), '--inconclusive', 'pass')).toBe(
      3,
    );
    expect(await run('merge', one, busy, '--out', join(dir, 'd'), '--inconclusive', 'fail')).toBe(
      1,
    );
    expect(await run('merge', one, busy, '--out', join(dir, 'e'), '--inconclusive', 'maybe')).toBe(
      2,
    );
    expect(errors.at(-1)).toContain('[--inconclusive fail|pass]');
    expect(existsSync(join(dir, 'e'))).toBe(false);
  });

  it('exits 2 for an --inconclusive that is neither fail nor pass, or a --remeasure past 3, before it looks for a file', async () => {
    expect(await run(join(dir, 'none'), '--measure', '--inconclusive', 'maybe')).toBe(2);
    expect(await run(join(dir, 'none'), '--measure', '--min-samples', '0')).toBe(2);
    expect(errors.at(-1)).toContain('[--remeasure N] [--inconclusive fail|pass]');
    for (const n of ['4', '-1', '1.5', 'once'])
      expect(await run(join(dir, 'none'), '--measure', `--remeasure=${n}`), n).toBe(2);
  });

  it('exits 2 for a --video that is not off, on-failure or always, before it looks for a file', async () => {
    expect(await run(join(dir, 'none'), '--video', 'sometimes')).toBe(2);
    expect(errors.at(-1)).toContain('[--video off|on-failure|always]');
  });

  it('exits 1 for a file it could not clean up after, though the file passed', async () => {
    const [one, two] = [partIn(dir, 1, 2), partIn(dir, 2, 2)];
    const file = join(two, 'run.json');
    const record = JSON.parse(readFileSync(file, 'utf8')) as { cases: Record<string, unknown>[] };
    for (const c of record.cases)
      c.cleanup = { ok: false, failed: ['put back failed: dark_mode (was off): it reads on'] };
    writeFileSync(file, JSON.stringify(record));
    expect(await run('merge', one, two, '--out', join(dir, 'left'))).toBe(1);
    expect(out.join('\n')).toContain('because: 1 cleanup failed');
  });

  it('says what a folder holds, and packs none with a video until told which way', async () => {
    const part = partIn(dir, 1, 1, 2);
    expect(await run('share', part)).toBe(0);
    expect(out[0]).toMatch(/^This folder holds:\n {2}2 videos, NOT painted/);
    const zip = join(dir, 'run.zip');
    expect(await run('share', part, '--zip', zip)).toBe(2);
    expect(errors.at(-1)).toContain('--without video');
    expect(await run('share', part, '--zip', zip, '--without', 'video')).toBe(0);
    expect(out.at(-1)).toBe(`packed in ${zip}`);
    expect(existsSync(zip)).toBe(true);
    expect(await run('share')).toBe(2);
  });

  it("writes the pull request's text again", async () => {
    const body = join(dir, 'body.md');
    expect(await run('comment', partIn(dir, 1, 1), '--out', body)).toBe(0);
    expect(readFileSync(body, 'utf8')).toContain('## appdyno test: PASS');
    expect(out.at(-1)).toBe(body);
  });

  it('exits 2 for a shard that is no part of a split, before it looks for a file', async () => {
    for (const words of ['0/2', '3/2', 'two'])
      expect(await run(join(dir, 'none'), '--shard', words), words).toBe(2);
    expect(errors.at(-1)).toContain('usage: appdyno test <dir or files>');
  });

  it('exits 2 for timings it cannot read, before it opens a device', async () => {
    writeFileSync(join(dir, 'timings.json'), '["a.flow"]');
    for (const file of [join(dir, 'timings.json'), join(dir, 'none.json')])
      expect(await run(join(dir, 'none'), '--shard', '1/2', '--timings', file), file).toBe(2);
    expect(errors.at(-1)).toContain(`--timings ${join(dir, 'none.json')}`);
  });
});

describe('appdyno test, stopped', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('puts back once and exits 130, a second signal of the other kind starting nothing more', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-test-stop-'));
    writeFileSync(join(dir, 'a.flow'), 'app dev.app\nassert text="Ana sayfa"\n');
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    const ctx = new ServerContext(DEFAULT_POLICY, [], { tool: 'appdyno test', app: 'dev.app' });
    const running = testCommand(
      [dir, '--artifacts', join(dir, 'out')],
      () => ctx,
      () => undefined,
      [],
    );
    // as the hub's Stop and then a runner's own end would come
    process.emit('SIGINT');
    process.emit('SIGTERM');
    await running;
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(130));
    expect(exit).toHaveBeenCalledOnce();
  });
});

describe('appdyno test, in a GitHub Actions job', () => {
  let dir: string;
  let out: string[];
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-test-annotations-'));
    out = [];
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    vi.stubEnv('GITHUB_ACTIONS', '');
    vi.stubEnv('APPDYNO_NO_ANNOTATIONS', '');
    vi.spyOn(console, 'log').mockImplementation((line: string) => out.push(line));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  /** A file whose one step fails, run on a device that is there: the lines the run printed that GitHub reads. */
  const failing = async (...flags: string[]) => {
    const file = join(dir, 'a.flow');
    writeFileSync(file, 'app dev.app\nassert text="Nowhere" timeoutMs=100\n');
    const device = new FakeDevice();
    const provider: DeviceProvider = {
      list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
      handles: () => true,
      open: () => device,
    };
    const ctx = new ServerContext(DEFAULT_POLICY, [provider], {
      tool: 'appdyno test',
      app: 'dev.app',
    });
    const code = await testCommand(
      [file, '--artifacts', join(dir, 'out'), ...flags],
      () => ctx,
      () => undefined,
      [],
    );
    expect(code).toBe(1);
    return { file: realpathSync(file), commands: out.filter((line) => line.startsWith('::')) };
  };

  it('prints an error for the step that failed, at its file and line, after the run has said its counts', async () => {
    vi.stubEnv('GITHUB_ACTIONS', 'true');
    const { file, commands } = await failing();
    expect(commands).toHaveLength(1);
    // the flow is outside this repository: by its whole path, which holds no comma or colon here
    expect(commands[0]).toMatch(
      /^::error file=[^,]+,line=2,title=appdyno%3A a\.flow failed on [^:]+::line 2, step 1: /,
    );
    expect(commands[0]).toContain(`file=${file},`);
    expect(out.at(-1)).toBe(commands[0]);
    expect(out.at(-2)).toBe('0 passed, 0 flaky, 1 failed');
  });

  it('prints none outside such a job, nor with --no-annotations or APPDYNO_NO_ANNOTATIONS=1', async () => {
    expect((await failing()).commands).toEqual([]);
    vi.stubEnv('GITHUB_ACTIONS', 'true');
    expect((await failing('--no-annotations')).commands).toEqual([]);
    vi.stubEnv('APPDYNO_NO_ANNOTATIONS', '1');
    expect((await failing()).commands).toEqual([]);
    expect(annotates({ GITHUB_ACTIONS: 'true' })).toBe(true);
    expect(annotates({ GITHUB_ACTIONS: 'true' }, true)).toBe(false);
    expect(annotates({ GITHUB_ACTIONS: 'true', APPDYNO_NO_ANNOTATIONS: '1' })).toBe(false);
    expect(annotates({ GITHUB_ACTIONS: '1' })).toBe(false);
    expect(annotates({})).toBe(false);
  });
});
