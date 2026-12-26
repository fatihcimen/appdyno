import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '../../..');
const SCRIPT = join(root, 'scripts/homebrew-tap.sh');
const workflows = join(root, '.github/workflows');
const release = readFileSync(join(workflows, 'release.yml'), 'utf8');
/** The release's tap job, and each of its steps, each line ended. */
const job = /\n {2}tap:\n([^]*?)(?=\n {2}\w|$)/.exec(release)?.[1] ?? '';
const steps = job
  .split('\n      - ')
  .slice(1)
  .map((step) => `${step.trimEnd()}\n`);
const ON_A_TAG = "if: github.event_name == 'push'";
const REHEARSAL = "if: github.event_name != 'push'";

/** git with none of this machine's settings, nor those of a hook that runs the tests. */
const ENV = { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, env: ENV, encoding: 'utf8' });
const as = (name: string) => ['-c', `user.name=${name}`, '-c', `user.email=${name}@example.com`];

/** The cask a release builds of the template, for a version. */
const caskOf = (version: string) =>
  readFileSync(join(root, 'mac/App/appdyno.rb'), 'utf8')
    .replaceAll('@VERSION@', version)
    .replaceAll('@SHA256@', '0'.repeat(64))
    .replaceAll('@REPOSITORY@', 'https://github.com/example/appdyno');
const CASK = caskOf('1.4.0');
const SUM = createHash('sha256').update(CASK).digest('hex');

/**
 * 1.4.0's files as a release holds them, the tap on GitHub as a bare repository holding `held`, its checkout, and the
 * release's commit, which the script runs in.
 */
function setup(o: { held?: string; sums?: string } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-tap-'));
  const files = join(dir, 'files');
  mkdirSync(files);
  writeFileSync(join(files, 'appdyno.rb'), CASK);
  writeFileSync(
    join(files, 'SHA256SUMS'),
    o.sums ?? `${'1'.repeat(64)}  Appdyno-1.4.0-arm64.dmg\n${SUM}  appdyno.rb\n`,
  );
  const origin = join(dir, 'origin.git');
  git(dir, 'init', '-q', '--bare', '-b', 'main', origin);
  const tap = join(dir, 'tap');
  git(dir, 'init', '-q', '-b', 'main', tap);
  mkdirSync(join(tap, 'Casks'));
  writeFileSync(join(tap, 'Casks/appdyno.rb'), o.held ?? caskOf('1.3.2'));
  git(tap, 'add', '.');
  git(tap, ...as('tap'), 'commit', '-qm', 'appdyno 1.3.2');
  git(tap, 'remote', 'add', 'origin', origin);
  git(tap, 'push', '-q', 'origin', 'main');
  const commit = join(dir, 'release');
  git(dir, 'init', '-q', commit);
  git(commit, ...as('ada'), 'commit', '-q', '--allow-empty', '-m', 'chore(release): 1.4.0');
  const run = (...to: string[]) =>
    spawnSync('sh', [SCRIPT, files, ...to], { cwd: commit, env: ENV, encoding: 'utf8' });
  /** The tap on GitHub: its commits, newest first, and its cask. */
  const pushed = () => ({
    commits: git(origin, 'log', '--format=%an <%ae> %s', 'main').trim().split('\n'),
    cask: git(origin, 'show', 'main:Casks/appdyno.rb'),
  });
  return { tap, run, pushed };
}

describe("the release's cask in the tap", () => {
  it("is written as one commit by the author of the release's commit, and pushed", () => {
    const s = setup();
    const r = s.run(s.tap);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('appdyno.rb: OK');
    expect(s.pushed()).toEqual({
      commits: ['ada <ada@example.com> appdyno 1.4.0', 'tap <tap@example.com> appdyno 1.3.2'],
      cask: CASK,
    });
  });

  it('changes nothing in a tap that holds it already', () => {
    const s = setup({ held: CASK });
    const r = s.run(s.tap);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('the tap holds appdyno 1.4.0 already: nothing to push');
    expect(s.pushed().commits).toHaveLength(1);
  });

  it('is refused where its sha256 is not the one SHA256SUMS names, or SHA256SUMS names none', () => {
    const other = setup({ sums: `${'2'.repeat(64)}  appdyno.rb\n` });
    const r = other.run(other.tap);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain('appdyno.rb: FAILED');
    expect(other.pushed()).toEqual({
      commits: ['tap <tap@example.com> appdyno 1.3.2'],
      cask: caskOf('1.3.2'),
    });
    const none = setup({ sums: `${SUM}  appdyno-1.4.0.rb\n` });
    const n = none.run(none.tap);
    expect(n.status).toBe(1);
    expect(n.stderr).toContain('SHA256SUMS names no appdyno.rb');
    expect(none.pushed().commits).toHaveLength(1);
  });

  it('is printed by a rehearsal, which writes nothing', () => {
    const s = setup();
    const r = s.run();
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('appdyno.rb: OK');
    expect(r.stdout).toContain(`commits it as "appdyno 1.4.0" and pushes it:\n${CASK}`);
    expect(s.pushed().commits).toHaveLength(1);
    expect(readFileSync(join(s.tap, 'Casks/appdyno.rb'), 'utf8')).toBe(caskOf('1.3.2'));
  });
});

describe("the release's tap job", () => {
  it('comes after the release, and writes nothing here', () => {
    expect(job).toMatch(/^ {4}needs: publish\n/);
    expect(job).toMatch(/\n {4}permissions:\n(?: {6}#.*\n)? {6}contents: read\n {4}steps:\n/);
    expect(job).not.toMatch(/: write\b/);
  });

  it('is given the deploy key on a tag alone, in the one step that checks the tap out', () => {
    const named = readdirSync(workflows).flatMap((f) =>
      readFileSync(join(workflows, f), 'utf8')
        .split('HOMEBREW_TAP_DEPLOY_KEY')
        .slice(1)
        .map(() => f),
    );
    expect(named).toEqual(['release.yml']);
    const keyed = steps.filter((s) => s.includes('secrets.'));
    expect(keyed).toHaveLength(1);
    expect(keyed[0]).toContain(ON_A_TAG);
    expect(keyed[0]).toContain('repository: fatihcimen/homebrew-appdyno');
  });

  it('pushes on a tag alone, by the sha256 of the release that is public; a rehearsal takes its own files', () => {
    const which = (text: string) => steps.filter((s) => s.includes(text));
    expect(which('gh release download "$GITHUB_REF_NAME"')).toEqual([
      expect.stringContaining(ON_A_TAG),
    ]);
    expect(which('name: rehearsal\n')).toEqual([expect.stringContaining(REHEARSAL)]);
    expect(which('scripts/homebrew-tap.sh "$RUNNER_TEMP/cask" tap\n')).toEqual([
      expect.stringContaining(ON_A_TAG),
    ]);
    expect(which('scripts/homebrew-tap.sh "$RUNNER_TEMP/cask"\n')).toEqual([
      expect.stringContaining(REHEARSAL),
    ]);
  });
});
