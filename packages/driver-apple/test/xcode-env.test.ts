import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  chooseDeveloperDir,
  olderXcodeHint,
  xcodeEnv,
  xcodeTool,
  xcodeTools,
} from '../src/xcode-env.js';

const dev = (app: string) => `/Applications/${app}/Contents/Developer`;
const CLT = '/Library/Developer/CommandLineTools';

describe('the developer folder', () => {
  it('is the selected one when it is a full Xcode, wherever it lives', () => {
    const selected = '/Users/me/Applications/Xcode-26.0.app/Contents/Developer';
    expect(chooseDeveloperDir(selected, [{ dir: dev('Xcode-27.1.app'), version: '27.1' }])).toBe(
      selected,
    );
  });

  it('is the newest installed when the command line tools are selected', () => {
    const installed = [
      { dir: dev('Xcode.app'), version: '9.4' },
      { dir: dev('Xcode-27.1.0.app'), version: '27.1' },
      { dir: dev('Xcode-16.4.app'), version: '16.4' },
    ];
    expect(chooseDeveloperDir(CLT, installed)).toBe(dev('Xcode-27.1.0.app'));
    expect(chooseDeveloperDir(undefined, installed)).toBe(dev('Xcode-27.1.0.app'));
  });

  it('is none without any Xcode', () => {
    expect(chooseDeveloperDir(CLT, [])).toBeUndefined();
  });

  it('is DEVELOPER_DIR when that is set', () => {
    const env = { DEVELOPER_DIR: '/somewhere' };
    expect(xcodeEnv(env)).toBe(env);
  });
});

describe('an Xcode older than the simulator', () => {
  const xcode = { dir: dev('Xcode.app'), version: '26.5' };
  const installed = [
    xcode,
    { dir: dev('Xcode-27.1.app'), version: '27.1' },
    { dir: dev('Xcode-27.2.0.app'), version: '27.2' },
  ];

  it('is named with the runtime, and the newest installed Xcode as new is given to DEVELOPER_DIR', () => {
    expect(olderXcodeHint(xcode, '27.2', installed)).toBe(
      `appdyno works through Xcode 26.5 (${dev('Xcode.app')}), older than this simulator's iOS 27.2, and its trace tool hangs there: set DEVELOPER_DIR=${dev('Xcode-27.2.0.app')} (Xcode 27.2) where appdyno runs, or select it with xcode-select, then measure again`,
    );
    expect(olderXcodeHint(xcode, '27.2', [xcode])).toMatch(
      /hangs there: install Xcode 27 or newer, then measure again$/,
    );
  });

  it('says nothing where the Xcode is as new as the runtime', () => {
    expect(olderXcodeHint(xcode, '26.2', installed)).toBeUndefined();
    expect(
      olderXcodeHint({ dir: dev('Xcode-27.1.app'), version: '27.1' }, '27.2', installed),
    ).toBeUndefined();
  });
});

describe("a command of Xcode's", () => {
  it('runs by its own path in the developer folder, and by xcrun where the folder has none', () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-developer-'));
    mkdirSync(join(dir, 'usr/bin'), { recursive: true });
    writeFileSync(join(dir, 'usr/bin/simctl'), '');
    expect(xcodeTool('simctl', ['list'], { DEVELOPER_DIR: dir })).toEqual([
      join(dir, 'usr/bin/simctl'),
      ['list'],
    ]);
    expect(xcodeTool('devicectl', ['list'], { DEVELOPER_DIR: dir })).toEqual([
      'xcrun',
      ['devicectl', 'list'],
    ]);
    expect(xcodeTool('simctl', ['list'], {})).toEqual(['xcrun', ['simctl', 'list']]);
  });
});

describe("the Xcode of a run's record", () => {
  it('is the version and build xcodebuild says', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-xcodebuild-'));
    writeFileSync(
      join(dir, 'xcodebuild'),
      "#!/bin/sh\nprintf 'Xcode 27.2\\nBuild version 27B52\\n'\n",
      { mode: 0o755 },
    );
    vi.stubEnv('PATH', `${dir}:${String(process.env.PATH)}`);
    try {
      await expect(xcodeTools()).resolves.toEqual({ Xcode: '27.2 (27B52)' });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
