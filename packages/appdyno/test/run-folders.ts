import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** A run's folder whose record holds a file for each line that runs it alone, under a folder with a space in its name. */
export const runIn = (...reruns: string[]) =>
  recordIn(join(mkdtempSync(join(tmpdir(), 'appdyno-hub-run-')), 'My Flows'), reruns);

/** The same under the folder `at`, as a run in a project leaves it; `named`: what the window's list says of each. */
export function recordIn(
  at: string,
  reruns: string[],
  named: { label?: string; device?: string } = {},
) {
  const folder = join(at, 'appdyno-artifacts');
  mkdirSync(folder, { recursive: true });
  const none = {
    shots: 0,
    painted: 0,
    videos: 0,
    trees: 0,
    logs: 0,
    crashes: 0,
    hars: 0,
    bytes: 0,
  };
  const record = {
    schema: 1,
    id: '20261118T101500Z-0001',
    began: '2026-11-18T10:15:00.000Z',
    ended: '2026-11-18T10:15:42.000Z',
    verdict: 'FAIL',
    why: ['1 failed'],
    command: ['appdyno', 'test', 'flows'],
    tool: { version: '1.4.0' },
    host: { os: 'darwin 25.6.0', arch: 'arm64', load1: 1 },
    devices: [],
    cases: reruns.map((rerun, i) => ({
      device: 'S',
      file: `/f/${String(i)}.flow`,
      label: 'a.flow',
      outcome: 'failed',
      ms: 900,
      start: { changed: {} },
      attempts: [{ n: 1, outcome: 'failed', ms: 900, evidence: {} }],
      rerun,
      ...named,
    })),
    contents: { ...none, secretsListed: 0 },
  };
  writeFileSync(join(folder, 'run.json'), JSON.stringify(record));
  return folder;
}

/** A project under a folder with a space in its name: a flow's file, a file of values, and what its own file says. */
export function projectIn(says?: string) {
  const root = join(realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-hub-run-'))), 'My App');
  mkdirSync(join(root, '.appdyno'), { recursive: true });
  mkdirSync(join(root, 'flows'));
  if (says !== undefined) writeFileSync(join(root, '.appdyno', 'test.json'), says);
  const [flow, env] = [join(root, 'flows', 'a.flow'), join(root, 'ci.env')];
  writeFileSync(flow, 'open\n');
  writeFileSync(env, 'KEY=value\n');
  return { root, flow, env };
}
