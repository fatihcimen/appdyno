import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { jobsOf, keyOf } from './workflow-text.js';

const root = join(import.meta.dirname, '../../..');
const workflows = join(root, '.github/workflows');
const SUITES = ['ios', 'keys', 'views.simulator', 'flows-ci'].map(
  (name) => `device-tests/${name}.test.ts`,
);

/** How many cases of each suite a release is held to, in the order above. */
const CASES = [10, 5, 4, 1];
const HID =
  'Failed to find service com.apple.coredevice.feature.remote.hid.digitizer in session; the runner does this instead';

/** The tools the script runs, each one that writes down its words: no simulator is made here, and nothing is built. */
const FAKES = {
  xcrun: `case "$*" in
  "simctl list runtimes -j") cat "$FAKE/runtimes.json" ;;
  "--sdk iphonesimulator --show-sdk-version") echo 26.5 ;;
  "simctl create "*) echo FAKE-UDID ;;
esac`,
  xcodebuild: `[ "$1" = -version ] && printf 'Xcode 26.5\\nBuild version 17F42\\n'
exit 0`,
  // doctor, as it says the two helpers of a simulator just booted: the read helper answers that no app is in front;
  // or cut, as its timeout cuts it
  node: `[ -n "$FAKE_DOCTOR_CUT" ] && kill -TERM $$
echo "warn simulator $4 direct input: $FAKE_INPUT"
echo "warn simulator $4 direct read: no-foreground; the runner does this instead"`,
  // the Mac's load over a minute, one of $FAKE_LOADS at each look and the last from there on, and its cores
  sysctl: `n=$(grep -c '^sysctl ' "$FAKE/log")
echo "{ $(echo "\${FAKE_LOADS:-2.10}" | tr ' ' '\n' | head -n "$n" | tail -n 1) 9.00 9.00 }"
echo 3`,
  sleep: '',
  // the suites, or the library's example in the project the script made for it
  pnpm: `echo "helpers: direct=$APPDYNO_SIM_DIRECT why=$APPDYNO_SIM_NO_DIRECT" >>"$FAKE/log"
report=report.json
code=$FAKE_VITEST
prev=
for word in "$@"; do
  if [ "$prev" = --root ]; then
    report=example.json
    code=$FAKE_EXAMPLE
    echo "example in a project with: $(ls "$word/node_modules" | tr '\n' ' ')device=$APPDYNO_DEVICE runner=$APPDYNO_IOS_PRODUCTS" >>"$FAKE/log"
  fi
  prev=$word
done
for word in "$@"; do
  case $word in --outputFile.json=*) cp "$FAKE/$report" "\${word#*=}" ;; esac
done
exit "$code"`,
};

const runtime = (version: string, isAvailable = true) => ({
  name: `iOS ${version}`,
  version,
  buildversion: 'B1',
  identifier: `runtime.${version}`,
  isAvailable,
  supportedDeviceTypes: ['iPhone 9', 'iPhone 17 Pro', 'iPhone 17', 'iPhone 16', 'iPad Air'].map(
    (name) => ({ name, identifier: `type.${name.replaceAll(' ', '-')}` }),
  ),
});

/** The tests of the library's example, which the script runs after the suites. */
const EXAMPLE_TESTS = 3;

/**
 * A run of the script on those tools: a suite's tests by their statuses where they are not its cases passed, what
 * vitest exits with, the example's tests and exit likewise, what doctor says of the input helper, what the shell
 * sets, and the runtimes simctl lists.
 */
function run(
  o: {
    statuses?: (string[] | undefined)[];
    vitest?: number;
    example?: string[];
    exampleExit?: number;
    input?: string;
    env?: object;
    runtimes?: object[];
  } = {},
) {
  const fake = mkdtempSync(join(tmpdir(), 'appdyno-smoke-'));
  for (const [name, body] of Object.entries(FAKES)) {
    writeFileSync(join(fake, name), `#!/bin/sh\necho "${name} $*" >>"$FAKE/log"\n${body}\n`);
    chmodSync(join(fake, name), 0o755);
  }
  const runtimes = o.runtimes ?? [
    runtime('18.6'),
    runtime('26.5'),
    runtime('27.2'),
    runtime('27.4', false),
  ];
  writeFileSync(join(fake, 'runtimes.json'), JSON.stringify({ runtimes }));
  const testResults = SUITES.map((file, i) => ({
    name: join(root, file),
    startTime: 1_000,
    endTime: 62_400,
    assertionResults: (
      o.statuses?.[i] ?? Array.from({ length: CASES[i] ?? 0 }, () => 'passed')
    ).map((status) => ({ status })),
  }));
  writeFileSync(join(fake, 'report.json'), JSON.stringify({ testResults }));
  const example = o.example ?? Array.from({ length: EXAMPLE_TESTS }, () => 'passed');
  const exampleFile = { name: 'app.test.ts', startTime: 1_000, endTime: 21_000 };
  writeFileSync(
    join(fake, 'example.json'),
    JSON.stringify({
      testResults: [{ ...exampleFile, assertionResults: example.map((status) => ({ status })) }],
    }),
  );
  const r = spawnSync(process.execPath, [join(root, 'scripts/sim-smoke.mjs'), join(fake, 'out')], {
    encoding: 'utf8',
    env: {
      PATH: `${fake}:/usr/bin:/bin`,
      FAKE: fake,
      FAKE_VITEST: String(o.vitest ?? 0),
      FAKE_EXAMPLE: String(o.exampleExit ?? 0),
      FAKE_INPUT: o.input ?? 'answers',
      GITHUB_SHA: 'abc',
      ...o.env,
    },
  });
  return {
    status: r.status,
    stderr: r.stderr,
    log: readFileSync(join(fake, 'log'), 'utf8').trim().split('\n'),
    summary: readFileSync(join(fake, 'out/device-summary.md'), 'utf8'),
  };
}

describe('the simulator smoke', () => {
  it("makes a simulator of the Xcode's own runtime, runs its cases on it and deletes it", () => {
    const r = run();
    expect(r.status).toBe(0);
    // the newest iPhone with a plain name, on the runtime of the SDK and not the newest there is
    expect(r.log.join('\n')).toMatch(
      /^xcrun simctl create appdyno-ci-\d+ type\.iPhone-17 runtime\.26\.5$/m,
    );
    expect(r.log).toContain('xcrun simctl bootstatus FAKE-UDID -b');
    expect(r.log).toContain(
      'xcrun simctl install FAKE-UDID ios/.derived/Build/Products/Debug-iphonesimulator/Fixture.app',
    );
    const suites = r.log.find((line) => line.startsWith('pnpm exec vitest run'));
    for (const file of SUITES) expect(suites).toContain(file);
    expect(r.log.at(-1)).toBe('xcrun simctl delete FAKE-UDID');
    expect(r.summary).toMatch(
      /\| device \| OS \| Xcode \| date \|\n\| --- \| --- \| --- \| --- \|\n\| iPhone 17 simulator \| iOS 26\.5 \(B1\) \| 26\.5 \(17F42\) \| \d{4}-\d\d-\d\d \|/,
    );
    expect(r.summary).toContain('Commit `abc`. 20 cases of 4 suites.');
    expect(r.summary).toContain('| ios.test.ts | 10 | 0 | 0 | 61 |');
    // the library's example after them, on the same simulator, in a project with the package as npm installs it
    expect(r.log).toContain(
      `example in a project with: appdyno vitest device=FAKE-UDID runner=${join(root, 'ios/.derived/Build/Products')}`,
    );
    expect(r.summary).toContain(
      "The library's Vitest example, 3 tests: 3 passed, 0 failed, 0 skipped.",
    );
  });

  it("runs each test the library's example has, and fails where one did not run or did not pass", () => {
    const tests = ['app.test.ts', 'flows.test.ts'].map((f) =>
      readFileSync(join(root, 'docs/examples/vitest', f), 'utf8'),
    );
    expect(tests.join('\n').match(/^test\(/gm)).toHaveLength(EXAMPLE_TESTS);
    const skipped = run({ example: ['passed', 'skipped'] });
    expect(skipped.status).toBe(3);
    expect(skipped.stderr).toContain('the example ran 1 of its 3 tests');
    const failed = run({ example: ['passed', 'failed', 'passed'], exampleExit: 1 });
    expect(failed.status).toBe(1);
    expect(failed.summary).toContain('3 tests: 2 passed, 1 failed, 0 skipped.');
    expect(failed.log.at(-1)).toBe('xcrun simctl delete FAKE-UDID');
  });

  it("passes over a runtime of the SDK's version made for one model, which runs no plain iPhone", () => {
    // as Xcode 27.2 lists the iPhone Duo's runtime before iOS 27.2's own
    const duo = {
      ...runtime('26.5'),
      identifier: 'runtime.26.5-duo',
      supportedDeviceTypes: [{ name: 'iPhone Duo', identifier: 'type.iPhone-Duo' }],
    };
    const r = run({ runtimes: [duo, runtime('26.5'), runtime('27.2')] });
    expect(r.status).toBe(0);
    expect(r.log.join('\n')).toMatch(
      /^xcrun simctl create appdyno-ci-\d+ type\.iPhone-17 runtime\.26\.5$/m,
    );
  });

  it('names cases that are there, each in a suite it runs: one renamed would run no more', () => {
    const only = /-t \(\?:(.*)\)\$ --reporter/.exec(run().log.join('\n'))?.[1] ?? '';
    const titles = only.split('|').map((title) => title.replace(/\\(.)/g, '$1'));
    expect(titles).toHaveLength(CASES.reduce((a, b) => a + b));
    const sources = SUITES.map((file) => readFileSync(join(root, file), 'utf8'));
    expect(titles.filter((title) => !sources.some((text) => text.includes(title)))).toEqual([]);
  });

  it('waits for the first start of its simulator to be over where that loads the Mac, before it asks or runs a thing', () => {
    const r = run({ env: { FAKE_LOADS: '448.21 90.40 90.00' } });
    expect(r.status).toBe(0);
    const at = r.log.flatMap((line, i) => (line === 'sleep 5' ? [i] : []));
    expect(at).toHaveLength(2);
    expect(r.log.findIndex((l) => l.startsWith('xcrun simctl install'))).toBeLessThan(at[0] ?? 0);
    expect(r.log.findIndex((l) => l.startsWith('node '))).toBeGreaterThan(at[1] ?? Infinity);
    expect(r.summary).toMatch(/, install \d+ s, settle \d+ s, suites \d+ s/);
  });

  it('waits 5 minutes at most, and not at all on a Mac that is not loaded', () => {
    const loaded = run({ env: { FAKE_LOADS: '448.21' } });
    expect(loaded.status).toBe(0);
    expect(loaded.log.filter((line) => line === 'sleep 5')).toHaveLength(60);
    expect(run().log).not.toContain('sleep 5');
  });

  it('asks once whether the helpers answer, and leaves the suites to them where they do', () => {
    const r = run();
    expect(r.log.filter((line) => line.startsWith('node '))).toEqual([
      'node packages/appdyno/dist/main.js doctor --serial FAKE-UDID',
    ]);
    expect(r.log).toContain('helpers: direct= why=');
    expect(r.summary).toContain(
      "Input and reads: the simulator's helpers, and the runner behind them.",
    );
  });

  it('runs by the runner alone where a helper does not answer, and says so to the suites and in the summary', () => {
    const r = run({ input: HID });
    const why =
      'no direct input on this host (Failed to find service com.apple.coredevice.feature.remote.hid.digitizer in session)';
    expect(r.status).toBe(0);
    expect(r.log).toContain(`helpers: direct=off why=${why}`);
    expect(r.summary).toContain(`Input and reads: runner only: ${why}.`);
  });

  it('says doctor was cut where it did not end, and runs by the runner alone', () => {
    const r = run({ env: { FAKE_DOCTOR_CUT: '1' } });
    const why = 'doctor was cut at 60 s, before it said whether the helpers answer';
    expect(r.status).toBe(0);
    expect(r.log).toContain(`helpers: direct=off why=${why}`);
    expect(r.summary).toContain(`Input and reads: runner only: ${why}.`);
  });

  it('runs by the runner alone where the shell says so, with no helper asked', () => {
    const r = run({ env: { APPDYNO_SIM_DIRECT: 'off' } });
    expect(r.log.filter((line) => line.startsWith('node '))).toEqual([]);
    expect(r.log).toContain('helpers: direct=off why=APPDYNO_SIM_DIRECT=off');
    expect(r.summary).toContain('Input and reads: runner only: APPDYNO_SIM_DIRECT=off.');
  });

  it('fails where a case did not run, which vitest calls a pass, and deletes its simulator all the same', () => {
    const r = run({ statuses: [undefined, ['skipped']] });
    expect(r.status).toBe(3);
    expect(r.stderr).toContain('ran 15 of 20 cases');
    expect(r.summary).toContain('| keys.test.ts | 0 | 0 | 1 | 61 |');
    expect(r.log.at(-1)).toBe('xcrun simctl delete FAKE-UDID');
  });

  it('exits as vitest did, with the summary written', () => {
    const r = run({ statuses: [['passed', 'failed']], vitest: 1 });
    expect(r.status).toBe(1);
    expect(r.summary).toContain('| ios.test.ts | 1 | 1 | 0 | 61 |');
  });

  it('is said in the docs at the number of cases it runs', () => {
    const page = (path: string) => readFileSync(join(root, path), 'utf8');
    // what a changelog says of the release to come: once released it is what was true then, and the next may not say it
    const unreleased = (path: string) =>
      /^## (?:Unreleased|Yayımlanmamış)\n([^]*?)^## /m.exec(page(path))?.[1] ?? '';
    const said: [string, string, RegExp][] = [
      ['ci.md', page('docs/reference/ci.md'), /smoke: (\d+) cases|The cases are (\d+)/g],
      ['ci.tr.md', page('docs/reference/ci.tr.md'), /lerinden (\d+) durum|Durumlar (\d+) tanedir/g],
      ['CHANGELOG.md', unreleased('CHANGELOG.md'), /runs (\d+) named cases/g],
      ['CHANGELOG.tr.md', unreleased('CHANGELOG.tr.md'), /adı yazılı (\d+) durum/g],
    ];
    const cases = String(CASES.reduce((a, b) => a + b));
    for (const [where, text, words] of said) {
      const counts = [...text.matchAll(words)].map((m) => m[1] ?? m[2]);
      expect(
        counts.filter((n) => n !== cases),
        where,
      ).toEqual([]);
      expect(where.startsWith('CHANGELOG') ? [0, 2] : [2], where).toContain(counts.length);
    }
  });

  it("has a row of the tested versions in the summary's own form, so that one reads against the other", () => {
    for (const page of ['tools-tested.md', 'tools-tested.tr.md'])
      expect(readFileSync(join(root, 'docs/reference', page), 'utf8')).toMatch(
        /^\| iPhone \d+ simulator +\| iOS [\d.]+ \(\w+\) +\| [\d.]+ \(\w+\) +\| \d{4}-\d\d-\d\d +\|/m,
      );
  });
});

describe('the workflows', () => {
  const text = (name: string) => readFileSync(join(workflows, name), 'utf8');

  it('name no npm token: a release is published as a trusted publisher alone', () => {
    const named = readdirSync(workflows).filter((f) => /NPM_TOKEN|NODE_AUTH_TOKEN/.test(text(f)));
    expect(named).toEqual([]);
    expect(text('release.yml')).toMatch(/id-token: write[^]*npm publish --provenance/);
  });

  it('publish a tag only after the simulator job, and attach what it said', () => {
    const release = text('release.yml');
    const smoke = must(jobsOf(text('ci.yml'))['sim-smoke'], 'the simulator job');
    // no run leaves it out: a job left out reads as one that passed
    expect(keyOf(smoke, 'if')).toBe('${{ !cancelled() }}');
    expect(smoke).not.toContain('continue-on-error');
    expect(release).toMatch(/\n {4}uses: \.\/\.github\/workflows\/ci\.yml/);
    // on which results of the gate it publishes: release-workflow.test.ts
    expect(release).toMatch(/publish:\n {4}needs: \[passed, gate, checks\]/);
    // one artifact for each attempt, so that a job run again keeps the one before; the last is the one the gate passed on
    expect(text('ci.yml')).toContain('name: sim-smoke-attempt-${{ github.run_attempt }}');
    expect(release).toMatch(/pattern: sim-smoke-attempt-\*[^]*>SHA256SUMS/);
  });

  // download-artifact lays out a pattern's one match in the folder itself, and each of several in a folder of its own
  it.each([
    ['one attempt', { 'device-summary.md': 'first' }, 'first'],
    [
      'two attempts',
      {
        'sim-smoke-attempt-1/device-summary.md': 'first',
        'sim-smoke-attempt-2/device-summary.md': 'second',
      },
      'second',
    ],
  ])("a release attaches the simulator job's last summary, of %s", (_, files, kept) => {
    const steps =
      /\n *(last="\$\(printf[^\n]*)\n(?: *#[^\n]*\n)* *(cp [^\n]*device-summary\.md" \.)\n/.exec(
        text('release.yml'),
      );
    const tmp = mkdtempSync(join(tmpdir(), 'appdyno-release-'));
    for (const [f, body] of Object.entries(files)) {
      mkdirSync(join(tmp, 'sim-smoke', f, '..'), { recursive: true });
      writeFileSync(join(tmp, 'sim-smoke', f), body);
    }
    const r = spawnSync(
      'bash',
      [
        '-ec',
        `shopt -s nullglob\n${must(steps?.[1], 'the last attempt line')}\n${must(steps?.[2], 'the summary copy')}`,
      ],
      {
        cwd: tmp,
        env: { ...process.env, RUNNER_TEMP: tmp },
        encoding: 'utf8',
      },
    );
    expect(r.stderr).toBe('');
    expect(readFileSync(join(tmp, 'device-summary.md'), 'utf8')).toBe(kept);
  });

  it('publish a tag only after the Android job too, on Linux, and attach what it said', () => {
    const ci = text('ci.yml');
    expect(ci).toMatch(
      /\n {2}android-smoke:\n(?! {4}(if|continue-on-error):) {4}runs-on: ubuntu-24\.04\n/,
    );
    expect(ci).toMatch(/\n {2}linux-unit:\n {4}runs-on: ubuntu-24\.04\n/);
    expect(ci).toContain('scripts/ci.sh --smoke-android "$SERIAL"');
    // its summary, under a name of its own beside the simulator's, among the files the release attaches
    expect(text('release.yml')).toMatch(
      /name: android-smoke[^]*smoke-android\/device-summary\.md" device-summary-android\.md\n[^]*device-summary\.md device-summary-android\.md [^\n]*>SHA256SUMS/,
    );
  });

  it('builds once more by the script where the fetch failed, and once where the build did', () => {
    const run = (first: string) => {
      const dir = mkdtempSync(join(tmpdir(), 'appdyno-gradle-'));
      mkdirSync(join(dir, 'android'));
      // a Gradle that fails its first run as told, and builds the second, writing down each run's words
      const gradlew = join(dir, 'android', 'gradlew');
      writeFileSync(
        gradlew,
        `#!/bin/sh\necho "$*" >> ../runs\n[ -e ../once ] && exit 0\ntouch ../once\necho "${first}"\nexit 1\n`,
      );
      chmodSync(gradlew, 0o755);
      const done = spawnSync(
        join(root, 'scripts/gradle.sh'),
        [join(dir, 'logs/gradle.log'), ':agent:assembleDebug'],
        {
          cwd: dir,
          encoding: 'utf8',
          env: { ...process.env, APPDYNO_GRADLE_AGAIN_S: '0' },
        },
      );
      return {
        code: done.status,
        out: done.stdout,
        runs: readFileSync(join(dir, 'runs'), 'utf8').trim().split('\n'),
      };
    };
    const fetch = run('> Could not resolve com.android.tools:sdk-common:32.5.1.');
    expect(fetch.code).toBe(0);
    expect(fetch.out).toContain(
      '::warning::retrying in 0 s, as fetching what the build needs failed: > Could not resolve',
    );
    expect(fetch.runs).toEqual([
      '--console=plain :agent:assembleDebug',
      '--console=plain --refresh-dependencies --info :agent:assembleDebug',
    ]);
    const build = run("Execution failed for task ':agent:compileDebugKotlin'.");
    expect(build.code).toBe(1);
    expect(build.runs).toEqual(['--console=plain :agent:assembleDebug']);
  });

  it('try a fetch a Gradle build failed once more, saying why, and never a build that failed', () => {
    const ci = text('ci.yml');
    // the SDK's fetch in the Android job; every Gradle build, of the unit job, the Android job and a release, by the script
    expect(ci.match(/::warning::retrying in 30 s, as /g)).toHaveLength(1);
    for (const workflow of [ci, text('release.yml')]) {
      expect(workflow).not.toContain('gradlew');
      expect(workflow).toMatch(/run: scripts\/gradle\.sh "\$(LOGS|RUNNER_TEMP)\/gradle\.log" :/);
    }
    expect(ci.match(/run: scripts\/gradle\.sh /g)).toHaveLength(2);
    const script = readFileSync(join(root, 'scripts/gradle.sh'), 'utf8');
    expect(script).toContain('again=${APPDYNO_GRADLE_AGAIN_S:-30}');
    const fetched = new RegExp(
      must(/grep -m 1 -E '([^']+)' "\$log"/.exec(script)?.[1], 'its pattern'),
    );
    // as a runner whose network failed said it, and Gradle's wrapper with no network
    for (const line of [
      '   > Could not find org.jetbrains.kotlin:kotlin-stdlib:2.4.21.',
      '      > Could not resolve com.android.tools:sdk-common:32.5.1.',
      "> Could not GET 'https://dl.google.com/dl/android/maven2/com/android/tools/build/gradle/9.2.0/gradle-9.2.0.pom'.",
      "- Plugin Repositories (could not resolve plugin artifact 'org.jetbrains.kotlin.plugin.compose:org.jetbrains.kotlin.plugin.compose.gradle.plugin:2.4.21')",
      'java.io.IOException: Downloading from https://services.gradle.org/distributions/gradle-9.9.1-bin.zip failed: timeout',
    ])
      expect(fetched.test(line), line).toBe(true);
    // a build script, a compile or a check that failed is the code's
    for (const line of [
      'Could not find method implementation() for arguments [libs.kotlin] on object of type DependencyHandler.',
      "e: file:///android/agent/src/main/kotlin/A.kt:3:5 Unresolved reference 'x'.",
      "Execution failed for task ':agent:compileDebugKotlin'.",
    ])
      expect(fetched.test(line), line).toBe(false);
  });

  it("write a tag's notes from its dated heading before anything that cannot be taken back", () => {
    const release = text('release.yml');
    expect(release).toMatch(
      /node packages\/appdyno\/scripts\/release-notes\.mjs "\$version" >"\$RUNNER_TEMP\/notes\.md"; then\n {12}test "\$GITHUB_EVENT_NAME" != push\n/,
    );
    expect(release.indexOf('release-notes.mjs')).toBeLessThan(release.indexOf('npm publish'));
  });

  it("hold a tag to its devices' evidence, and attach it beside what the gate's simulator said", () => {
    const release = text('release.yml');
    const checks = /\n {2}checks:\n([^]*?)\n {2}\w/.exec(release)?.[1] ?? '';
    expect(checks).toMatch(
      /continue-on-error: \$\{\{ github\.event_name != 'push' \}\}\n {8}run: node packages\/appdyno\/scripts\/release-evidence\.mjs check\n/,
    );
    expect(release).toMatch(
      /release-evidence\.mjs show "\$version" >release-evidence\.md\n.*release-evidence\.md >SHA256SUMS/,
    );
  });

  it("hold a tag's tools to the release before, with the history to find it, and a rehearsal goes on", () => {
    const checks = /\n {2}checks:\n([^]*?)\n {2}\w/.exec(text('release.yml'))?.[1] ?? '';
    expect(checks).toContain('fetch-depth: 0');
    expect(checks).toMatch(
      /continue-on-error: \$\{\{ github\.event_name != 'push' \}\}\n {8}run: node packages\/appdyno\/scripts\/catalog-diff\.mjs\n/,
    );
  });
});
