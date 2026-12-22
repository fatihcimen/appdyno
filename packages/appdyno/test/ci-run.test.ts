import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { BARE, lib, root, toolsOf } from './ci-shell.js';

const ci = join(root, 'scripts/ci.sh');
const ciText = () => readFileSync(ci, 'utf8');
const libText = () => readFileSync(join(root, 'scripts/ci-lib.sh'), 'utf8');
const SIMULATOR = '00000000-0000-4000-8000-000000000001';

/** mise as a step calls it, this shell script: each command it was given into `calls`, failed where FAIL matches it. */
const MISE =
  'shift; [ "$1" = "--" ] && shift\necho "$*" >> calls\ncase "$*" in ${FAIL:-none}) exit 1 ;; esac';

describe('a quick check before a commit', () => {
  /** quick_checks as ci.sh runs it, in a folder of its own: what it printed, ran and kept, and its exit. */
  const quick = (fail = '') => {
    const cwd = mkdtempSync(join(tmpdir(), 'appdyno-quick-'));
    const r = lib(
      'quick_checks',
      { PATH: `${toolsOf({ mise: MISE })}:${BARE.PATH}`, FAIL: fail },
      cwd,
    );
    const kept = existsSync(join(cwd, '.ci/quick')) ? readdirSync(join(cwd, '.ci/quick')) : [];
    return {
      ...r,
      lines: r.stdout.trim().split('\n'),
      calls: readFileSync(join(cwd, 'calls'), 'utf8').trim().split('\n'),
      folders: readdirSync(join(cwd, '.ci')).sort(),
      record: JSON.parse(
        readFileSync(join(cwd, '.ci/quick', must(kept[0], 'its record')), 'utf8'),
      ) as {
        quick: boolean;
        steps: { step: string; exit: number }[];
      },
    };
  };
  const rules = lib('print -l $QUICK_RULES').stdout.trim().split('\n');

  it('runs the format, the lint, the types and the rule tests, each a step of the full run', () => {
    const r = quick();
    expect(r.lines.slice(0, 4)).toEqual(
      ['format', 'lint', 'typecheck', 'rules'].map((s): unknown =>
        expect.stringMatching(new RegExp(`^ok {3}${s} \\(\\d+s\\)$`)),
      ),
    );
    expect(r.calls).toEqual([
      'pnpm exec prettier --check .',
      'pnpm lint',
      'pnpm typecheck',
      `pnpm exec vitest run --maxWorkers=2 ${rules.join(' ')}`,
    ]);
    expect(r.status).toBe(0);
    // the same commands as the full run's steps of those names: a quick pass foretells theirs
    for (const name of ['format', 'lint', 'typecheck']) {
      const command = (text: string) => new RegExp(`\\n +step ${name} (.+)\\n`).exec(text)?.[1];
      expect(command(libText()), name).toBe(command(ciText()));
    }
  });

  it("keeps its record apart from .ci/runs, where a release's sweep looks for this commit's passed gates", () => {
    const r = quick();
    expect(r.folders).toEqual(['logs', 'quick']);
    expect(r.record.quick).toBe(true);
    expect(r.record.steps.map((s) => [s.step, s.exit])).toEqual([
      ['format', 0],
      ['lint', 0],
      ['typecheck', 0],
      ['rules', 0],
    ]);
    expect(r.lines.at(-1)).toMatch(/^run: \.ci\/quick\/\d{8}T\d{6}Z\.json$/);
  });

  it('fails where a step failed, and runs the rest', () => {
    const r = quick('pnpm lint');
    expect(r.lines[1]).toMatch(/^FAIL lint \(\d+s\): \.ci\/logs\/\S+-lint\.log$/);
    expect(r.calls).toHaveLength(4);
    expect(r.record.steps.map((s) => s.exit)).toEqual([0, 1, 0, 0]);
    expect(r.status).toBe(1);
  });

  it('holds the rule tests, and ci.sh and its parts to what they do, each a file there is', () => {
    expect(rules).toEqual(
      expect.arrayContaining([
        ...['structure', 'function-size', 'words', 'mac-words', 'docs', 'platforms'].map(
          (t) => `packages/appdyno/test/${t}.test.ts`,
        ),
        'packages/appdyno/test/device-suites.test.ts',
        'packages/appdyno/test/ci-run.test.ts',
        'packages/core/test/host.test.ts',
      ]),
    );
    expect(rules.filter((f) => !existsSync(join(root, f)))).toEqual([]);
  });

  it('goes alone, refused with any device, sweep or other run before it starts anything', () => {
    for (const other of [
      ['--all-on', SIMULATOR],
      ['--device', 'emulator-5554'],
      ['--ios', SIMULATOR],
      ['--iphone', '00001234-0123456789ABCDEF'],
      ['--smoke-android', 'emulator-5554'],
      ['--release-evidence'],
      ['--nightly'],
      ['--rerun', 'soak'],
    ]) {
      const r = spawnSync('zsh', [ci, '--quick', ...other], { encoding: 'utf8', env: BARE });
      expect([other, r.status, r.stdout]).toEqual([other, 2, '']);
      expect(r.stderr).toContain('--quick goes alone');
    }
    // it ends before the suites are listed, the sweep is asked for and the gates of a full run
    const text = ciText();
    const runs = text.indexOf('\nif ((quick)); then\n  quick_checks\n  exit $?\nfi\n');
    expect(runs).toBeGreaterThan(text.indexOf('--quick goes alone'));
    expect(runs).toBeLessThan(text.indexOf('\nvariable=""\n'));
  });
});

/** git as the end of a run asks it: this commit, its short name, and a tree as committed. */
const GIT = `case "$*" in
  "rev-parse --short HEAD") echo 1234567 ;;
  "rev-parse HEAD") echo 1234567890abcdef ;;
esac`;
/** The record keep_record writes with ci.sh's own as given, git answered, in a folder of its own. */
const recorded = (own: string) => {
  const cwd = mkdtempSync(join(tmpdir(), 'appdyno-record-'));
  const r = lib(
    [
      'stamp=T began=1234567890abcdef clean=true serial= nightly=0 facts=null stopped=',
      `results=('{"step":"lint","exit":1,"seconds":3}') waits=()`,
      own,
      'mkdir -p .ci/runs',
      'keep_record',
    ].join('\n'),
    { PATH: `${toolsOf({ git: GIT })}:${BARE.PATH}` },
    cwd,
  );
  return {
    ...r,
    record: JSON.parse(readFileSync(join(cwd, '.ci/runs/T.json'), 'utf8')) as unknown,
  };
};

describe("a release's sweep after a check before the devices failed", () => {
  it('stops before its device suites, and says why', () => {
    const asked = (own: string) => lib(`${own}\ngates_failed && print -r -- "stopped: $stopped"`);
    const stop = asked('evidence=1 failed=1 stopped=');
    expect(stop.status).toBe(0);
    expect(stop.stdout).toBe('stopped: a step before the devices failed\n');
    expect(stop.stderr).toContain(
      "a step before the devices failed, and a release's sweep stops here, before its device suites",
    );
    for (const own of ['evidence=0 failed=1 stopped=', 'evidence=1 failed=0 stopped='])
      expect([own, asked(own).status, asked(own).stderr]).toEqual([own, 1, '']);
  });

  it('keeps its record with why it stopped, ends 1, and writes nothing into the evidence', () => {
    const text = ciText();
    const stop = text.indexOf('\nif gates_failed; then\n  keep_record\n  exit 1\nfi\n');
    // after the last check, before anything a device is asked
    expect(stop).toBeGreaterThan(text.indexOf('step runner-core '));
    expect(stop).toBeLessThan(text.indexOf('\ninstall_fixture() {'));
    // the evidence is written after the run's last record alone
    expect(text.indexOf('release-evidence.mjs add ')).toBeGreaterThan(
      text.lastIndexOf('\nkeep_record\n'),
    );
    const { record } = recorded("stopped='a step before the devices failed'");
    expect(record).toEqual({
      stamp: 'T',
      commit: '1234567',
      head: '1234567890abcdef',
      clean: true,
      device: '',
      nightly: false,
      steps: [{ step: 'lint', exit: 1, seconds: 3 }],
      stopped: 'a step before the devices failed',
      facts: null,
    });
    expect(recorded('').record).toMatchObject({ stopped: null });
  });
});
