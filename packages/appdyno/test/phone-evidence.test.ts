import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { factsOf, merged, needed, problems, runOf } from '../scripts/release-evidence.mjs';
import { BARE, lib, root, sdkWith, toolsOf } from './ci-shell.js';
import { EMULATOR, SIMULATOR, START, mcpFile, soakFile } from './release-evidence-repo.js';

const SUITES = join(root, 'scripts/device-suites.mjs');
const FOUND = join(root, 'scripts/phone-found.mjs');
const IPHONE = '00001234-0123456789ABCDEF';
const PHONE = 'EXAMPLE0SERIAL00';
const COMMIT = 'a'.repeat(40);

const node = (args: string[], env: Record<string, string> = {}) =>
  spawnSync(process.execPath, args, { encoding: 'utf8', env: { ...process.env, ...env } });
const listed = (serial: string, ...more: string[]) =>
  node([SUITES, 'of', serial, ...more])
    .stdout.trim()
    .split('\n')
    .slice(1);

describe("a release's suites on a person's own phone", () => {
  it('are a list of their own, of those the phone takes, and an emulator and a simulator take all', () => {
    for (const id of ['emulator-5554', '00000000-0000-4000-8000-000000000001'])
      expect(listed(id, 'release')).toEqual(listed(id));
    for (const id of [PHONE, IPHONE]) {
      const all = listed(id);
      const some = listed(id, 'release');
      expect(some.length).toBeGreaterThan(9);
      expect(some.length).toBeLessThan(all.length);
      // in the order a sweep runs them
      expect(all.filter((f) => some.includes(f))).toEqual(some);
    }
  });

  it('open no app of the person, read no home or lock screen, and change no setting that is not put back', () => {
    // Android's Settings is named where a call on it is refused, and is opened by none of these
    const THEIRS =
      /com\.apple\.Preferences|open_settings|lock_device|KEYCODE_ALL_APPS|name: '(clipboard|airplane|wifi|language|dark)|ViewerProcess|viewerBinary|runHub\(/;
    for (const id of [PHONE, IPHONE])
      for (const f of listed(id, 'release'))
        expect([f, THEIRS.exec(readFileSync(join(root, f), 'utf8'))?.[0]]).toEqual([f, undefined]);
  });
});

describe('what a release is held to on phones', () => {
  it('is a sweep of an iPhone and of an Android phone for a new minor version, and of neither for a patch', () => {
    expect(needed('1.7.0')).toEqual(['simulator', 'android', 'iphone', 'android-phone']);
    expect(needed('2.0.0')).toEqual(['simulator', 'android', 'iphone', 'android-phone']);
    for (const patch of ['1.7.1', '2.3.4']) expect(needed(patch)).toEqual(['simulator', 'android']);
    // a tag of before there were any is checked as it was
    expect(needed('1.6.0')).toEqual(['simulator', 'android']);
  });

  const HOST = SIMULATOR.host;
  const PHONES = {
    iphone: { kind: 'iphone', device: 'iPhone 17 Pro', os: 'iOS 27.1 (24B83)', host: HOST },
    'android-phone': {
      kind: 'android-phone',
      device: 'Pixel 9',
      os: 'Android 16 (API 36)',
      host: HOST,
    },
  };
  const GATES = ['install', 'format', 'lint', 'lint-native', 'typecheck', 'unit', 'agent', 'build'];
  const report = {
    numPassedTests: 3,
    numFailedTests: 0,
    numPendingTests: 0,
    testResults: [{ assertionResults: [{ status: 'passed', fullName: 'one' }] }],
  };
  const run = (facts: typeof SIMULATOR, extra: { step: string; exit: number }[] = []) =>
    runOf(
      {
        stamp: new Date(START).toISOString().replace(/[-:]|\.\d+/g, ''),
        steps: [...GATES, 'scroll.test'].map((step) => ({ step, exit: 0 })).concat(extra),
      },
      () => report,
      facts.kind.includes('phone') ? undefined : soakFile(),
      facts,
      facts.kind.includes('phone') ? undefined : mcpFile(),
    );
  const left = (exit: number) => [
    { step: 'phone-before', exit: 0 },
    { step: 'phone-as-found', exit },
  ];
  const held = (version: string, runs: ReturnType<typeof run>[]) => {
    const e = runs.reduce(
      (was: ReturnType<typeof merged> | undefined, r) => merged(was, version, COMMIT, r),
      undefined,
    );
    return problems(e, {
      version,
      now: START + 3_600_000,
      since: (c) => (c === COMMIT ? [] : undefined),
      expected: { iphone: ['scroll'], 'android-phone': ['scroll'] },
    });
  };
  const virtual = [run(SIMULATOR), run(EMULATOR)];
  const android = run(PHONES['android-phone'], left(0));

  it('names each phone not swept, and passes with both, no soak asked of either', () => {
    expect(held('1.7.0', virtual)).toEqual([
      'no sweep of an iPhone',
      'no sweep of an Android phone',
    ]);
    expect(held('1.7.0', [...virtual, run(PHONES.iphone, left(0)), android])).toEqual([]);
    expect(held('1.7.1', virtual)).toEqual([]);
  });

  it('holds a phone swept for a patch to its suites all the same', () => {
    const red = run(PHONES.iphone, [...left(0), { step: 'watch.test', exit: 1 }]);
    expect(held('1.7.1', [...virtual, red])).toEqual(['iPhone 17 Pro: watch failed (exit 1)']);
  });

  it('refuses a sweep that does not say how it left the phone, or left it otherwise', () => {
    expect(held('1.7.0', [...virtual, run(PHONES.iphone), android])).toEqual([
      'iPhone 17 Pro: step phone-as-found did not run',
    ]);
    expect(held('1.7.0', [...virtual, run(PHONES.iphone, left(1)), android])).toEqual([
      'iPhone 17 Pro: step phone-as-found failed (exit 1)',
    ]);
  });

  it('is told from an emulator by its own kind, so neither answers for the other', () => {
    const say = (_: string, ...args: string[]) =>
      ({ 'ro.product.model': 'Pixel 9' })[args.at(-1) ?? ''] ?? '';
    expect(factsOf(PHONE, say)).toMatchObject({ kind: 'android-phone', device: 'Pixel 9' });
    expect(factsOf('emulator-5554', say)).toMatchObject({ kind: 'android' });
  });
});

describe('a phone before and after its sweep', () => {
  /** adb of a phone whose apps are the lines of `apps`, as `pm list packages -3` says them; each call into `calls`. */
  const phone = (after: string[], files = '') => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-phone-'));
    const adb = [
      `echo "$*" >> ${dir}/calls`,
      'case "$*" in',
      `  *"pm list packages -3"*) if [ -e ${dir}/ran ]; then cat ${dir}/after; else printf 'package:com.example.bank\\npackage:org.example.maps\\n'; fi ;;`,
      `  *"uninstall "*) grep -v "package:$4$" ${dir}/after > ${dir}/next; mv ${dir}/next ${dir}/after; echo Success ;;`,
      `  *"ls /data/local/tmp"*) [ -e ${dir}/ran ] && printf '${files}' ;;`,
      'esac',
      'exit 0',
    ].join('\n');
    const env = { ANDROID_HOME: sdkWith(adb) };
    const kept = join(dir, 'before.json');
    const before = node([FOUND, 'before', PHONE, kept], env);
    spawnSync('sh', [
      '-c',
      `printf '%s\\n' ${after.map((a) => `package:${a}`).join(' ')} > ${dir}/after; touch ${dir}/ran`,
    ]);
    const r = node([FOUND, 'after', PHONE, kept], env);
    return { before, r, kept, calls: readFileSync(join(dir, 'calls'), 'utf8') };
  };
  const THEIRS = ['com.example.bank', 'org.example.maps'];

  it('has what the sweep installed taken off, and nothing else, and says so with no name of their apps', () => {
    const { before, r, kept, calls } = phone([...THEIRS, 'dev.appdyno.fixture'], 'appdyno\\n');
    expect([before.status, before.stderr]).toEqual([0, '']);
    expect([r.status, r.stderr]).toEqual([0, '']);
    expect(calls.match(/uninstall \S+/g)).toEqual(['uninstall dev.appdyno.fixture']);
    expect(calls).toContain('rm -rf /data/local/tmp/appdyno');
    expect(before.stdout + r.stdout).not.toMatch(/bank|maps/);
    expect(r.stdout).toContain('the 2 apps that were there are there');
    // the list of a person's apps is not kept
    expect(existsSync(kept)).toBe(false);
  });

  it('fails where an app that was there is gone, by its name', () => {
    const { r } = phone(['com.example.bank']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('gone from the phone: org.example.maps');
  });

  it('leaves an app the person installed meanwhile, and says one came', () => {
    const { r, calls } = phone([...THEIRS, 'net.example.new']);
    expect(r.status).toBe(0);
    expect(calls).not.toContain('uninstall');
    expect(r.stdout).toContain('1 app came meanwhile, not by this sweep: left there');
  });

  it('ends a sweep before its first suite where the phone does not say what is on it', () => {
    const r = node([FOUND, 'before', PHONE, join(tmpdir(), 'none.json')], {
      ANDROID_HOME: sdkWith('echo "error: device offline" >&2; exit 1'),
    });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('did not say which apps it has');
  });
});

describe('what ci.sh asks of a phone', () => {
  const asked = (variable: string, id: string, tools: Record<string, string>, adb = '') =>
    lib(`device_ready ${variable} ${id}`, {
      PATH: `${toolsOf({ adb, ...tools })}:${BARE.PATH}`,
    });

  it('an iPhone that is reached and open, as a locked one fails every suite', () => {
    const says = (json: string) => ({
      xcrun: `while [ $# -gt 0 ]; do [ "$1" = --json-output ] && printf '%s' '${json}' > "$2"; shift; done`,
    });
    const at = (json: string) => asked('APPDYNO_IPHONE_UDID', IPHONE, says(json));
    expect(at('{"result":{"passcodeRequired":false}}').status).toBe(0);
    const locked = at('{"result":{"passcodeRequired":true}}');
    expect([locked.status, locked.stderr]).toEqual([
      2,
      'the iPhone is locked: open it, and leave it open for the sweep (Settings, Display & Brightness, Auto-Lock)\n',
    ]);
    const gone = at('{"error":{"code":1000}}');
    expect(gone.status).toBe(2);
    expect(gone.stderr).toContain(`devicectl does not reach ${IPHONE}`);
  });

  it('an Android phone that is open, and an emulator only to answer', () => {
    const adb = (locked: boolean) =>
      `case "$*" in *get-state) echo device ;; *dumpsys*) echo "  isKeyguardShowing=${String(locked)}" ;; esac`;
    const at = (id: string, locked: boolean) =>
      asked('APPDYNO_ANDROID_SERIAL', id, {}, adb(locked));
    expect(at(PHONE, false).status).toBe(0);
    expect(at('emulator-5554', true).status).toBe(0);
    const r = at(PHONE, true);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('the phone is locked: open it');
  });

  it("installs the fixture on an Android phone by appdyno, which answers the phone's own question of it", () => {
    const put = (id: string, evidence: number) =>
      lib(
        [
          `evidence=${String(evidence)} mx=()`,
          'step() { echo "$*" }',
          `before_sweep APPDYNO_ANDROID_SERIAL ${id}`,
        ].join('\n'),
      ).stdout.trim();
    const apk = 'android/fixture/build/outputs/apk/debug/fixture-debug.apk';
    expect(put(PHONE, 1)).toBe(
      `fixture-install node scripts/phone-found.mjs install ${PHONE} ${apk}`,
    );
    // a sweep that is no evidence runs push.test.ts too, on whatever phone it was given
    expect(put(PHONE, 0)).toBe(`fixture-install install_fixture ${PHONE} push-fixture`);
    expect(put('emulator-5554', 1)).toBe(
      'fixture-install install_fixture emulator-5554 push-fixture',
    );
  });

  it('puts the check of what was there around the suites of a release, and no soak on a phone', () => {
    const text = readFileSync(join(root, 'scripts/ci.sh'), 'utf8');
    expect(text).toContain('device-suites.mjs of $all_on $( ((evidence)) && echo release)');
    const at = (words: string) => text.indexOf(words);
    expect(at('step phone-before ')).toBeGreaterThan(at('export $variable=$all_on'));
    expect(at('step phone-before ')).toBeLessThan(at('before_sweep $variable $all_on'));
    expect(at('step phone-as-found ')).toBeGreaterThan(at('if ! sweep; then'));
    const soak = lib(
      `evidence=1 soaking=0 variable=APPDYNO_ANDROID_SERIAL all_on=${PHONE} phone=1 night= rerun=\nwaited() { echo waited }\nstep() { echo "step $*" }\nrelease_soak`,
    );
    expect([soak.status, soak.stdout]).toEqual([0, '']);
  });
});
