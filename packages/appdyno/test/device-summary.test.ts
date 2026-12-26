import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '../../..');

/** An SDK whose adb answers an Android 14 emulator's properties, and whose emulator says its version. */
function sdk() {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-summary-'));
  const tools = {
    'platform-tools/adb': `case "$*" in
  *ro.product.model) echo sdk_gphone64_x86_64 ;;
  *ro.build.version.release) echo 14 ;;
  *ro.build.version.sdk) echo 34 ;;
  *ro.build.id) echo UE1A.230829.050 ;;
esac`,
    'emulator/emulator':
      'echo "INFO    | Android emulator version 37.2.13.0 (build_id 14360464) (CL:N/A)"',
  };
  for (const [path, body] of Object.entries(tools)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), `#!/bin/sh\n${body}\n`);
    chmodSync(join(dir, path), 0o755);
  }
  return dir;
}

/** The summary of a report whose suites had these statuses. */
function summarize(suites: Record<string, string[]>) {
  const dir = sdk();
  const testResults = Object.entries(suites).map(([file, statuses]) => ({
    name: join(root, 'device-tests', file),
    startTime: 1_000,
    endTime: 301_000,
    assertionResults: statuses.map((status) => ({ status })),
  }));
  writeFileSync(join(dir, 'report.json'), JSON.stringify({ testResults }));
  const r = spawnSync(
    process.execPath,
    [
      join(root, 'scripts/device-summary.mjs'),
      'emulator-5554',
      join(dir, 'report.json'),
      join(dir, 'out'),
    ],
    { encoding: 'utf8', env: { PATH: process.env.PATH, ANDROID_HOME: dir, GITHUB_SHA: 'abc' } },
  );
  const summary = readFileSync(join(dir, 'out/device-summary.md'), 'utf8');
  return { status: r.status, stderr: r.stderr, summary };
}

const passed = (n: number) => Array.from({ length: n }, () => 'passed');

describe("the Android smoke's summary", () => {
  it('has the row of the tested versions, what ran it, and each suite', () => {
    const r = summarize({
      'android.test.ts': passed(47),
      'keys.test.ts': [...passed(8), 'skipped'],
    });
    expect(r.status).toBe(0);
    expect(r.summary).toMatch(
      /\| device \| OS \| Xcode \| date \|\n\| --- \| --- \| --- \| --- \|\n\| Android emulator, sdk_gphone64_x86_64 \| Android 14, API 34 \(UE1A\.230829\.050\) \| none \| \d{4}-\d\d-\d\d \|/,
    );
    expect(r.summary).toMatch(
      /^Commit `abc`, on .+, emulator 37\.2\.13\.0\. The contract suite whole/m,
    );
    expect(r.summary).toContain('| android.test.ts | 47 | 0 | 0 | 300 |');
    expect(r.summary).toContain('| keys.test.ts | 8 | 0 | 1 | 300 |');
  });

  it('fails where the contract suite did not run whole, with the summary written', () => {
    const skipped = summarize({ 'android.test.ts': [...passed(46), 'skipped'] });
    expect(skipped.status).toBe(3);
    expect(skipped.stderr).toContain('the contract suite did not run whole: 46 ran, 1 skipped');
    expect(skipped.summary).toContain('| android.test.ts | 46 | 0 | 1 | 300 |');
    const missing = summarize({ 'keys.test.ts': passed(9) });
    expect(missing.status).toBe(3);
    expect(missing.stderr).toContain('the contract suite did not run whole: not in the report');
  });

  it('fails where a suite beside it ran nothing, which the check of the whole report passes', () => {
    const r = summarize({ 'android.test.ts': passed(47), 'keys.test.ts': ['skipped', 'skipped'] });
    expect(r.status).toBe(3);
    expect(r.stderr.trim()).toBe('keys.test.ts ran nothing');
  });
});
