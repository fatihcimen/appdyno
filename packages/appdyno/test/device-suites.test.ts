import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { must, onMac } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { BARE, lib, root, sdkWith, toolsOf } from './ci-shell.js';

const SCRIPT = join(root, 'scripts/device-suites.mjs');
const suites = join(root, 'device-tests');

const run = (...args: string[]) =>
  spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
// read as the script prints them: a test reaches nothing outside its package but by running it
const listed = (command: string) => run(command).stdout.trim().split('\n');
const MEASURING = listed('measuring');
const RESTARTING = listed('restarting');
const on = (serial: string) => {
  const [variable, ...files] = run('of', serial).stdout.trim().split('\n');
  return { variable, files };
};

const SIMULATOR = '00000000-0000-4000-8000-000000000001';
const IPHONE = '00001234-0123456789ABCDEF';

/** Each names its own device, by a variable of its own: nothing here can take it for one device alone. */
const OWN_GATE = [
  'a11y-fix-bench.test.ts',
  'apple-watch.test.ts',
  'certificate.test.ts',
  'hub-clients-dock.test.ts',
  'hub-look.test.ts',
  'hub.builds.test.ts',
  'hub.clients.test.ts',
  'hub.connect.sim.test.ts',
  'hub.connect.test.ts',
  'hub.driving.test.ts',
  'hub.paths.test.ts',
  'hub.pool.test.ts',
  'hub.room.test.ts',
  'hub.shared.test.ts',
  'iphone-connect.lan.test.ts',
  'iphone-pair.lan.test.ts',
  'lock.iphone.test.ts',
  'mirror.pair.test.ts',
  'netpane-look.test.ts',
  'netpane-messages.test.ts',
  'netpane-shared.test.ts',
  'passcode.android.test.ts',
  'passcode.iphone.test.ts',
  'pool.test.ts',
  'react-native.test.ts',
  'readme-pictures.test.ts',
  'settings-app.iphone.test.ts',
  'several-devices.test.ts',
  'soak-mcp.test.ts',
  'soak.test.ts',
  'trace-temp.test.ts',
  'views-pane.test.ts',
];

describe('which suites a device can take', () => {
  it('goes by the kind of id it was given', () => {
    expect(on('emulator-5612').variable).toBe('APPDYNO_ANDROID_SERIAL');
    expect(on('EXAMPLE0SERIAL00').variable).toBe('APPDYNO_ANDROID_SERIAL');
    expect(on(SIMULATOR).variable).toBe('APPDYNO_IOS_UDID');
    expect(on(IPHONE).variable).toBe('APPDYNO_IPHONE_UDID');
  });

  it('lists the files that read its variable, and only those', () => {
    const android = on('emulator-5612').files;
    expect(android).toContain('device-tests/android.test.ts');
    expect(android).toContain('device-tests/mirror.android.test.ts');
    expect(android).not.toContain('device-tests/ios.test.ts');
    expect(on(SIMULATOR).files).toContain('device-tests/mirror.simulator.test.ts');
    expect(on(IPHONE).files).toContain('device-tests/iphone.test.ts');
    // by helpers.ts's IPHONE, which reads the variable there
    expect(on(IPHONE).files).toContain('device-tests/keys.test.ts');
  });

  it('leaves no suite with no place: a device takes it, or it gates itself and is named here', () => {
    const taken = new Set(
      ['emulator-5612', SIMULATOR, IPHONE].flatMap((serial) =>
        on(serial).files.map((f) => f.replace('device-tests/', '')),
      ),
    );
    const all = readdirSync(suites).filter((f) => f.endsWith('.test.ts'));
    expect(all.filter((f) => !taken.has(f)).sort()).toEqual(OWN_GATE);
  });

  it("gives a phone's radios, lock and fingerprint to an emulator alone, as a phone named on Android is a person's", () => {
    // the sources, beside which a folder of flows stands
    const ungated = readdirSync(suites).filter((f) => {
      if (!f.endsWith('.ts')) return false;
      const text = readFileSync(join(suites, f), 'utf8');
      return (
        text.includes('APPDYNO_ANDROID_SERIAL') &&
        /'(airplane|mobile_data)'|'enroll'|set-pin/.test(text) &&
        !text.includes("startsWith('emulator-')")
      );
    });
    expect(ungated).toEqual([]);
  });

  it('names in the docs each suite that gates itself', () => {
    const row = /\| only when named, each by its own gate +\| ([^|]+)\|/.exec(
      readFileSync(join(root, 'docs/reference/ci.md'), 'utf8'),
    )?.[1];
    const named = [...(row ?? '').matchAll(/`([^`]+)`/g)].map((m) => `${String(m[1])}.test.ts`);
    expect(named.sort()).toEqual(OWN_GATE);
  });

  it('is counted in the docs as it lists them', () => {
    const said = /(\d+) on Android, (\d+) on a simulator, (\d+) on an iPhone/.exec(
      readFileSync(join(root, 'docs/reference/ci.md'), 'utf8'),
    );
    expect(said?.slice(1).map(Number)).toEqual(
      ['emulator-5612', SIMULATOR, IPHONE].map((serial) => on(serial).files.length),
    );
  });

  it('refuses a call with nothing to go by', () => {
    expect(run('of').status).toBe(2);
    expect(run().status).toBe(2);
  });
});

describe('the order of a sweep', () => {
  const named = (serial: string) =>
    on(serial).files.map((f) => f.replace(/^device-tests\/|\.test\.ts$/g, ''));
  const all = readdirSync(suites)
    .filter((f) => f.endsWith('.test.ts'))
    .map((f) => f.replace(/\.test\.ts$/, ''));
  const text = (name: string) => readFileSync(join(suites, `${name}.test.ts`), 'utf8');
  const place = (name: string) =>
    RESTARTING.includes(name) ? 2 : MEASURING.includes(name) ? 0 : 1;

  it('names to ci.sh each suite that restarts a device, as a release runs its soak before the first of them', () => {
    const listed = run('restarting');
    expect(listed.status).toBe(0);
    const restarting = listed.stdout.trim().split('\n');
    expect(restarting).toEqual(RESTARTING);
    expect(restarting).toContain('hub-switch');
    for (const serial of ['emulator-5612', SIMULATOR, IPHONE]) {
      const restarts = named(serial).filter((n) => place(n) === 2);
      expect(
        restarts.filter((n) => !restarting.includes(n)),
        serial,
      ).toEqual([]);
    }
  });

  it('has the measuring suites first and the ones that restart a device last', () => {
    for (const serial of ['emulator-5612', SIMULATOR, IPHONE]) {
      const places = named(serial).map(place);
      expect(places, serial).toEqual([...places].sort());
    }
    const simulator = named(SIMULATOR);
    const android = named('emulator-5612');
    const at = (names: string[], name: string) => {
      expect(names).toContain(name);
      return names.indexOf(name);
    };
    // the suite that read low after hub's boot of the simulator is before every suite that is no measure
    expect(at(simulator, 'ios-perf')).toBeLessThan(at(simulator, 'alert-unasked.simulator'));
    expect(at(simulator, 'alert-unasked.simulator')).toBeLessThan(at(simulator, 'hub'));
    expect(at(android, 'perf')).toBeLessThan(at(android, 'android'));
    expect(at(android, 'android')).toBeLessThan(at(android, 'lifecycle'));
    expect(place(must(simulator.at(0), 'its first'))).toBe(0);
    expect(place(must(simulator.at(-1), 'its last'))).toBe(2);
  });

  it('runs mac-use last of the measures, hub-switch first of those that restart, and each part else by name', () => {
    const byFile = (names: string[]) =>
      [...names].sort((a, b) => (`${a}.test.ts` < `${b}.test.ts` ? -1 : 1));
    const but = (names: string[], one: string) => names.filter((n) => n !== one);
    for (const serial of ['emulator-5612', SIMULATOR, IPHONE]) {
      const names = named(serial);
      const [measures, others, restarts] = [0, 1, 2].map((p) =>
        names.filter((n) => place(n) === p),
      );
      expect(names, serial).toEqual([
        ...byFile(but(must(measures, 'its measures'), 'mac-use')),
        ...must(measures, 'its measures').filter((n) => n === 'mac-use'),
        ...byFile(must(others, 'the rest')),
        ...must(restarts, 'its restarts').filter((n) => n === 'hub-switch'),
        ...byFile(but(must(restarts, 'its restarts'), 'hub-switch')),
      ]);
    }
    const simulator = named(SIMULATOR);
    expect(simulator.filter((n) => place(n) === 0).at(-1)).toBe('mac-use');
    expect(simulator.find((n) => place(n) === 2)).toBe('hub-switch');
  });

  it('names a suite in one list alone, and only suites there are', () => {
    expect([...MEASURING, ...RESTARTING].filter((n) => !all.includes(n))).toEqual([]);
    expect(MEASURING.filter((n) => RESTARTING.includes(n))).toEqual([]);
  });

  it('has last every suite whose text shuts a device down, boots one or kills one, and no other', () => {
    const restarts =
      /'simctl', 'shutdown'|action: 'shutdown'|\b\w+\.shutdown\(\w|'emu', 'kill'|\['shutdown', 'delete'\]/;
    expect(all.filter((n) => restarts.test(text(n))).sort()).toEqual([...RESTARTING].sort());
  });

  it('has in a list every suite that reads the load of this Mac or waits for it to be quiet', () => {
    const reads = all.filter((n) => /\bloadavg\b|\bquiet(Host|Now)\b/.test(text(n)));
    expect(reads.length).toBeGreaterThan(8);
    expect(reads.filter((n) => place(n) === 1)).toEqual([]);
  });
  // the waits for a quiet Mac before the measuring suites and the soak: ci-run.test.ts, which runs a sweep
});

describe('a run of a suite', () => {
  const report = (counts: Record<string, unknown>) => {
    const file = join(mkdtempSync(join(tmpdir(), 'appdyno-suites-')), 'report.json');
    writeFileSync(file, JSON.stringify(counts));
    return run('check', file);
  };

  it('that skipped all it holds is told from one that passed', () => {
    const none = report({ numPassedTests: 0, numFailedTests: 0, numTotalTests: 21 });
    expect(none.status).toBe(3);
    expect(none.stdout).toContain('ran nothing: all 21 tests skipped');
  });

  it("that skipped all it holds names each test it skipped, as its step's log is where a sweep is read", () => {
    const none = report({
      numPassedTests: 0,
      numFailedTests: 0,
      numTotalTests: 2,
      testResults: [
        {
          assertionResults: [
            { status: 'skipped', fullName: 'a fold on a foldable emulator folds' },
            { status: 'pending', fullName: 'a fold on a foldable simulator folds' },
          ],
        },
      ],
    });
    expect(none.stdout).toBe(
      'ran nothing: all 2 tests skipped\n  a fold on a foldable emulator folds\n  a fold on a foldable simulator folds\n',
    );
  });

  it('that ran anything is left to its own exit code', () => {
    expect(report({ numPassedTests: 1, numFailedTests: 0, numTotalTests: 21 }).status).toBe(0);
    expect(report({ numPassedTests: 0, numFailedTests: 1, numTotalTests: 21 }).status).toBe(0);
  });
});

describe('ci.sh', () => {
  const ci = join(root, 'scripts/ci.sh');

  it('parses', () => {
    expect(spawnSync('zsh', ['-n', ci], { encoding: 'utf8' }).stderr).toBe('');
  });

  it('will not run the iPhone suites with no fixture, before it starts anything', () => {
    const { APPDYNO_IPHONE_FIXTURE_APP: _left, ...env } = process.env;
    const r = spawnSync('zsh', [ci, '--iphone', IPHONE], { encoding: 'utf8', env });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('APPDYNO_IPHONE_FIXTURE_APP');
  });

  it("keeps a release's evidence of one device it sweeps, and says so before it starts anything", () => {
    // with no device named it is the steps before one, alone: any other way to name one is refused
    const id = '00000000-0000-4000-8000-000000000001';
    for (const other of [['--ios', id], ['--rerun', 'soak'], ['--nightly']]) {
      const r = spawnSync('zsh', [ci, '--release-evidence', ...other], { encoding: 'utf8' });
      expect([other, r.status, r.stdout]).toEqual([other, 2, '']);
      expect(r.stderr).toContain('--release-evidence takes --all-on <serial>');
    }
    // its soak goes through the same check as every suite, and its run into the evidence, passed or not
    const text = readFileSync(ci, 'utf8');
    expect(readFileSync(join(root, 'scripts/ci-lib.sh'), 'utf8')).toContain(
      'step soak ran soak device-tests/soak.test.ts',
    );
    expect(text).toMatch(
      /\n +mise exec -- node \S+release-evidence\.mjs add \.ci\/runs\/\$stamp\.json \$all_on \$head \$gate_run /,
    );
    // the device as it answers before the first step, in the run's record: one that dies in the sweep is named by it
    const facts = text.indexOf('release-evidence.mjs facts $all_on)');
    expect(facts).toBeGreaterThan(text.indexOf('\n  preflight $variable $all_on $$ || exit 2\n'));
    expect(facts).toBeGreaterThan(text.indexOf('\nmkdir -p .ci/runs .ci/logs\n'));
    expect(facts).toBeLessThan(text.indexOf('\n  step install '));
    // in the record ci-lib.sh's keep_record writes
    const kept = readFileSync(join(root, 'scripts/ci-lib.sh'), 'utf8');
    expect(kept).toContain('"steps":[%s],"waits":[%s],"stopped":%s,"facts":%s,"hosted":%s}');
    expect(kept).toContain(
      '"${(j:,:)results}" "${(j:,:)waits}" "$why" "$facts" "${hosted:-null}"\n',
    );
  });

  it('runs the steps before the devices once a commit, for a suite run again alone too', () => {
    const text = readFileSync(ci, 'utf8');
    // the run that passed them is asked for by a release's sweep and a night's soak alone, where the tree is as committed
    expect(text).toMatch(
      /\nif \(\(evidence \|\| soaking\)\); then\n[^]*?mjs ready \|\| exit 2\n[^]*?\n {2}gate_run=\$\(mise exec -- node \S+release-evidence\.mjs gate \$head\)\n/,
    );
    expect(text).toContain('\nif [[ -z $smoke && -z $gate_run ]]; then\n  step install ');
    // a later sweep takes a run's gates by its whole commit and its tree as committed, which its record says
    expect(readFileSync(join(root, 'scripts/ci-lib.sh'), 'utf8')).toContain(
      '{"stamp":"%s","commit":"%s","head":"%s","clean":%s,',
    );
  });

  it('runs one suite again only into the evidence of a sweep, and asks whether it may before it runs anything', () => {
    const r = spawnSync('zsh', [ci, '--rerun', 'ios-perf', '--all-on', SIMULATOR], {
      encoding: 'utf8',
      env: BARE,
    });
    expect([r.status, r.stdout]).toEqual([2, '']);
    expect(r.stderr).toContain('--rerun goes with --release-evidence --all-on <serial>');
    const text = readFileSync(ci, 'utf8');
    const asked = text.indexOf('release-evidence.mjs rerun $rerun $all_on $head || exit 2');
    expect(asked).toBeGreaterThan(0);
    expect(asked).toBeLessThan(text.indexOf('preflight $variable $all_on $$ || exit 2'));
    const swept = readFileSync(join(root, 'scripts/ci-lib.sh'), 'utf8');
    expect(swept).toContain('    [[ -n $rerun && $rerun != $name ]] && continue\n');
    // its soak is run again whole, and with no suite
    expect(swept).toContain('[[ -z $rerun || $rerun == soak ]] || return 0');
    expect(text).toMatch(
      /release-evidence\.mjs rerun \$rerun \$all_on \$head \.ci\/runs\/\$stamp\.json \$\{gate_run:-\.ci\/runs\/\$stamp\.json\} /,
    );
  });

  it('refuses a sweep before its first step, and after every refusal of what it was called with', () => {
    const text = readFileSync(ci, 'utf8');
    const asked = text.indexOf(
      '\nif [[ -n $all_on ]]; then\n  preflight $variable $all_on $$ || exit 2\nfi\n',
    );
    expect(asked).toBeGreaterThan(text.indexOf('release-evidence.mjs ready || exit 2'));
    expect(asked).toBeLessThan(text.indexOf('\nown_stamp\n'));
  });

  it("keeps no evidence of the Android smoke's run, which skips every gate before the devices", () => {
    const r = spawnSync(
      'zsh',
      [ci, '--release-evidence', '--all-on', 'emulator-5554', '--smoke-android', 'emulator-5554'],
      { encoding: 'utf8', env: BARE },
    );
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('--release-evidence goes with no --smoke-android');
  });

  it('has every suite it names, as a path that moved would pass by skipping', () => {
    const named = [...readFileSync(ci, 'utf8').matchAll(/device-tests\/([\w.-]+\.test\.ts)/g)];
    expect(named.length).toBeGreaterThan(5);
    const all = readdirSync(suites);
    expect(named.map((m) => must(m[1], 'a suite')).filter((f) => !all.includes(f))).toEqual([]);
  });

  it('measures with the host to itself, and postpones a step that measured nothing on a busy host', () => {
    const text = readFileSync(ci, 'utf8');
    expect(text).toMatch(/measured\(\) \{[^}]*scripts\/host-gate\.mjs/);
    expect(text.match(/step \S+-perf measured /g)).toHaveLength(2);
    expect(readFileSync(join(root, 'scripts/ci-lib.sh'), 'utf8')).toContain(
      "grep -q 'inconclusive: host busy'",
    );
    expect(text).not.toMatch(/APPDYNO_(BUSY|LOCK)_FILE/);
    // a suite's own measure under the gate is the gate's, where it waited for the gate to end
    expect(readFileSync(join(root, 'scripts/host-gate.mjs'), 'utf8')).toMatch(
      /\[MEASURE_PID\]: String\(process\.pid\)/,
    );
  });

  it("runs the Android smoke alone, on what its job built, and leaves Google's search out alone", () => {
    const text = readFileSync(ci, 'utf8');
    // none of the gates: its job built and checked the tree
    expect(text).toMatch(/\nif \[\[ -z \$smoke && [^\n]*\]\]; then\n {2}step install /);
    const smoke = /\nif \[\[ -n \$smoke \]\]; then\n([^]*?)\nfi\n/.exec(text)?.[1] ?? '';
    const run = /step smoke-android ran smoke-android -t '([^']+)' (.+)/.exec(smoke);
    expect(run?.[2]?.split(' ')).toEqual(
      ['android', 'keys', 'flows-ci', 'run-report'].map((s) => `device-tests/${s}.test.ts`),
    );
    const only = new RegExp(must(run?.[1], 'its pattern'));
    expect(only.test('keys on Android opens Spotlight by name')).toBe(false);
    expect(only.test('keys on Android opens Control Center by name, and reads what it shows')).toBe(
      true,
    );
    expect(
      only.test(
        'android agent on a device a dropped adb connection: a read waits for the device and finds the running agent again',
      ),
    ).toBe(true);
    // the case it leaves out is there to be left out
    expect(readFileSync(join(suites, 'keys.test.ts'), 'utf8')).toContain(
      "it('opens Spotlight by name'",
    );
    expect(smoke).toMatch(
      /step smoke-summary \$mx node scripts\/device-summary\.mjs \$smoke \.ci\/logs\/\$stamp-smoke-android\.json /,
    );
    // its folder is there before the suites, as a failed case's screen is written into it
    expect(smoke).toMatch(
      /rm -rf \$APPDYNO_SMOKE_OUT\n {2}mkdir -p \$APPDYNO_SMOKE_OUT\n {2}step fixture-install /,
    );
  });

  it('goes through the check that tells nothing from a pass, on every suite it names', () => {
    const text = readFileSync(ci, 'utf8');
    expect(text.match(/vitest run --config/g)).toHaveLength(1);
    expect(text).toMatch(/ran\(\) \{[^]*device-suites\.mjs check/);
  });
});

describe('what ci.sh asks of adb before an Android run', () => {
  const drawn = (adb: string | undefined) =>
    lib('hardware_gpu emulator-5554', { ANDROID_HOME: sdkWith(adb) });

  it('takes an emulator that draws on the host GPU, by the adb of the SDK', () => {
    // as appdyno-rel140 read with -gpu host on 2026-11-29
    const r = drawn(
      'echo "GLES: Google (Apple), Android Emulator OpenGL ES Translator (Apple M1 Pro), OpenGL ES 3.0 (4.1 Metal - 90.5)"',
    );
    expect([r.status, r.stderr]).toEqual([0, '']);
  });

  describe('one that draws by ANGLE over Vulkan, with no GLES line', () => {
    // as appdyno-rel140 read with -feature GuestAngle on 2026-11-30: its dump names the host's device behind gfxstream
    const DUMP = [
      'SurfaceFlinger global state:',
      '',
      ' ------------RE Vulkan (Ganesh)----------',
      'Vulkan device initialized: 1',
      'Vulkan protected device initialized: 0',
      'Device properties: [',
      '  Name: Goldfish GFXStream (Apple M1 Pro)',
      '  Type: 3',
      '  Driver version: 109056099',
      '  Supported API version: 1.3.0',
      ']',
    ];
    /** That emulator's adb, with these lines for its dump and this EGL. */
    const angle = (dump: string[], egl = 'angle') => `case "$*" in
      *SurfaceFlinger*) printf '%s\\n' ${dump.map((l) => `'${l}'`).join(' ')} ;;
      *ro.hardware.egl*) echo ${egl} ;;
    esac`;
    const named = (name: string) =>
      DUMP.map((l) => (l.startsWith('  Name: ') ? `  Name: ${name}` : l));

    it('takes it where the Vulkan device it names is a GPU', () => {
      const r = drawn(angle(DUMP));
      expect([r.status, r.stderr]).toEqual([0, '']);
    });

    it('refuses it on a software Vulkan, in the guest or behind gfxstream', () => {
      // the names SwiftShader's and Mesa's llvmpipe give their devices: no such boot was kept
      for (const name of [
        'Goldfish GFXStream (SwiftShader Device (LLVM 10.0.0))',
        'Goldfish GFXStream (llvmpipe (LLVM 15.0.7, 256 bits))',
        'SwiftShader Device (Subzero)',
      ]) {
        const r = drawn(angle(named(name)));
        expect(r.status, name).toBe(2);
        expect(r.stderr).toContain(
          `emulator-5554 draws in software, by ANGLE over a software Vulkan (${name})`,
        );
      }
    });

    it('does not take a Vulkan dump with no device, nor one on an EGL other than ANGLE, for one', () => {
      const none = DUMP.slice(0, 4).map((l) => l.replace('initialized: 1', 'initialized: 0'));
      for (const adb of [angle(none), angle(DUMP, 'emulation')]) {
        const r = drawn(adb);
        expect(r.status).toBe(2);
        expect(r.stderr).toContain('emulator-5554 does not say how it draws');
      }
    });
  });

  it('refuses one that draws in software', () => {
    const r = drawn('echo "GLES: Google (SwiftShader), Android Emulator OpenGL ES Translator"');
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('emulator-5554 draws in software (SwiftShader)');
  });

  it('refuses one that does not say how it draws: not reached, or no GLES line', () => {
    for (const adb of ['echo "error: device offline" >&2; exit 1', 'echo "Build configuration:"']) {
      const r = drawn(adb);
      expect(r.status, adb).toBe(2);
      expect(r.stderr).toContain('emulator-5554 does not say how it draws');
    }
  });
});

describe('what ci.sh asks of this Mac before a sweep', () => {
  const ME = 500;
  /** What ps says: this run, the run that started it, what it started, and whatever else is named. */
  const ps = (...others: string[]) =>
    [
      "cat <<'END'",
      '  100     1 /bin/zsh -l',
      '  400   100 /bin/zsh scripts/ci.sh',
      `  ${String(ME)}   400 /bin/zsh /repo/scripts/ci.sh --all-on emulator-5554`,
      `  501   ${String(ME)} /bin/zsh /repo/scripts/ci.sh --all-on emulator-5554`,
      ...others,
      'END',
    ].join('\n');
  const OTHER_SWEEP =
    '  600   100 /bin/zsh scripts/ci.sh --release-evidence --all-on emulator-5554';
  const OTHER_SUITE =
    '  700   100 node /repo/node_modules/vitest/vitest.mjs run --config vitest.device.config.ts device-tests/ios.test.ts';
  /** A Mac a sweep starts on: no other run, 200 GB free, the simulator booted, 8 cores at a load of 2. */
  const QUIET = {
    ps: ps(
      '  800   100 vim scripts/ci.sh',
      '  801   100 node /repo/node_modules/vitest/vitest.mjs run',
    ),
    df: [
      'echo "Filesystem 1024-blocks Used Available Capacity Mounted on"',
      'echo "/dev/disk3s5 971350180 500000000 209715200 71% /System/Volumes/Data"',
    ].join('\n'),
    xcrun: `echo "== Devices =="\necho "    iPhone 18 Pro (${SIMULATOR}) (Booted)"`,
    sysctl: 'echo "{ 2.00 3.00 4.00 }"',
    getconf: 'echo 8',
    swift: 'exit 0',
  };
  const asked = (script: string, tools: Record<string, string> = {}, adb?: string) =>
    lib(`QUIET_WAIT=0\n${script}`, {
      PATH: `${toolsOf({ ...QUIET, ...tools })}:${BARE.PATH}`,
      ANDROID_HOME: sdkWith(adb),
    });
  const sweep = (tools: Record<string, string> = {}) =>
    asked(`preflight APPDYNO_IOS_UDID ${SIMULATOR} ${String(ME)}`, tools);

  it('starts a sweep on a quiet Mac with room, alone, its device up', () => {
    const r = sweep();
    expect([r.status, r.stdout, r.stderr]).toEqual([0, '', '']);
  });

  it('finds another run of ci.sh or of the device suites, not itself, what started it, nor what it started', () => {
    const r = asked(`other_runs ${String(ME)}`, { ps: ps(OTHER_SWEEP, OTHER_SUITE) });
    expect(r.stdout.split('\n').filter(Boolean).sort()).toEqual([OTHER_SWEEP, OTHER_SUITE]);
    for (const other of [OTHER_SWEEP, OTHER_SUITE]) {
      const refused = sweep({ ps: ps(other) });
      expect(refused.status).toBe(2);
      expect(refused.stderr).toContain('another run of ci.sh or of the device suites is going');
      expect(refused.stderr).toContain(other.trim());
    }
  });

  it('refuses a disk with under 20 GB free, by what df says of the home folder', () => {
    const df = QUIET.df.replace('209715200', String(19 * 1024 * 1024));
    expect(asked('free_gb $HOME', { df }).stdout).toBe('19\n');
    const r = sweep({ df });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('19 GB free where ');
    expect(r.stderr).toContain(', under 20: ');
  });

  it('refuses a simulator that is not booted, and an Android device adb does not reach', () => {
    const off = sweep({ xcrun: 'echo "== Devices =="' });
    expect(off.status).toBe(2);
    expect(off.stderr).toBe(
      `simulator ${SIMULATOR} is not booted: xcrun simctl boot ${SIMULATOR}\n`,
    );
    const android = (adb: string) =>
      asked(`preflight APPDYNO_ANDROID_SERIAL emulator-5554 ${String(ME)}`, {}, adb);
    expect(android('echo device').status).toBe(0);
    for (const adb of ['echo offline', 'echo "error: device not found" >&2; exit 1']) {
      const r = android(adb);
      expect(r.status, adb).toBe(2);
      expect(r.stderr).toContain('adb does not reach emulator-5554 as a device');
    }
  });

  it('refuses a host that stays busy past its wait: a load over 0.7 a core, read in no locale', () => {
    const busy = { sysctl: 'echo "{ 9.50 3.00 4.00 }"' };
    expect(asked('host_load', busy).stdout).toBe('9.50\n');
    const r = sweep(busy);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('the host stayed busy for 0 s, at a load of 9.50');
    // 5.6 on 8 cores is the bar
    expect(asked('quiet_host 0 perf', { sysctl: 'echo "{ 5.50 9.00 9.00 }"' }).status).toBe(0);
    expect(asked('quiet_host 0 perf', { sysctl: 'echo "{ 5.70 1.00 1.00 }"' }).status).toBe(1);
    expect(readFileSync(join(root, 'scripts/ci-lib.sh'), 'utf8')).toContain(
      'LC_ALL=C sysctl -n vm.loadavg',
    );
  });

  it('refuses a sweep whose clicks macOS refuses, as the viewer asks it, or that a swift on a Mac cannot ask', () => {
    const r = sweep({ swift: 'exit 7' });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("macOS refuses this process's clicks, and the window suites click");
    // the window suites build the viewer with the same tools, and hours of them hung on a toolchain that ran nothing
    const none = sweep({ swift: 'echo "error: no such module CoreGraphics" >&2; exit 1' });
    expect(none.status).toBe(onMac() ? 2 : 0);
    if (onMac()) {
      expect(none.stderr).toContain(
        'swift answers neither yes nor no to whether macOS lets this process click (exit 1)',
      );
      expect(none.stderr).toContain('error: no such module CoreGraphics');
    }
    // where there is no swift nothing is asked, as off a Mac
    expect(asked(`path=(${toolsOf({})})\nclicks_refused sweep`).status).toBe(1);
    expect(readFileSync(join(root, 'scripts/ci-lib.sh'), 'utf8')).toContain(
      'exit(CGPreflightPostEventAccess() ? 0 : 7)',
    );
  });

  it("runs a release's sweep as ci.sh sets it, a second simulator named for hub-switch", () => {
    const UNSIGNED = "an iPhone's sweep needs APPDYNO_IOS_TEAM or APPDYNO_IOS_PROFILE";
    const SECOND = '00000000-0000-4000-8000-000000000002';
    const PATH = `${toolsOf({ xcrun: `echo "    iPhone 17 (${SECOND}) (Shutdown)"` })}:${BARE.PATH}`;
    const ran = (variable: string, extra: Record<string, string> = {}) =>
      lib(`release_env ${variable}`, { PATH, ...extra });
    const sim = `APPDYNO_IOS_UDID ${SIMULATOR}`;
    expect(ran(sim, { APPDYNO_IOS_UDID_2: SECOND }).status).toBe(0);
    expect(ran('APPDYNO_ANDROID_SERIAL emulator-5554', { APPDYNO_IOS_UDID_2: SECOND }).status).toBe(
      0,
    );
    const soak = ran('APPDYNO_ANDROID_SERIAL emulator-5554', { APPDYNO_SOAK_MCP_MINUTES: '0' });
    expect([soak.status, soak.stderr]).toEqual([
      2,
      "unset APPDYNO_SOAK_MCP_MINUTES: a release's sweep runs as ci.sh sets it\n",
    ]);
    for (const second of [{}, { APPDYNO_IOS_UDID_2: SIMULATOR }] as Record<string, string>[]) {
      const r = ran(sim, second);
      expect([r.status, r.stderr]).toEqual([
        2,
        `hub-switch goes between two simulators: name another than ${SIMULATOR} in APPDYNO_IOS_UDID_2\n`,
      ]);
    }
    const gone = ran(sim, { APPDYNO_IOS_UDID_2: SECOND.replace(/2$/, '3') });
    expect(gone.stderr).toBe(
      `no simulator ${SECOND.replace(/2$/, '3')} on this Mac, which APPDYNO_IOS_UDID_2 names\n`,
    );
    // an iPhone signs with the caller's team and installs the caller's fixture: with either missing, suites run less
    const phone = (given: Record<string, string>) => ran(`APPDYNO_IPHONE_UDID ${IPHONE}`, given);
    const app = { APPDYNO_IPHONE_FIXTURE_APP: '/none' };
    expect(phone({ ...app, APPDYNO_IOS_TEAM: 'T' }).status).toBe(0);
    expect(phone({ ...app, APPDYNO_IOS_PROFILE: '/p' }).status).toBe(0);
    expect([phone(app).status, phone(app).stderr.split(':')[0]]).toEqual([2, UNSIGNED]);
    expect(phone({ APPDYNO_IOS_TEAM: 'T' }).stderr).toContain('needs APPDYNO_IPHONE_FIXTURE_APP');
    const text = readFileSync(join(root, 'scripts/ci.sh'), 'utf8');
    const asked = text.indexOf('\n    release_env $variable $all_on || exit 2\n');
    expect(asked).toBeGreaterThan(text.indexOf('release-evidence.mjs ready || exit 2'));
    expect(asked).toBeLessThan(text.indexOf('\n  head=$(git rev-parse HEAD)\n'));
  });
});

describe('an Android run of ci.sh with no adb', () => {
  it('is told from one with it, by where appdyno looks for the SDK', () => {
    const sdk = sdkWith();
    const none = lib('need_adb', { ANDROID_HOME: sdk });
    expect(none.status).toBe(2);
    expect(none.stderr).toContain(`no adb in ${sdk}/platform-tools, nor on the PATH`);
    expect(lib('need_adb', { ANDROID_HOME: sdkWith('exit 0') }).status).toBe(0);
  });

  it('names to Gradle and the suites the SDK it found where the caller named none', () => {
    const home = mkdtempSync(join(tmpdir(), 'appdyno-home-'));
    const named = 'printenv ANDROID_HOME || echo none';
    expect(lib(named, { HOME: home }).stdout).toBe('none\n');
    const sdk = join(home, onMac() ? 'Library/Android/sdk' : 'Android/Sdk');
    mkdirSync(sdk, { recursive: true });
    expect(lib(named, { HOME: home }).stdout).toBe(`${sdk}\n`);
    expect(lib(named, { HOME: home, ANDROID_HOME: '/elsewhere' }).stdout).toBe('/elsewhere\n');
  });

  it('ends before its first step, whichever option named the device', () => {
    // node, by which --all-on learns the kind of its device
    const PATH = `${dirname(process.execPath)}:${BARE.PATH}`;
    for (const option of ['--device', '--smoke-android', '--all-on']) {
      const r = spawnSync('zsh', [join(root, 'scripts/ci.sh'), option, 'emulator-5554'], {
        encoding: 'utf8',
        env: { ...BARE, PATH, ANDROID_HOME: sdkWith() },
      });
      expect([option, r.status, r.stdout]).toEqual([option, 2, '']);
      expect(r.stderr).toContain('no adb in ');
    }
  });
});

describe("ci.sh's steps and its exit", () => {
  /** Steps run as ci.sh runs them, in a folder of their own: each line they print, their record, and the run's exit. */
  const run = (...steps: string[]) => {
    const r = lib(
      [
        'stamp=T results=() failed=0 postponed=0 sweeping=0',
        'mkdir -p .ci/logs',
        ...steps,
        'print -r -- "[${(j:,:)results}]"',
        'verdict',
      ].join('\n'),
    );
    const lines = r.stdout.trim().split('\n');
    const record = JSON.parse(must(lines.pop(), 'the record')) as Record<string, unknown>[];
    return { lines, record, status: r.status, stderr: r.stderr };
  };
  const BUSY = `zsh -c 'echo "inconclusive: host busy"; exit 3'`;

  it('passes a run whose steps all passed, each with its exit and its seconds in the record', () => {
    const r = run('step one true', 'step two true');
    expect(r.lines).toEqual([
      expect.stringMatching(/^ok {3}one \(\ds\)$/),
      expect.stringMatching(/^ok {3}two \(\ds\)$/),
    ]);
    expect(r.record).toEqual([
      { step: 'one', exit: 0, seconds: expect.any(Number) as number },
      { step: 'two', exit: 0, seconds: expect.any(Number) as number },
    ]);
    expect([r.status, r.stderr]).toEqual([0, '']);
  });

  it('fails a run in which one step failed, goes on to the next, and keeps what the step said in its log', () => {
    const r = run(
      `step bad zsh -c 'echo broke; exit 7'`,
      'step after true',
      'cat .ci/logs/T-bad.log',
    );
    expect(r.lines).toEqual([
      expect.stringMatching(/^FAIL bad \(\ds\): \.ci\/logs\/T-bad\.log$/),
      expect.stringMatching(/^ok {3}after /),
      'broke',
    ]);
    expect(r.record.map((s) => s.exit)).toEqual([7, 0]);
    expect(r.status).toBe(1);
  });

  it('exits 3 on a run with nothing failed and a measure postponed on a busy host, and 1 where a step failed too', () => {
    const r = run(`step perf ${BUSY}`, 'step after true');
    expect(r.lines[0]).toMatch(/^skip perf \(\ds\): the host stayed busy, postponed: /);
    expect(r.record[0]).toMatchObject({ step: 'perf', exit: 3, postponed: true });
    expect(r.status).toBe(3);
    expect(r.stderr).toBe('postponed steps did not run: this is no pass\n');
    expect(run(`step perf ${BUSY}`, 'step bad false').status).toBe(1);
  });

  it('fails a named suite that ran nothing, exit 3, and reads it as none under a sweep alone', () => {
    const named = run('step ios-functional zsh -c "exit 3"');
    expect(named.lines[0]).toMatch(/^FAIL ios-functional /);
    expect(named.status).toBe(1);
    const swept = run('sweeping=1', 'step fold.test zsh -c "exit 3"', 'step ios.test false');
    expect(swept.lines).toEqual([
      expect.stringMatching(/^none fold\.test \(\ds\): ran nothing here, /),
      expect.stringMatching(/^FAIL ios\.test /),
    ]);
    expect(swept.record.map((s) => s.exit)).toEqual([3, 1]);
    expect(run('sweeping=1', 'step fold.test zsh -c "exit 3"').status).toBe(0);
  });
});

describe('what a sweep puts in place before its suites', () => {
  /** `before_sweep` as ci.sh calls it, its builds and installs faked and xcodebuild this shell script. */
  const before = (variable: string, id: string, xcodebuild = 'echo "xcodebuild $*"') => {
    const tools = toolsOf({ xcodebuild });
    return lib(
      [
        'stamp=T results=() failed=0 postponed=0 sweeping=0',
        'mkdir -p .ci/logs',
        'install_fixture() { echo "installed $*" }',
        'ios_build() { echo built }',
        `before_sweep ${variable} ${id}`,
        // as a suite's own process reads it
        `zsh -c 'echo "release=\${APPDYNO_IOS_RELEASE_BUILD:-}"'`,
        'echo "here=$PWD"',
        'cat .ci/logs/T-fixture-release.log 2>/dev/null',
        'verdict',
      ].join('\n'),
      { PATH: `${tools}:${BARE.PATH}` },
    );
  };

  it("builds the stripped Release fixture for a simulator's sweep, and names it to the suites: crashes skips itself with none", () => {
    const r = before('APPDYNO_IOS_UDID', SIMULATOR);
    const [build, release, said, here, xcodebuild] = r.stdout.trim().split('\n');
    expect([build, release]).toEqual([
      expect.stringMatching(/^ok {3}ios-build /),
      expect.stringMatching(/^ok {3}fixture-release /),
    ]);
    const dir = `${must(here, 'its folder').replace('here=', '')}/.ci/fixture-release`;
    expect(said).toBe(`release=${dir}`);
    expect(xcodebuild).toBe(
      `xcodebuild build -project ios/Appdyno.xcodeproj -target Fixture -configuration Release -sdk iphonesimulator ARCHS=arm64 ONLY_ACTIVE_ARCH=NO DEBUG_INFORMATION_FORMAT=dwarf-with-dsym DEPLOYMENT_POSTPROCESSING=YES STRIP_INSTALLED_PRODUCT=YES PRODUCT_NAME=FixtureRelease PRODUCT_MODULE_NAME=Fixture SYMROOT=${dir} -jobs 2 -quiet`,
    );
    expect(r.status).toBe(0);
  });

  it('fails the run where that build fails, and skips nothing for it', () => {
    const r = before('APPDYNO_IOS_UDID', SIMULATOR, 'echo "** BUILD FAILED **"; exit 65');
    expect(r.stdout).toMatch(/^FAIL fixture-release \(\ds\): \.ci\/logs\/T-fixture-release\.log$/m);
    expect(r.stdout).toContain('** BUILD FAILED **');
    // the suite still finds its variable, and fails on the build that is not there
    expect(r.stdout).toMatch(/^release=\/.+\/\.ci\/fixture-release$/m);
    expect(r.status).toBe(1);
  });

  it("builds none for an Android device's sweep, which gets its fixtures installed", () => {
    const r = before('APPDYNO_ANDROID_SERIAL', 'emulator-5554');
    expect(r.stdout.trim().split('\n').slice(0, 2)).toEqual([
      expect.stringMatching(/^ok {3}fixture-install /),
      'release=',
    ]);
    expect(r.stdout).not.toContain('xcodebuild');
    expect(r.status).toBe(0);
  });
});
