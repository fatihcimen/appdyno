import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DeviceProvider } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, ServerContext } from '../../src/index.js';
import { repoPaths, rerunOf, rerunWords, runFacts, toolsOf } from '../../src/flow/test-record.js';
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
    const token = 'ghs_0123456789abcdef'; // gitleaks:allow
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

describe('how a report names a file where code is reviewed', () => {
  it("names it by the repository's root, from whatever folder under it the run was started in", () => {
    const repo = repoAt();
    mkdirSync(join(repo, 'e2e', 'flows'), { recursive: true });
    writeFileSync(join(repo, 'e2e', 'flows', 'a.flow'), 'app dev.app\n');
    const pathOf = repoPaths(join(repo, 'e2e'));
    expect(pathOf('flows/a.flow')).toBe('e2e/flows/a.flow');
    expect(pathOf(join(repo, 'e2e', 'flows', 'a.flow'))).toBe('e2e/flows/a.flow');
    // a file that is not there, as a merge of other machines' runs may name one: by its name all the same
    expect(pathOf('flows/gone.flow')).toBe('e2e/flows/gone.flow');
    expect(repoPaths(repo)('e2e/flows/a.flow')).toBe('e2e/flows/a.flow');
  });

  it('follows a link to the folder, as git names its root by where it is', () => {
    const repo = repoAt();
    mkdirSync(join(repo, 'flows'));
    writeFileSync(join(repo, 'flows', 'a.flow'), 'app dev.app\n');
    const link = join(mkdtempSync(join(tmpdir(), 'appdyno-link-')), 'project');
    symlinkSync(repo, link);
    expect(repoPaths(link)('flows/a.flow')).toBe('flows/a.flow');
  });

  it('names a file outside the repository whole, and one in no repository by the folder the run was started in', () => {
    const repo = repoAt();
    const bare = mkdtempSync(join(tmpdir(), 'appdyno-bare-'));
    mkdirSync(join(bare, 'flows'));
    writeFileSync(join(bare, 'flows', 'a.flow'), 'app dev.app\n');
    const whole = join(realpathSync(bare), 'flows', 'a.flow');
    expect(repoPaths(repo)(join(bare, 'flows', 'a.flow'))).toBe(whole);
    expect(repoPaths(bare)('flows/a.flow')).toBe('flows/a.flow');
    expect(repoPaths(join(bare, 'flows'))('../flows/a.flow')).toBe('a.flow');
    expect(repoPaths(join(bare, 'flows'))('../other.flow')).toBe(
      join(realpathSync(bare), 'other.flow'),
    );
  });
});

describe('the command that runs one file again', () => {
  it('is the run as it was asked: on video, measured, with a count or a re-measure that are not the default', () => {
    expect(rerunOf('a.flow', 'S', { video: 'on-failure' }).rerun).toBe(
      'appdyno test a.flow --device S --video on-failure',
    );
    expect(rerunOf('a.flow', 'S', { video: 'off' }).rerun).toBe('appdyno test a.flow --device S');
    // a run with the saved passcode off is run again with it off
    expect(rerunOf('a.flow', 'S', { noSetup: true, noPasscode: true }).rerun).toBe(
      'appdyno test a.flow --device S --no-setup --no-passcode',
    );
    expect(rerunOf('a.flow', 'S', { iterations: 5, remeasure: 1 }).rerun).toBe(
      'appdyno test a.flow --device S --measure',
    );
    expect(rerunOf('a.flow', undefined, { iterations: 8, remeasure: 0 }).rerun).toBe(
      'appdyno test a.flow --measure --iterations 8 --remeasure 0',
    );
    // a re-measure means nothing to a file not measured
    expect(rerunOf('a.flow', 'S', { remeasure: 0 }).rerun).toBe('appdyno test a.flow --device S');
  });

  it('gives its words back exactly, and nothing for a line it could not have written', () => {
    const file = "/Users/a/My Flows/it's $(x) `y` şöyle.flow";
    const { rerun } = rerunOf(file, 'emulator-5554', { envFile: "c i'.env" });
    expect(rerunWords(rerun)).toEqual([
      'appdyno',
      'test',
      file,
      '--device',
      'emulator-5554',
      '--env-file',
      "c i'.env",
    ]);
    expect(rerunWords("appdyno test ''")).toEqual(['appdyno', 'test', '']);
    for (const line of [
      'appdyno test "a b.flow"',
      'appdyno test a.flow; rm -rf x',
      'appdyno test a.flow | tee',
      'appdyno test $(x)',
      "appdyno test 'a.flow",
      'appdyno test a\\ b.flow',
      'appdyno  test',
    ])
      expect(rerunWords(line), line).toBeUndefined();
  });
});
