// What the tests of scripts/ci.sh and its parts share: the repository, a shell with none of this Mac's tools, ci-lib.sh
// sourced in it, and tools of a test's own for its PATH.
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const root = join(import.meta.dirname, '../../..');

/** An SDK folder for ANDROID_HOME: empty, or with an adb that is this shell script. */
export const sdkWith = (adb?: string) => {
  const sdk = mkdtempSync(join(tmpdir(), 'appdyno-sdk-'));
  if (adb !== undefined) {
    mkdirSync(join(sdk, 'platform-tools'));
    writeFileSync(join(sdk, 'platform-tools/adb'), `#!/bin/sh\n${adb}\n`);
    chmodSync(join(sdk, 'platform-tools/adb'), 0o755);
  }
  return sdk;
};

/** None of this Mac's own tools: no adb, no mise, no node. */
export const BARE = { PATH: '/usr/bin:/bin', HOME: tmpdir(), DEVELOPER_DIR: '/none' };

/** What ci.sh is made of, sourced by itself: `script` runs after it, in `cwd`, a new folder unless one is given. */
export const lib = (
  script: string,
  env: Record<string, string> = {},
  cwd = mkdtempSync(join(tmpdir(), 'appdyno-ci-')),
) =>
  spawnSync('zsh', ['-c', `source ${join(root, 'scripts/ci-lib.sh')} || exit 99\n${script}`], {
    encoding: 'utf8',
    cwd,
    env: { ...BARE, ...env },
  });

/** A folder for the PATH with a tool for each name, each this shell script: what ci.sh asks of this Mac, answered. */
export const toolsOf = (scripts: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-tools-'));
  for (const [name, script] of Object.entries(scripts)) {
    writeFileSync(join(dir, name), `#!/bin/sh\n${script}\n`);
    chmodSync(join(dir, name), 0o755);
  }
  return dir;
};
