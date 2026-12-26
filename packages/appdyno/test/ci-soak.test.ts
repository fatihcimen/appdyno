import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BARE, lib, root, toolsOf } from './ci-shell.js';
import {
  GATES,
  kept,
  mcpFile,
  repoOf,
  report,
  soakFile,
  stampOf,
} from './release-evidence-repo.js';

const ci = join(root, 'scripts/ci.sh');
const text = readFileSync(ci, 'utf8');
const SIMULATOR = '00000000-0000-4000-8000-000000000001';
const IPHONE = '00001234-0123456789ABCDEF';

/** What `sweep` did in order as ci.sh calls it, its own variables set by `own` after a release's sweep's. */
const swept = (own: string) => {
  const cwd = mkdtempSync(join(tmpdir(), 'appdyno-soak-'));
  const r = lib(
    [
      'stamp=T results=() failed=0 postponed=0 sweeping=0 waits=() stopped=',
      `evidence=1 soaking=0 night= rerun= variable=APPDYNO_IOS_UDID all_on=${SIMULATOR}`,
      'mkdir -p .ci/logs',
      'suites=(device-tests/p1.test.ts device-tests/r1.test.ts) measuring=() windows=() restarting=(r1)',
      'ran() { echo "ran $1" >> order }; quiet_host() { echo "quiet $2" >> order }; xcrun() { }',
      'keep_record() { }; keep_soak() { echo "kept${1:+ by its record}" >> order }',
      own,
      'sweep',
    ].join('\n'),
    {},
    cwd,
  );
  expect(r.stderr).toBe('');
  const order = join(cwd, 'order');
  return existsSync(order) ? readFileSync(order, 'utf8').trim().split('\n') : [];
};

describe("a release's sweep where a night has soaked", () => {
  it('runs every suite and leaves the soak to the night, and soaks itself where there is none', () => {
    expect(swept('night=2026-12-24T01:37:00Z')).toEqual(['ran p1.test', 'ran r1.test']);
    expect(swept('')).toEqual([
      ...['ran p1.test', 'quiet soak', 'kept', 'ran soak', 'kept by its record', 'ran r1.test'],
    ]);
  });

  it('keeps the soak it ran for the next sweep, a soak run again too, and goes on where it cannot', () => {
    expect(swept('rerun=soak')).toEqual(['quiet soak', 'kept', 'ran soak', 'kept by its record']);
    expect(swept('rerun=p1')).toEqual(['ran p1.test']);
    expect(swept('keep_soak() { return 1 }; exec 2>/dev/null')).toEqual([
      ...['ran p1.test', 'quiet soak', 'ran soak', 'ran r1.test'],
    ]);
  });

  it('asks for the night of the commit it sweeps, on the device it sweeps, and for none to run a suite again', () => {
    const asked = text.indexOf(
      '\n    night=$(mise exec -- node packages/appdyno/scripts/release-evidence.mjs night $all_on $head) &&\n',
    );
    expect(asked).toBeGreaterThan(text.indexOf('head=$(git rev-parse HEAD)'));
    expect(asked).toBeLessThan(text.indexOf('\n  preflight $variable $all_on $$ || exit 2\n'));
    const block = text.slice(text.lastIndexOf('\n  if ', asked), asked);
    expect(block).toBe('\n  if ((evidence)) && [[ -n $all_on && -z $rerun ]]; then');
  });
});

describe("a night's soak", () => {
  it('is the soak alone, on the fixture put back, with no suite of the sweep', () => {
    expect(swept('soaking=1 evidence=0 suites=()')).toEqual(['quiet soak', 'ran soak']);
    // the suites taken away after they were listed, and before the sweep
    const none = text.indexOf('\n  suites=()\nfi\n');
    expect(none).toBeGreaterThan(text.indexOf('device-suites.mjs of $all_on'));
    expect(text.slice(text.lastIndexOf('\nif ', none), none)).toContain('if ((soaking)); then\n');
    expect(none).toBeLessThan(text.indexOf('if ! sweep; then'));
  });

  it('goes alone, on a simulator or an Android device', () => {
    for (const other of [
      ['--all-on', SIMULATOR],
      ['--device', 'emulator-5554'],
      ['--ios', SIMULATOR],
      ['--iphone', IPHONE],
      ['--smoke-android', 'emulator-5554'],
      ['--release-evidence'],
      ['--nightly'],
      ['--quick'],
      ['--rerun', 'soak'],
    ]) {
      const r = spawnSync('zsh', [ci, '--soak', 'emulator-5554', ...other], {
        encoding: 'utf8',
        env: { ...BARE, APPDYNO_IPHONE_FIXTURE_APP: '/none' },
      });
      expect([other, r.status, r.stdout]).toEqual([other, 2, '']);
      expect(r.stderr).toMatch(/--(soak|quick) goes alone/);
    }
    const node = toolsOf({ node: `exec ${process.execPath} "$@"` });
    const phone = spawnSync('zsh', [ci, '--soak', IPHONE], {
      encoding: 'utf8',
      env: { ...BARE, PATH: `${node}:${BARE.PATH}` },
    });
    expect(phone.status).toBe(2);
    expect(phone.stderr).toContain('--soak takes a simulator or an Android device');
  });

  it("is refused with a setting of the caller's, as a sweep is, and needs no second simulator", () => {
    const env = (own: string, extra = {}) =>
      lib(`${own}\nrelease_env APPDYNO_IOS_UDID ${SIMULATOR}`, {
        PATH: `${toolsOf({ xcrun: 'exit 1' })}:${BARE.PATH}`,
        ...extra,
      });
    expect(env('soaking=1').status).toBe(0);
    expect(env('soaking=0').status).toBe(2);
    const short = env('soaking=1', { APPDYNO_SOAK_MINUTES: '3' });
    expect(short.status).toBe(2);
    expect(short.stderr).toContain('unset APPDYNO_SOAK_MINUTES');
  });

  it('asks for no clicks, as it opens no window: launchd may start it', () => {
    const swift = 'exit 7';
    const quiet = 'other_runs() { }; free_gb() { echo 99 }; device_ready() { }; quiet_host() { }';
    const asked = (own: string) =>
      lib(`${quiet}\n${own}\npreflight APPDYNO_ANDROID_SERIAL emulator-5554 1`, {
        PATH: `${toolsOf({ swift })}:${BARE.PATH}`,
      });
    expect([asked('soaking=1').status, asked('soaking=1').stderr]).toEqual([0, '']);
    expect(asked('soaking=0').status).toBe(2);
    // neither suite of it opens one, by its text
    for (const suite of ['soak', 'soak-mcp'])
      expect(readFileSync(join(root, `device-tests/${suite}.test.ts`), 'utf8')).not.toMatch(
        /hub\/src|op: 'poke'|openViewer|appdyno-viewer/,
      );
  });

  it('ends where a check before it failed, with nothing kept for a release', () => {
    const r = lib('soaking=1 evidence=0 failed=1 stopped=\ngates_failed && print -r -- $stopped');
    expect(r.stdout).toBe('a step before the devices failed\n');
    const begun = text.indexOf('\n    keep_soak || exit 1\n');
    expect(begun).toBeGreaterThan(text.indexOf('\nif gates_failed; then\n'));
  });

  it('is kept as it begins, before the first step on the device, and with its record as it ends', () => {
    const line = (what: string) => text.indexOf(`  keep_soak${what}`);
    const [begun, ended] = [line(' || exit 1\n'), line(' .ci/runs/$stamp.json || failed=1\n')];
    expect(begun).toBeGreaterThan(0);
    expect(begun).toBeLessThan(text.indexOf('before_sweep $variable $all_on'));
    expect(ended).toBeGreaterThan(text.lastIndexOf('\nkeep_record\n'));
    // the device named in the run's record, as a sweep's is
    expect(text).toContain('\nif [[ -n $all_on ]] && ((evidence || soaking)); then\n  facts=$(');
    // the commit as it began: a head that moved leaves the record's tree not clean, and the night none
    expect(text).toContain('\nbegan=$(git rev-parse HEAD)\n');
  });

  it("runs on what this commit's passed gates built, and on its own where no run passed them", () => {
    const gates = text.indexOf('  gate_run=$(mise exec -- node');
    const block = text.slice(text.lastIndexOf('\nif ', gates), gates);
    expect(block).toContain('\nif ((evidence || soaking)); then\n');
    expect(text).toContain('\nif [[ -z $smoke && -z $rerun && -z $gate_run ]]; then\n');
  });
});

/**
 * mise as ci.sh calls it: node is node; vitest leaves the report of a suite that passed and, of the soak's, its two
 * files, or kills ci.sh there where KILL says so; and any other command passes. Each is a line of `calls`.
 */
const MISE = `shift 2
[ "$1" = node ] && { shift; exec ${process.execPath} "$@"; }
echo "$*" >>"$HOME/calls"
[ "$1 $2" = "npx vitest" ] || exit 0
for a in "$@"; do case "$a" in --outputFile.json=*) cp "$HOME/.tools/report.json" "\${a#*=}" ;; esac; done
[ -n "\${APPDYNO_SOAK_OUT:-}" ] || exit 0
[ -n "\${KILL:-}" ] && kill -9 $PPID
mkdir -p "$APPDYNO_SOAK_OUT" && cp "$HOME/.tools/soak.json" "$HOME/.tools/soak-mcp.json" "$APPDYNO_SOAK_OUT"`;
/** The time of day, but for a run's stamp: the next line of .tools/stamps, while it has one. */
const DATE = `[ "$2" = +%Y%m%dT%H%M%SZ ] && [ -s "$HOME/.tools/stamps" ] || exec /bin/date "$@"
head -n 1 "$HOME/.tools/stamps"
tail -n +2 "$HOME/.tools/stamps" >"$HOME/.tools/rest" && mv "$HOME/.tools/rest" "$HOME/.tools/stamps"`;
/** An emulator that is up and draws on the host's GPU. */
const ADB = `case "$*" in
  *SurfaceFlinger*) echo 'GLES: Google (Apple), Android Emulator (Apple M1)' ;;
  *get-state*) echo device ;;
  *ro.product.model*) echo sdk_gphone64_arm64 ;;
  *version.release*) echo 16 ;;
  *version.sdk*) echo 36 ;;
esac`;

describe('ci.sh itself, a night and then a release', () => {
  /** A repository that holds ci.sh, on a quiet Mac with nothing else running and room on its disk. */
  const mac = () => {
    const r = repoOf({ adb: ADB });
    for (const f of ['scripts/ci.sh', 'scripts/ci-lib.sh']) cpSync(join(root, f), join(r.dir, f));
    r.write('.gitignore', '.ci/\n.tools/\n.appdyno-ci/\ncalls\n');
    mkdirSync(join(r.dir, 'android'));
    const tools = toolsOf({
      mise: MISE,
      sysctl: 'echo "{ 0.50 0.50 0.50 }"',
      ps: ':',
      df: 'echo; echo "disk 1 1 99999999 1%"',
      swift: 'exit 0',
      'xcode-select': 'echo /none',
      date: DATE,
    });
    r.write('.tools/report.json', JSON.stringify(report()));
    r.write('.tools/soak.json', JSON.stringify(soakFile()));
    r.write('.tools/soak-mcp.json', JSON.stringify(mcpFile()));
    const head = r.commit('ci.sh');
    const ran = (args: string[], env = {}) => {
      r.write('calls', '');
      const done = spawnSync('zsh', [join(r.dir, 'scripts/ci.sh'), ...args], {
        cwd: r.dir,
        encoding: 'utf8',
        env: { ...r.env, PATH: `${tools}:${r.env.PATH}`, ...env },
      });
      const suites =
        readFileSync(join(r.dir, 'calls'), 'utf8').match(/device-tests\/[\w.-]+/g) ?? [];
      return { ...done, suites };
    };
    return { ...r, head, ran };
  };
  const SOAKS = ['device-tests/soak.test.ts', 'device-tests/soak-mcp.test.ts'];
  const RELEASE = ['--release-evidence', '--all-on', 'emulator-5554'];

  it('runs the gates once, soaks in the night, and sweeps with no soak of its own', () => {
    const m = mac();
    const night = m.ran(['--soak', 'emulator-5554']);
    expect([night.status, night.stderr, night.suites]).toEqual([0, '', SOAKS]);
    for (const gate of GATES) expect(night.stdout).toMatch(new RegExp(`^ok {3}${gate} `, 'm'));
    const [file, ...more] = readdirSync(join(m.dir, '.appdyno-ci/soaks'));
    expect([file, more]).toEqual([expect.stringMatching(/Z-android\.json$/), []]);

    const release = m.ran(RELEASE);
    expect([release.status, release.stderr]).toEqual([0, '']);
    expect(release.suites).toEqual(['device-tests/android.test.ts']);
    expect(release.stdout).toMatch(
      /^soak: the one of \S+Z stands for this product, and is not run again$/m,
    );
    expect(kept(m).runs[0]).toMatchObject({
      night: { commit: m.head, clean: true, soak: { passed: true } },
    });
  }, 60_000);

  it("takes a sweep's own soak in the next sweep of the same product, a test of its own mended", () => {
    const m = mac();
    // the gates here, so that no sweep asks GitHub for them
    expect(m.ran([]).status).toBe(0);
    const first = m.ran(RELEASE);
    expect([first.status, first.stderr]).toEqual([0, '']);
    expect(first.suites).toEqual(['device-tests/android.test.ts', ...SOAKS]);
    expect(readdirSync(join(m.dir, '.appdyno-ci/soaks'))).toHaveLength(1);
    m.write('device-tests/android.test.ts', '// APPDYNO_ANDROID_SERIAL, mended\n');
    m.commit('the test, mended');
    expect(m.ran([]).status).toBe(0);
    const next = m.ran(RELEASE);
    expect([next.status, next.stderr]).toEqual([0, '']);
    expect(next.suites).toEqual(['device-tests/android.test.ts']);
    expect(next.stdout).toMatch(/^soak: the one of \S+Z stands for this product/m);
    expect(kept(m).runs[0]).toMatchObject({ night: { commit: m.head, soak: { passed: true } } });
    // the product changed: it soaks for itself
    m.write('packages/appdyno/src/main.ts', 'export const changed = 1;\n');
    m.commit('the product');
    expect(m.ran([]).status).toBe(0);
    expect(m.ran(RELEASE).suites).toEqual(['device-tests/android.test.ts', ...SOAKS]);
  }, 60_000);

  it('soaks again in the sweep after one killed in its soak', () => {
    const m = mac();
    expect(m.ran([]).status).toBe(0);
    expect(m.ran(RELEASE, { KILL: '1' }).signal).toBe('SIGKILL');
    expect(readdirSync(join(m.dir, '.appdyno-ci/soaks'))).toHaveLength(1);
    expect(m.ran(RELEASE).suites).toEqual(['device-tests/android.test.ts', ...SOAKS]);
  }, 60_000);

  it('keeps the record of a run that began in the same second', () => {
    const m = mac();
    const [one, next] = [stampOf(Date.now()), stampOf(Date.now() + 1000)];
    m.write('.tools/stamps', `${[one, one, next].join('\n')}\n`);
    expect(m.ran(['--soak', 'emulator-5554']).status).toBe(0);
    const release = m.ran(RELEASE);
    expect([release.status, release.stderr]).toEqual([0, '']);
    expect(readdirSync(join(m.dir, '.ci/runs'))).toEqual([`${one}.json`, `${next}.json`]);
  }, 60_000);

  it('soaks in the sweep where the night was killed in its soak', () => {
    const m = mac();
    expect(m.ran(['--soak', 'emulator-5554']).status).toBe(0);
    expect(m.ran(['--soak', 'emulator-5554'], { KILL: '1' }).signal).toBe('SIGKILL');
    const release = m.ran(RELEASE);
    expect([release.status, release.stderr]).toEqual([0, '']);
    expect(release.suites).toEqual(['device-tests/android.test.ts', ...SOAKS]);
    expect(kept(m).runs[0]).toMatchObject({ soak: { passed: true } });
    expect(kept(m).runs[0]).not.toHaveProperty('night');
  }, 60_000);
});
