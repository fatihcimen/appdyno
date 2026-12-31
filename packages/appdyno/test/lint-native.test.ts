import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { root, toolsOf } from './ci-shell.js';

const SCRIPT = readFileSync(join(root, 'scripts/lint-native.sh'), 'utf8');
/** The app's own process, its menu and what it says of the devices. */
const APP = ['mac/App/Menu.m', 'mac/App/MenuDevices.m', 'mac/App/Run.m'];
/** The viewer's sources a tree holds, in the order a glob lists them: a self test's and a fixture's among them. */
const VIEWER = [
  'Alpha.m',
  'Beta.m',
  'Defaults.m',
  'Fixtures.m',
  'SelfTest.m',
  'Updates.m',
  'WordsTable.m',
];
const HELPERS = ['SimAX', 'SimOpen', 'SimAccess', 'SimProbe', 'NetProbe', 'ViewProbe'];

/**
 * xcrun as lint-native asks it: the SDK and clang it names by SDK and CLANG, and each pass of a file logged into CALLS,
 * timed by SLOW, with how many ran at once into CALLS.at-once, and a finding in the file FIND names, or for the
 * analyzer in FIND_ANALYZER's. Swift is checked as one module, and has a finding where FIND_SWIFT is set.
 */
const XCRUN = `case "$*" in
  *--show-sdk-path*) echo "\${SDK:-/sdk}" ; exit 0 ;;
  *--show-sdk-version*) echo 27.2 ; exit 0 ;;
  *--show-sdk-build-version*) echo "\${BUILD:-27C1}" ; exit 0 ;;
  *--version*) echo "clang \${CLANG:-1}" ; exit 0 ;;
esac
printf '%s\\n' "$*" >> "$CALLS"
case "$*" in *-typecheck*) [ "\${FIND_SWIFT:-}" ] && echo "error: a finding" && exit 1; exit 0 ;; esac
mkdir "$CALLS.locks/$$"; ls "$CALLS.locks" | wc -l >> "$CALLS.at-once"; sleep \${SLOW:-0}; rmdir "$CALLS.locks/$$"
for w in "$@"; do case "$w" in *.m) file=$w ;; esac; done
case "$*" in
  *--analyze*) [ "\${file##*/}" = "\${FIND_ANALYZER:-none}" ] && echo "$file:1:1: warning: a finding" ;;
  *) [ "\${file##*/}" = "\${FIND:-none}" ] && echo "$file:1:1: error: a finding" && exit 1 ;;
esac
exit 0`;
const TOOLS = toolsOf({
  xcrun: XCRUN,
  ...Object.fromEntries(
    [
      'shellcheck',
      'shfmt',
      'zsh',
      'actionlint',
      'zizmor',
      'ruby',
      'swiftlint',
      'ktlint',
      'clang-format',
    ].map((t) => [t, 'exit 0']),
  ),
});

/** A repository of its own: lint-native.sh, sources by the names it lints, and Android's gradlew a stand-in. */
const tree = () => {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-lint-'));
  const put = (path: string, text = `// ${path}\n`) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  };
  put('scripts/lint-native.sh', SCRIPT);
  for (const f of VIEWER) put(`mac/Viewer/${f}`);
  put('mac/Viewer/Viewer.h');
  for (const f of APP) put(f);
  put('mac/App/MenuDevices.h');
  put('mac/App/Run.h');
  put('mac/App/appdyno.rb');
  put('mac/TextScan/TextScan.m');
  for (const f of ['SimHID', 'SimPresents', 'SimEnergy', ...HELPERS]) put(`ios/SimHelper/${f}.m`);
  put('ios/SimHelper/SimAXOver.h');
  put('android/gradlew', '#!/bin/sh\nexit 0\n');
  chmodSync(join(dir, 'android/gradlew'), 0o755);
  return dir;
};

/** A run of the tree's lint-native.sh: what it printed, each pass it asked of xcrun, and the most it ran at once. */
const linted = (dir: string, env: Record<string, string> = {}) => {
  const calls = join(mkdtempSync(join(tmpdir(), 'appdyno-calls-')), 'calls');
  mkdirSync(`${calls}.locks`);
  writeFileSync(calls, '');
  appendFileSync(`${calls}.at-once`, '');
  const r = spawnSync('bash', ['scripts/lint-native.sh'], {
    cwd: dir,
    encoding: 'utf8',
    env: { PATH: `${TOOLS}:/usr/bin:/bin`, HOME: dir, CALLS: calls, ...env },
  });
  const lines = (file: string) => readFileSync(file, 'utf8').split('\n').filter(Boolean);
  return {
    status: r.status,
    out: r.stdout + r.stderr,
    calls: lines(calls),
    atOnce: Math.max(0, ...lines(`${calls}.at-once`).map(Number)),
  };
};

let clean: { dir: string; all: number } | undefined;
/** A copy of a tree each file of which passed clean, linted once for the cases that begin there, and its passes. */
const passedClean = () => {
  if (!clean) {
    const dir = tree();
    clean = { dir, all: linted(dir).calls.length };
  }
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-lint-'));
  cpSync(clean.dir, dir, { recursive: true });
  return { dir, all: clean.all };
};

const WARNINGS = must(/\nwarnings=\(([^)]*)\)/.exec(SCRIPT)?.[1], 'the warnings')
  .trim()
  .split(/\s+/);
const MACOS = 'clang -fobjc-arc -mmacosx-version-min=13.5';
const SIMULATOR =
  '--sdk iphonesimulator clang -fobjc-arc -arch arm64 -mios-simulator-version-min=17.0';
const ANALYZE = '--analyze -Xanalyzer -analyzer-output=text -o /dev/null';
/** Each pass of a file the script made before it took them one by one: its words, the file, its flags. */
const EXPECTED = (() => {
  const syntax = (words: string, file: string) =>
    `${words} ${file} -fsyntax-only ${WARNINGS.join(' ')}`;
  const viewer = VIEWER.map((f) => `mac/Viewer/${f}`);
  const helpers = HELPERS.map((h) => `ios/SimHelper/${h}.m`);
  return [
    ...viewer.filter((f) => !/\/(SelfTest|Fixtures)/.test(f)).map((f) => syntax(MACOS, f)),
    ...viewer.map((f) => syntax(`${MACOS} -DMV_SELFTEST`, f)),
    ...[...APP, 'mac/Viewer/Updates.m', 'mac/Viewer/Defaults.m', 'mac/Viewer/WordsTable.m'].map(
      (f) => syntax(MACOS, f),
    ),
    syntax(MACOS, 'mac/TextScan/TextScan.m'),
    syntax('clang -fobjc-arc', 'ios/SimHelper/SimHID.m'),
    syntax('clang -fobjc-arc', 'ios/SimHelper/SimPresents.m'),
    syntax('clang', 'ios/SimHelper/SimEnergy.m'),
    ...helpers.map((f) => syntax(SIMULATOR, f)),
    ...[...viewer, ...APP, 'mac/TextScan/TextScan.m'].map(
      (f) => `${MACOS} -DMV_SELFTEST ${f} ${ANALYZE}`,
    ),
    `clang -fobjc-arc ios/SimHelper/SimHID.m ${ANALYZE}`,
    `clang -fobjc-arc ios/SimHelper/SimPresents.m ${ANALYZE}`,
    `clang ios/SimHelper/SimEnergy.m ${ANALYZE}`,
    ...helpers.map((f) => `${SIMULATOR} ${f} ${ANALYZE}`),
  ];
})();
const CHECKS = [
  'viewer',
  'viewer-test',
  'app',
  'text-scan',
  'sim-hid',
  'sim-presents',
  'sim-energy',
];
const CLANG_CHECKS = [...CHECKS, 'sim-helpers', 'analyzer'];

describe('lint-native', () => {
  it("says each check's time", () => {
    const r = linted(tree());
    const said = r.out.split('\n').filter((l) => /^(ok {3}|FAIL )/.test(l));
    expect(said.map((l) => l.split(' ').filter(Boolean)[1])).toEqual([
      'shellcheck',
      'shfmt',
      'ci.sh',
      'ci-lib.sh',
      'ci.sh-format',
      'actionlint',
      'zizmor',
      'cask',
      'swiftlint',
      'ktlint',
      'android-lint',
      'clang-format',
      ...CLANG_CHECKS,
    ]);
    for (const l of said) expect(l).toMatch(/^ok {3}\S+ \(\d+s(, \d+ of \d+ unchanged)?\)$/);
    expect(r.status).toBe(0);
  });

  it('compiles and analyzes each file by itself, with the flags its check gave it, and no file twice', () => {
    const r = linted(tree());
    expect(r.calls.every((c) => c.split(' ').filter((w) => w.endsWith('.m')).length === 1)).toBe(
      true,
    );
    expect([...r.calls].sort()).toEqual([...new Set(EXPECTED)].sort());
  });

  it('skips a file it passed clean before, and runs again the one that changed', () => {
    const { dir } = passedClean();
    const again = linted(dir);
    expect(again.calls).toEqual([]);
    expect(again.out).toContain('ok   viewer (');
    expect(again.out).toMatch(/^ok {3}viewer-test \(\d+s, 7 of 7 unchanged\)$/m);
    expect(again.status).toBe(0);
    writeFileSync(join(dir, 'mac/Viewer/Beta.m'), '// changed\n');
    expect(linted(dir).calls.map((c) => c.includes('mac/Viewer/Beta.m'))).toEqual([
      true,
      true,
      true,
    ]);
  });

  it("runs all again for a header any file may include, of the viewer's or the helpers'", () => {
    const { dir, all } = passedClean();
    for (const header of ['mac/Viewer/Viewer.h', 'ios/SimHelper/SimAXOver.h']) {
      writeFileSync(join(dir, header), '// changed\n');
      expect(linted(dir).calls, header).toHaveLength(all);
    }
  });

  it("runs all again for another clang, SDK or build of it, and for the script's own flags", () => {
    const { dir, all } = passedClean();
    expect(linted(dir, { CLANG: '2' }).calls).toHaveLength(all);
    expect(linted(dir, { CLANG: '2', SDK: '/sdk2' }).calls).toHaveLength(all);
    expect(linted(dir, { CLANG: '2', SDK: '/sdk2', BUILD: '27C2' }).calls).toHaveLength(all);
    writeFileSync(
      join(dir, 'scripts/lint-native.sh'),
      SCRIPT.replace('-mmacosx-version-min=13.5', '-mmacosx-version-min=14.0'),
    );
    expect(linted(dir, { CLANG: '2', SDK: '/sdk2', BUILD: '27C2' }).calls).toHaveLength(all);
  });

  it('takes no file for unchanged where its sum cannot be made', () => {
    const dir = tree();
    const fails = 'case "$*" in *.m*) exit 1 ;; esac; exec /usr/bin/shasum';
    const none = toolsOf({ shasum: `${fails} "$@"`, sha256sum: `${fails} -a 256 "$@"` });
    const PATH = `${none}:${TOOLS}:/usr/bin:/bin`;
    const all = linted(dir, { PATH }).calls.length;
    writeFileSync(join(dir, 'mac/Viewer/Beta.m'), '// changed\n');
    const again = linted(dir, { PATH });
    expect(again.calls).toHaveLength(all);
    expect(again.out).not.toContain('unchanged');
  });

  it('fails on a finding, prints all the file said, and never keeps it as clean', () => {
    const dir = tree();
    const found = linted(dir, { FIND: 'Beta.m', FIND_ANALYZER: 'Alpha.m' });
    expect(found.status).toBe(1);
    expect(found.out).toContain('mac/Viewer/Beta.m:1:1: error: a finding\nFAIL viewer (');
    expect(found.out).toContain('mac/Viewer/Beta.m:1:1: error: a finding\nFAIL viewer-test (');
    expect(found.out).toContain('mac/Viewer/Alpha.m:1:1: warning: a finding\nFAIL analyzer (');
    expect(found.out).toMatch(/^ok {3}app \(/m);
    // each finding is looked for again, and nothing else
    const after = linted(dir);
    expect(after.calls.sort()).toEqual(
      [
        `${MACOS} mac/Viewer/Beta.m -fsyntax-only ${WARNINGS.join(' ')}`,
        `${MACOS} -DMV_SELFTEST mac/Viewer/Beta.m -fsyntax-only ${WARNINGS.join(' ')}`,
        `${MACOS} -DMV_SELFTEST mac/Viewer/Alpha.m ${ANALYZE}`,
      ].sort(),
    );
    expect(after.status).toBe(0);
  });

  it("checks the window's Swift as one module, for the oldest macOS and with a warning an error", () => {
    const { dir } = passedClean();
    for (const f of ['Pane.swift', 'Row.swift', 'SelfTestRow.swift'])
      writeFileSync(join(dir, 'mac/Viewer', f), `// ${f}\n`);
    const r = linted(dir);
    expect(r.out).toMatch(/^ok {3}viewer-swift \(/m);
    const flags =
      'swiftc -typecheck -warnings-as-errors -strict-concurrency=complete -parse-as-library -swift-version 5 ' +
      '-module-name Viewer -target arm64-apple-macosx13.5 -import-objc-header mac/Viewer/Viewer-Bridging.h';
    expect(r.calls).toEqual([
      `${flags} mac/Viewer/Pane.swift mac/Viewer/Row.swift`,
      `${flags} -D MV_SELFTEST -Xcc -DMV_SELFTEST mac/Viewer/Pane.swift mac/Viewer/Row.swift mac/Viewer/SelfTestRow.swift`,
    ]);
    const found = linted(dir, { FIND_SWIFT: '1' });
    expect(found.status).toBe(1);
    expect(found.out).toContain('error: a finding\nFAIL viewer-swift (');
  });

  it('works on two files at a time, as every build here does', () => {
    const r = linted(tree(), { SLOW: '0.1' });
    expect(r.atOnce).toBe(2);
    expect(existsSync(join(root, '.gitignore'))).toBe(true);
    // its cache is under .ci, which git leaves out
    expect(readFileSync(join(root, '.gitignore'), 'utf8').split('\n')).toContain('.ci/');
    expect(SCRIPT).toContain('cache=.ci/cache/lint-native');
  });
});
