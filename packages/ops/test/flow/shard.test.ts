import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunRecord } from '@appdyno/flows';
import { shardOf } from '../../src/index.js';
import { readRun } from '../../src/flow/share.js';
import { inShard } from '../../src/flow/shard.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { flowsFor, flowHelpers } from './harness.js';

const same = (name: string) => name;

describe('a split of files', () => {
  const names = ['b/x.flow', 'a.flow', 'Z.flow', 'ç.flow', 'a/x.flow', 'c.flow', 'b.flow'];
  const parts = (all: string[], n: number) =>
    Array.from({ length: n }, (_, k) => inShard(all, same, { i: k + 1, n }));

  it('puts every file in exactly one part', () => {
    for (const n of [1, 2, 3, 7]) expect(parts(names, n).flat().sort()).toEqual([...names].sort());
  });

  it('is the same whatever order the files came in, and keeps that order within a part', () => {
    const turned = names.toReversed();
    expect(parts(turned, 3).map((p) => [...p].sort())).toEqual(
      parts(names, 3).map((p) => [...p].sort()),
    );
    expect(inShard(names, same, { i: 1, n: 2 })).toEqual([
      'b/x.flow',
      'Z.flow',
      'ç.flow',
      'a/x.flow',
    ]);
  });

  it('leaves a part empty where there are more parts than files', () => {
    expect(parts(['a.flow', 'b.flow'], 4).map((p) => p.length)).toEqual([1, 1, 0, 0]);
  });

  it('deals by time, the longest first to the part with least so far, the same for one file of timings', () => {
    const timings = { 'a.flow': 600, 'b.flow': 500, 'c.flow': 400, 'd.flow': 300, 'e.flow': 100 };
    const all = Object.keys(timings).toReversed();
    const split = Array.from({ length: 2 }, (_, k) =>
      inShard(all, same, { i: k + 1, n: 2 }, timings),
    );
    // 600 to 1; 500 to 2; 400 to 2 (500 < 600); 300 to 1 (600 < 900); 100 to 1 (900 = 900, the first)
    expect(split.map((p) => [...p].sort())).toEqual([
      ['a.flow', 'd.flow', 'e.flow'],
      ['b.flow', 'c.flow'],
    ]);
    expect(split[0]).toEqual(['e.flow', 'd.flow', 'a.flow']);
    expect(
      Array.from({ length: 2 }, (_, k) => inShard(all, same, { i: k + 1, n: 2 }, timings)),
    ).toEqual(split);
  });

  it('counts a file no run timed as the middle of those it did, and ties by name', () => {
    const timings = { 'a.flow': 100, 'b.flow': 300, 'c.flow': 200 };
    const all = ['new.flow', 'a.flow', 'b.flow', 'c.flow'];
    // b 300 to 1; c 200 and new 200 (the middle) by name: c to 2, new to 2 (200 < 300); a 100 to 1 (300 < 400)
    expect(inShard(all, same, { i: 1, n: 2 }, timings)).toEqual(['a.flow', 'b.flow']);
    expect(inShard(all, same, { i: 2, n: 2 }, timings)).toEqual(['new.flow', 'c.flow']);
    for (const n of [1, 3, 5])
      expect(
        Array.from({ length: n }, (_, k) => inShard(all, same, { i: k + 1, n }, timings))
          .flat()
          .sort(),
      ).toEqual([...all].sort());
  });

  it('splits as in turn where no file has a time', () => {
    for (const n of [2, 3])
      expect(
        Array.from({ length: n }, (_, k) => inShard(names, same, { i: k + 1, n }, {})),
      ).toEqual(parts(names, n));
  });

  it('reads i/n, from 1, and nothing else', () => {
    expect(shardOf('2/4')).toEqual({ i: 2, n: 4 });
    for (const words of ['0/4', '5/4', '2', '2/', 'a/b', '1/0', '-1/2', '1/2/3'])
      expect(shardOf(words), words).toBeUndefined();
  });
});

describe('a part of a test run', () => {
  let dir: string;
  let device: FakeDevice;
  const { context } = flowHelpers(
    () => device,
    () => dir,
  );
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-shard-'));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    device = new FakeDevice();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  /** Two folders with a file of one name in each, and one more: what a part runs of them. */
  const run = async (i: number, n: number, timings?: Record<string, number>) => {
    const files = ['a/smoke.flow', 'b/smoke.flow', 'c.flow'].map((f) => {
      mkdirSync(join(dir, 'flows', f, '..'), { recursive: true });
      writeFileSync(join(dir, 'flows', f), 'app dev.app\nopen_link "app://x"\n');
      return join(dir, 'flows', f);
    });
    // the project's root, so that its setup is every file's
    mkdirSync(join(dir, 'flows', '.appdyno'), { recursive: true });
    writeFileSync(join(dir, 'flows', '_setup.flow'), 'open_link "app://setup"\n');
    const artifacts = join(dir, `part-${i}`);
    const lines: string[] = [];
    const r = await flowsFor(context()).test({
      files,
      devices: [],
      artifacts,
      shard: { i, n },
      ...(timings && { timings }),
      log: (l) => lines.push(l),
    });
    return { ...r, lines, artifacts, xml: readFileSync(join(artifacts, 'junit.xml'), 'utf8') };
  };

  it('runs its files alone, each named as in the whole run, and says which part it is', async () => {
    const one = await run(1, 2);
    const two = await run(2, 2);
    expect(one.record.cases.map((c) => c.label)).toEqual(['a/smoke.flow', 'c.flow']);
    expect(two.record.cases.map((c) => c.label)).toEqual(['b/smoke.flow']);
    for (const c of [...one.record.cases, ...two.record.cases]) {
      expect(c.out, c.label).toContain('setup 1. open_link "app://setup"');
      expect(c.start.setup, c.label).toEqual([join(dir, 'flows', '_setup.flow')]);
    }
    expect(one.record.shard).toEqual({ i: 1, n: 2 });
    expect(one.lines[0]).toBe('shard 1/2: 2 of 3 files');
    expect(one.xml).toContain('<testsuites name="shard 1/2" tests="2"');
    expect(one.xml).toContain('<property name="appdyno.shard" value="1/2"/>');
    expect(readFileSync(join(one.artifacts, 'verdict.txt'), 'utf8')).toMatch(
      /^PASS: 2 passed, 0 flaky, 0 failed on 1 device in \d+s, shard 1\/2\n/,
    );
    expect(readFileSync(join(one.artifacts, 'index.html'), 'utf8')).toContain('shard 1/2');
  });

  it('deals its files by the times it was given, and says how many had one', async () => {
    const one = await run(1, 2, { 'c.flow': 9_000, 'a/smoke.flow': 10 });
    expect(one.record.cases.map((c) => c.label)).toEqual(['c.flow']);
    expect(one.lines[0]).toBe('shard 1/2: 1 of 3 files, dealt by time (2 of the 3 timed)');
  });

  it('passes with nothing run where no file falls to it, and opens no device', async () => {
    const r = await run(4, 4);
    expect(r.passed).toBe(true);
    expect(r.record).toMatchObject({
      verdict: 'PASS',
      cases: [],
      devices: [],
      shard: { i: 4, n: 4 },
    });
    expect(r.lines[0]).toBe('shard 4/4: 0 of 3 files');
    expect(device.calls).toEqual([]);
    expect(existsSync(join(r.artifacts, 'run.json'))).toBe(true);
    expect(r.xml).toContain('<testsuites name="shard 4/4" tests="0"');
    expect(readFileSync(join(r.artifacts, 'verdict.txt'), 'utf8')).toContain(
      'NOTE no file fell to shard 4/4: the others have all 3\n',
    );
  });

  it('keeps what it has left to run in its record, so that one that is killed is no pass', async () => {
    const kept: RunRecord[] = [];
    const send = device.openUrl.bind(device);
    // what is on the disk as a file goes, which is all a killed run leaves
    device.openUrl = async (...words) => {
      const file = join(dir, 'part-1', 'run.json');
      if (existsSync(file)) kept.push(readRun(join(dir, 'part-1')));
      return send(...words);
    };
    const { record } = await run(1, 2);
    expect(kept.at(-1)).toMatchObject({
      verdict: 'FAIL',
      why: [`stopped before c.flow on ${device.serial}`],
      left: [`c.flow on ${device.serial}`],
      split: ['a/smoke.flow', 'b/smoke.flow', 'c.flow'],
    });
    expect(record).toMatchObject({ verdict: 'PASS', why: [], left: [] });
  });
});
