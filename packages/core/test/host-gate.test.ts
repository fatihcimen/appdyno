import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { must } from '../src/must.js';
import { functionalRun, measureAlone, stateDir, thisOwner } from '../src/index.js';

const was = process.env.APPDYNO_STATE_DIR;
// a host of its own: another test's measures and runs are not this one's
beforeAll(() => {
  process.env.APPDYNO_STATE_DIR = mkdtempSync(join(tmpdir(), 'appdyno-host-'));
});
afterAll(() => {
  process.env.APPDYNO_STATE_DIR = was;
});

const host = (...under: string[]) => join(stateDir(), 'host', ...under);
const children: ChildProcess[] = [];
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

/** Another live process, written into `file` as its holder, as another `appdyno` would be. */
function heldBy(file: string, tool: string) {
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']);
  children.push(child);
  const pid = must(child.pid, "the child's pid");
  const started = execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], {
    encoding: 'utf8',
  }).trim();
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, JSON.stringify({ pid, started, tool, since: '10:02' }));
  return child;
}

const until = async (met: () => boolean) => {
  for (let i = 0; i < 400 && !met(); i++) await new Promise((r) => setTimeout(r, 50));
  expect(met()).toBe(true);
};

describe('the host gate', () => {
  it("is the measure's own for the command `appdyno measure` runs, by that measure's pid, and no other's", async () => {
    const measure = heldBy(host('measuring.lock'), 'appdyno measure');
    const said: string[] = [];
    const say = (l: string) => said.push(l);
    const soon = (p: Promise<unknown>) =>
      Promise.race([
        p.then(() => 'at once'),
        new Promise((r) => setTimeout(() => r('waits'), 1_500)),
      ]);
    process.env.APPDYNO_MEASURE_PID = String(measure.pid);
    try {
      const run = functionalRun('appdyno test');
      expect(await soon(run.next(say))).toBe('at once');
      run.end();
      expect(await soon(measureAlone('appdyno test', 60_000, say, () => Promise.resolve()))).toBe(
        'at once',
      );
      expect(said).toEqual([]);
      // another process's measure is waited for, whatever the variable says
      process.env.APPDYNO_MEASURE_PID = String(must(measure.pid, 'its pid') + 1);
      const other = functionalRun('appdyno test');
      const waited = other.next(say);
      await until(() => said.length > 0);
      expect(said[0]).toMatch(/^waiting while pid \d+ \(appdyno measure\) since 10:02 measures$/);
      measure.kill('SIGKILL');
      await waited;
      other.end();
    } finally {
      delete process.env.APPDYNO_MEASURE_PID;
    }
  });

  it('measures at once past a dead functional run, whose file goes, and waits for a live one', async () => {
    const dead = host('busy', '1-0.json');
    mkdirSync(host('busy'), { recursive: true });
    writeFileSync(
      dead,
      JSON.stringify({ ...thisOwner('appdyno test'), pid: spawnSync('true').pid }),
    );
    expect(
      await measureAlone(
        'appdyno mcp',
        5_000,
        () => undefined,
        () => Promise.resolve('measured'),
      ),
    ).toBe('measured');
    expect(existsSync(dead)).toBe(false);
    const lane = heldBy(host('busy', '2-0.json'), 'appdyno test');
    const said: string[] = [];
    let ran = false;
    const measured = measureAlone(
      'appdyno mcp',
      20_000,
      (l) => said.push(l),
      () => {
        ran = true;
        return Promise.resolve('measured');
      },
    );
    await until(() => said.length > 0);
    expect(said).toEqual([
      `waiting for the host to be quiet: pid ${String(lane.pid)} (appdyno test) since 10:02 runs functional files`,
    ]);
    expect(ran).toBe(false);
    lane.kill('SIGKILL');
    expect(await measured).toBe('measured');
    // the lock goes with the measure
    expect(existsSync(host('measuring.lock'))).toBe(false);
  });

  it('is inconclusive past its wait and measures nothing, as a host kept busy gives no number to judge', async () => {
    const lane = heldBy(host('busy', '3-0.json'), 'appdyno test');
    let ran = false;
    await expect(
      measureAlone(
        'appdyno mcp',
        600,
        () => undefined,
        () => {
          ran = true;
          return Promise.resolve();
        },
      ),
    ).rejects.toMatchObject({
      code: 'TIMEOUT',
      message: `inconclusive: host busy, pid ${String(lane.pid)} (appdyno test) since 10:02 runs functional files: nothing was measured`,
    });
    expect(ran).toBe(false);
    expect(existsSync(host('measuring.lock'))).toBe(false);
  });

  it('keeps one measure at a time, across processes, and lets a measure of this one in within its own', async () => {
    const other = heldBy(host('measuring.lock'), 'appdyno bench');
    const said: string[] = [];
    const second = measureAlone(
      'appdyno mcp',
      20_000,
      (l) => said.push(l),
      () => Promise.resolve('second'),
    );
    await until(() => said.length > 0);
    expect(said[0]).toBe(
      `waiting for the host to be quiet: pid ${String(other.pid)} (appdyno bench) since 10:02 measures`,
    );
    other.kill('SIGKILL');
    expect(await second).toBe('second');
    const inner = await measureAlone(
      'appdyno mcp',
      1_000,
      () => undefined,
      () =>
        measureAlone(
          'appdyno mcp',
          0,
          () => undefined,
          () => Promise.resolve('inner'),
        ),
    );
    expect(inner).toBe('inner');
  });

  it('has a functional run step aside before a file while another process measures, its file away meanwhile', async () => {
    const run = functionalRun('appdyno test');
    const mine = () =>
      existsSync(host('busy'))
        ? readdirSync(host('busy')).filter((f) => f.startsWith(`${process.pid}-`))
        : [];
    // nothing yet: a run that waits for its device runs nothing
    expect(mine()).toEqual([]);
    await run.next(() => undefined);
    expect(mine()).toHaveLength(1);
    const measuring = heldBy(host('measuring.lock'), 'appdyno mcp');
    const said: string[] = [];
    const next = run.next((l) => said.push(l));
    await until(() => said.length > 0);
    expect(said).toEqual([
      `waiting while pid ${String(measuring.pid)} (appdyno mcp) since 10:02 measures`,
    ]);
    expect(mine()).toEqual([]);
    measuring.kill('SIGKILL');
    await next;
    expect(mine()).toHaveLength(1);
    run.end();
    expect(mine()).toEqual([]);
  });
});
