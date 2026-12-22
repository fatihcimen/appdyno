import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRun, shareLines, type RunRecord } from '@appdyno/ops';
import { describe, expect, it } from 'vitest';
import { runPageOf } from '../src/window-run.js';

const go = (outcome: 'passed' | 'failed', evidence = {}) => ({ n: 1, outcome, ms: 1, evidence });

/** A run's folder, under a folder with a space in its name, of a file that passed and one that failed after it. */
function runIn() {
  const folder = join(mkdtempSync(join(tmpdir(), 'appdyno-window-run-')), 'My Flows', 'out');
  mkdirSync(join(folder, 'S', 'b.flow'), { recursive: true });
  const kept = { shot: 'S/b.flow/screen.jpg', tree: 'S/b.flow/tree.json', log: 'S/b.flow/log.txt' };
  for (const file of Object.values(kept)) writeFileSync(join(folder, file), 'x');
  // a stopped run's last video, which its record never named
  writeFileSync(join(folder, 'S', 'b.flow', 'video.mov'), 'x');
  const at = '2026-11-18T10:15:00.000Z';
  const file = (label: string, outcome: 'passed' | 'failed', evidence = {}) => ({
    device: 'S',
    file: `/f/${label}`,
    label,
    outcome,
    ms: 1,
    start: { changed: {} },
    attempts: [go(outcome, evidence)],
    rerun: `appdyno test /f/${label} --device S`,
  });
  const record = {
    schema: 1,
    id: '20261118T101500Z-0001',
    began: at,
    ended: at,
    verdict: 'FAIL',
    why: ['1 failed'],
    command: ['appdyno', 'test', '/f'],
    tool: { version: '1.4.0' },
    host: { os: 'darwin', arch: 'arm64', load1: 1 },
    devices: [],
    cases: [file('a.flow', 'passed'), file('b.flow', 'failed', kept)],
    contents: {
      shots: 1,
      painted: 0,
      videos: 0,
      trees: 1,
      logs: 1,
      crashes: 0,
      hars: 0,
      bytes: 3,
      secretsListed: 0,
    },
  };
  writeFileSync(join(folder, 'run.json'), JSON.stringify(record));
  return folder;
}

describe("the run page's facts", () => {
  it('are the verdict, the files to look at first, and what the folder holds as test share says it', () => {
    const folder = runIn();
    expect(runPageOf(folder)).toEqual({
      folder,
      verdict: 'FAIL',
      said: 'Some failed',
      passed: 1,
      all: 2,
      cases: [
        { n: 1, label: 'b.flow', device: 'S', outcome: 'failed', look: true },
        { n: 0, label: 'a.flow', device: 'S', outcome: 'passed', look: false },
      ],
      holds: shareLines(readRun(folder)),
      // the video the record never named is counted, as it would go in a copy
      kinds: { video: 1, logs: 1, trees: 1 },
    });
  });

  it('say why, where every file it holds passed and the run still did not', () => {
    const folder = runIn();
    const file = join(folder, 'run.json');
    const r = JSON.parse(readFileSync(file, 'utf8')) as RunRecord;
    const write = (over: Partial<RunRecord>) =>
      writeFileSync(file, JSON.stringify({ ...r, cases: r.cases.slice(0, 1), ...over }));
    const half = ['shard 2/2 did not run'];
    write({ why: half });
    expect(runPageOf(folder)).toMatchObject({
      verdict: 'FAIL',
      said: 'Run incomplete',
      because: half[0],
      passed: 1,
      all: 1,
    });
    write({ why: ['failed by --fail-on-flaky: 1 flaky'] });
    expect(runPageOf(folder)).toMatchObject({
      because: 'The run was set to fail on a flaky file.',
    });
    write({
      verdict: 'PASS',
      why: [],
      notes: ['dev.app is not one build on ios: 1 (2) and 1 (3)'],
    });
    expect(runPageOf(folder)).toMatchObject({
      said: 'All passed',
      because: 'dev.app is not one build on ios: 1 (2) and 1 (3)',
    });
    // a measured file the gate could not decide, or called slower, by its first reason
    const gated = (outcome: string, reason: string) =>
      r.cases.slice(0, 1).map((c) => ({
        ...c,
        measured: { scenario: 'journey-cart', outcome, reasons: [reason] },
      }));
    write({ verdict: 'PASS', why: [], cases: gated('inconclusive', 'launch: too few samples') });
    expect(runPageOf(folder)).toMatchObject({
      verdict: 'INCONCLUSIVE',
      said: 'Measurement inconclusive',
      because: 'a.flow: launch: too few samples',
    });
    write({
      verdict: 'FAIL',
      why: ['1 measured slower'],
      cases: gated('regression', 'launch: 412 ms against 300 ms'),
    });
    expect(runPageOf(folder)).toMatchObject({
      verdict: 'FAIL',
      said: 'Measured slower',
      because: 'a.flow: launch: 412 ms against 300 ms',
    });
  });

  it("name a reproduction's videos alone as what a copy may leave out: its page goes whole", () => {
    const folder = runIn();
    writeFileSync(join(folder, 'repro.flow'), 'launch dev.app\n');
    writeFileSync(join(folder, 'index.html'), '<!DOCTYPE html>');
    expect(runPageOf(folder)).toMatchObject({ kinds: { video: 1 } });
    expect(Object.keys(runPageOf(folder).kinds ?? {})).toEqual(['video']);
  });

  it('say why, for a folder that holds no run', () => {
    const folder = join(tmpdir(), 'appdyno-no-run');
    expect(runPageOf(folder)).toEqual({
      folder,
      error: `no run.json in ${folder}: it is not a test run's folder`,
    });
  });
});
