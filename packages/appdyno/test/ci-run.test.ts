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
        'packages/appdyno/test/lint-native.test.ts',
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
    expect(text.indexOf('release-evidence.mjs add .ci/runs/')).toBeGreaterThan(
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
      waits: [],
      stopped: 'a step before the devices failed',
      facts: null,
      hosted: null,
    });
    // GitHub's run that the steps not run here were left to, as a number
    expect(recorded('hosted=51444976731').record).toMatchObject({ hosted: 51444976731 });
    expect(recorded('').record).toMatchObject({ stopped: null });
  });
});

/** What a sweep did, in order: each suite it ran, each wait for a quiet Mac, each time it asked swift of the clicks. */
type Swept = { order: string[]; said: string; status: number | null; stderr: string };
/**
 * `sweep` as ci.sh calls it, on these suites of a simulator: each run, waited for and installed by a stand-in that says
 * so, swift this shell script, refusing from its `refuseAt`th question on, and ci.sh's own as `own` sets them.
 */
const swept = (o: {
  suites: string[];
  measuring?: string[];
  windows?: string[];
  restarting?: string[];
  own?: string;
  swift?: string;
  refuseAt?: number;
}): Swept => {
  const cwd = mkdtempSync(join(tmpdir(), 'appdyno-sweep-'));
  const swift = `echo asked >> order\nn=$(($(cat asked 2>/dev/null || echo 0) + 1)); echo $n > asked\n${
    o.swift ?? `[ $n -ge ${String(o.refuseAt ?? 99)} ] && exit 7; exit 0`
  }`;
  const r = lib(
    [
      'stamp=T results=() failed=0 postponed=0 sweeping=0 waits=() stopped=',
      `evidence=1 rerun= variable=APPDYNO_IOS_UDID all_on=${SIMULATOR}`,
      'mkdir -p .ci/logs',
      `suites=(${o.suites.map((s) => `device-tests/${s}.test.ts`).join(' ')})`,
      `measuring=(${(o.measuring ?? []).join(' ')}) windows=(${(o.windows ?? []).join(' ')})`,
      `restarting=(${(o.restarting ?? []).join(' ')})`,
      'ran() { echo "ran $1" >> order }',
      'quiet_host() { echo "quiet $2" >> order }',
      'xcrun() { echo "install $*" >> order }',
      o.own ?? '',
      'sweep',
      'print -r -- "exit=$? failed=$failed stopped=$stopped"',
    ].join('\n'),
    { PATH: `${toolsOf({ swift })}:${BARE.PATH}` },
    cwd,
  );
  const order = existsSync(join(cwd, 'order')) ? readFileSync(join(cwd, 'order'), 'utf8') : '';
  return {
    order: order.trim().split('\n').filter(Boolean),
    said: must(r.stdout.trim().split('\n').at(-1), 'its exit'),
    status: r.status,
    stderr: r.stderr,
  };
};

describe('a sweep whose clicks macOS refuses on the way', () => {
  const script = join(root, 'scripts/device-suites.mjs');
  const listed = spawnSync(process.execPath, [script, 'windows'], { encoding: 'utf8' });
  const windows = listed.stdout.trim().split('\n');
  const all = readdirSync(join(root, 'device-tests'))
    .filter((f) => f.endsWith('.test.ts'))
    .map((f) => f.replace(/\.test\.ts$/, ''));
  const text = (name: string) => readFileSync(join(root, `device-tests/${name}.test.ts`), 'utf8');

  it('asks before each suite that opens a window of the Mac app, by its text starting the viewer or the hub', () => {
    expect(windows).toEqual(
      expect.arrayContaining([
        'ask-person',
        'hub',
        'hub-switch',
        'hub.panes',
        'mac-speed',
        'mac-use',
        'mirror.iphone',
        'mirror.window',
        'netpane-look',
        'person-prompts',
        'window.sends',
      ]),
    );
    // its clicks are the device's web view's, and its screens the device's own
    for (const name of ['evidence', 'ios', 'perf', 'keys', 'driving'])
      expect(windows).not.toContain(name);
    // what else tells a window: a suite that runs the hub or drives a window by its pokes is among them
    const driven = all.filter((n) =>
      /from '\.\.\/packages\/hub\/src\/index\.js'|op: 'poke'/.test(text(n)),
    );
    expect(driven.length).toBeGreaterThan(20);
    expect(driven.filter((n) => !windows.includes(n))).toEqual([]);
    expect(windows.filter((n) => !all.includes(n))).toEqual([]);
  });

  it('stops before the first window suite whose clicks are refused, failed, and runs nothing after it', () => {
    const s = swept({
      suites: ['m1', 'p1', 'w1', 'p2', 'w2', 'p3'],
      measuring: ['m1'],
      windows: ['w1', 'w2'],
      refuseAt: 2,
    });
    expect(s.order).toEqual([
      'quiet m1',
      'ran m1.test',
      'ran p1.test',
      'asked',
      'ran w1.test',
      'ran p2.test',
      'asked',
    ]);
    expect(s.said).toBe("exit=2 failed=1 stopped=macOS refused this process's clicks before w2");
    expect(s.stderr).toContain("macOS refuses this process's clicks, and the window suites click");
    expect(s.stderr).toContain(
      'the sweep stops before w2, as every window suite after it would fail: run it again from an app that has Accessibility',
    );
  });

  it('asks before the wait for a quiet Mac, as swift loads it too, and goes on where swift answers neither', () => {
    const s = swept({
      suites: ['mac-use', 'w1'],
      measuring: ['mac-use'],
      windows: ['mac-use', 'w1'],
      swift: 'exit 1',
      own: 'evidence=0',
    });
    expect(s.order).toEqual(['asked', 'quiet mac-use', 'ran mac-use.test', 'asked', 'ran w1.test']);
    expect(s.said).toBe('exit=0 failed=0 stopped=');
  });

  it('ends 0 where it ran to its end, whatever its suites did: their failures are the run’s', () => {
    const s = swept({ suites: ['p1'], own: 'ran() { return 1 }' });
    expect(s.said).toBe('exit=0 failed=1 stopped=');
  });

  it('keeps the record of a sweep it stopped, ends 1, and writes nothing into the evidence', () => {
    const text = ciText();
    expect(text).toContain(
      '\n  windows=("${(@f)$($mx node scripts/device-suites.mjs windows)}")\n',
    );
    const stop = text.indexOf('\n  if ((! whole)); then\n    keep_record\n    exit 1\n  fi\n');
    expect(stop).toBeGreaterThan(text.indexOf('\n  sweep || whole=0\n'));
    expect(stop).toBeGreaterThan(text.indexOf('before_sweep $variable $all_on'));
    expect(stop).toBeLessThan(text.lastIndexOf('\nkeep_record\n'));
  });
});

describe('the order of a sweep in ci.sh', () => {
  it('waits for a quiet Mac before each measuring suite, and no other', () => {
    const s = swept({ suites: ['m1', 'p1', 'm2'], measuring: ['m1', 'm2'], own: 'evidence=0' });
    expect(s.order).toEqual(['quiet m1', 'ran m1.test', 'ran p1.test', 'quiet m2', 'ran m2.test']);
    expect(ciText()).toContain(
      '\n  measuring=("${(@f)$($mx node scripts/device-suites.mjs measuring)}")\n',
    );
  });

  it("runs a release's soak once, before the first suite that restarts a device, as a boot loads the Mac for minutes", () => {
    const s = swept({
      suites: ['p1', 'r1', 'r2'],
      restarting: ['r1', 'r2'],
      own: 'xcrun() { }\nran() { echo "ran $1${APPDYNO_SOAK_DEVICE:+ on the soak\'s device}" >> order }',
    });
    // the soak's own variables are the soak's alone: the suites after it are run as the sweep sets them
    expect(s.order).toEqual([
      'ran p1.test',
      'quiet soak',
      "ran soak on the soak's device",
      'ran r1.test',
      'ran r2.test',
    ]);
    expect(ciText()).toContain(
      '\n  restarting=("${(@f)$($mx node scripts/device-suites.mjs restarting)}")\n',
    );
  });

  it('runs the soak alone where it is what runs again, and none for another suite or an iPhone', () => {
    const of = (own: string) =>
      swept({ suites: ['p1', 'r1'], restarting: ['r1'], own: `xcrun() { }\n${own}` }).order;
    expect(of('rerun=soak')).toEqual(['quiet soak', 'ran soak']);
    expect(of('rerun=r1')).toEqual(['ran r1.test']);
    expect(of('rerun=p1')).toEqual(['ran p1.test']);
    expect(of('variable=APPDYNO_IPHONE_UDID')).toEqual(['ran p1.test', 'ran r1.test']);
    expect(of('evidence=0')).toEqual(['ran p1.test', 'ran r1.test']);
  });

  it("holds a release's soak to its rate on a quiet Mac, on the fixture put back", () => {
    const s = swept({ suites: ['p1'] });
    expect(s.order).toEqual([
      'ran p1.test',
      'quiet soak',
      `install simctl install ${SIMULATOR} ios/.derived/Build/Products/Debug-iphonesimulator/Fixture.app`,
      'ran soak',
    ]);
  });
});

describe('the waits for a quiet Mac outside a step', () => {
  it('are each kept with what waited, its seconds and whether the Mac was quiet by then', () => {
    const r = lib(
      [
        'waits=()',
        'quiet_host() { sleep 1 }',
        'waited perf',
        'quiet_host() { return 1 }',
        'waited soak',
        'print -r -- "[${(j:,:)waits}]"',
      ].join('\n'),
    );
    expect(JSON.parse(r.stdout)).toEqual([
      { for: 'perf', seconds: expect.any(Number) as number, quiet: true },
      { for: 'soak', seconds: 0, quiet: false },
    ]);
    expect((JSON.parse(r.stdout) as { seconds: number }[])[0]?.seconds).toBeGreaterThanOrEqual(1);
  });

  it("are a sweep's before each measure and before the soak, and go into the run's record", () => {
    const cwd = mkdtempSync(join(tmpdir(), 'appdyno-waits-'));
    const r = lib(
      [
        'stamp=T results=() failed=0 postponed=0 sweeping=0 waits=() stopped=',
        `evidence=1 rerun= variable=APPDYNO_ANDROID_SERIAL all_on=emulator-5554`,
        'mkdir -p .ci/logs',
        'suites=(device-tests/m1.test.ts device-tests/p1.test.ts) measuring=(m1) windows=() restarting=()',
        'ran() { : }; install_fixture() { : }; quiet_host() { : }',
        'sweep',
        'print -r -- "[${(j:,:)waits}]"',
      ].join('\n'),
      {},
      cwd,
    );
    expect(
      (JSON.parse(r.stdout.trim().split('\n').at(-1) ?? '') as { for: string }[]).map((w) => w.for),
    ).toEqual(['m1', 'soak']);
    const { record } = recorded(`waits=('{"for":"perf","seconds":95,"quiet":true}')`);
    expect(record).toMatchObject({ waits: [{ for: 'perf', seconds: 95, quiet: true }] });
  });
});
