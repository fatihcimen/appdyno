import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DeviceProvider } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, ServerContext } from '../../src/index.js';
import { runFacts, toolsOf } from '../../src/flow/test-record.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';

/** No CI's variables: the facts of a run on a person's Mac. */
const HERE: NodeJS.ProcessEnv = { PATH: process.env.PATH };

/** A repository of one commit on `main`, with `origin` at `remote` where one is given. */
function repoAt(remote?: string) {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-repo-'));
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args],
      { cwd: dir, stdio: 'ignore' },
    );
  git('init', '-q', '-b', 'main');
  git('commit', '-q', '--no-verify', '--allow-empty', '-m', 'one');
  if (remote) git('remote', 'add', 'origin', remote);
  return dir;
}

describe("what a run's record says of where it ran", () => {
  const ctx = new ServerContext(DEFAULT_POLICY, []);

  it("names the repository's address, never a token a CI checkout put in it", () => {
    const token = 'ghs_0123456789abcdef';
    const facts = runFacts(ctx, repoAt(`https://x-access-token:${token}@github.com/o/r.git`), HERE);
    expect(facts.repo).toMatchObject({
      branch: 'main',
      dirty: false,
      remote: 'https://github.com/o/r.git',
    });
    expect(JSON.stringify(facts)).not.toContain(token);
    expect(runFacts(ctx, repoAt('git@github.com:o/r.git'), HERE).repo?.remote).toBe(
      'git@github.com:o/r.git',
    );
  });

  it('keeps the commit of a repository with no origin', () => {
    const { repo } = runFacts(ctx, repoAt(), HERE);
    expect(repo?.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(repo && 'remote' in repo).toBe(false);
  });

  it("asks each device's driver for its tools once, and leaves out what one cannot say", async () => {
    let asked = 0;
    const driving = (serial: string, tools?: DeviceProvider['tools']): DeviceProvider => ({
      list: () => Promise.resolve([]),
      handles: (s) => s === serial,
      open: () => new FakeDevice(serial),
      ...(tools && { tools }),
    });
    const of = toolsOf(
      new ServerContext(DEFAULT_POLICY, [
        driving('a', () => {
          asked++;
          return Promise.resolve({ adb: '37.0.1-15733141' });
        }),
        driving('b', () => Promise.reject(new Error('no xcodebuild'))),
        driving('c'),
      ]),
    );
    expect([await of('a'), await of('a')]).toEqual([
      { adb: '37.0.1-15733141' },
      { adb: '37.0.1-15733141' },
    ]);
    expect(asked).toBe(1);
    expect([await of('b'), await of('c')]).toEqual([{}, {}]);
  });
});
