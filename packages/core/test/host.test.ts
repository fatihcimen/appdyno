import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { onHost } from '@appdyno/testing/fake-host.js';
import { describe, expect, it } from 'vitest';
import { hostCan, hostMust, hostName, needsMac, onMac, type MacOnly } from '../src/host.js';

const root = join(import.meta.dirname, '../../..');
const MAC_ONLY: MacOnly[] = ['ios', 'window', 'hub', 'textscan'];

const filesIn = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((f) => {
        const p = join(dir, f);
        if (f === 'node_modules' || f === 'dist') return [];
        return statSync(p).isDirectory() ? filesIn(p) : /\.(ts|mjs|js)$/.test(f) ? [p] : [];
      })
    : [];

/** Every file of code, its tests and scripts among them. */
const code = [
  ...readdirSync(join(root, 'packages')).flatMap((pkg) =>
    ['src', 'test', 'scripts'].flatMap((dir) => filesIn(join(root, 'packages', pkg, dir))),
  ),
  ...filesIn(join(root, 'scripts')),
  ...filesIn(join(root, 'device-tests')),
].map((file) => relative(root, file));

/** Where the platform is read: by `process`, or by `node:os`, which reads the same. */
const READS_PLATFORM = [
  /\bprocess\.platform\b/,
  /\bos\.platform\b/,
  /import\s*\{[^}]*\bplatform\b[^}]*\}\s*from\s*'(node:)?os'/,
];
/** The host's one reader, and the fake a test is another host by. */
const READERS = ['packages/core/src/host.ts', 'packages/testing/src/fake-host.ts'];

describe('the host', () => {
  it('on a Mac does all of it', async () => {
    await onHost('darwin', () => {
      expect(onMac()).toBe(true);
      expect(hostName()).toBe('macOS');
      for (const what of MAC_ONLY) {
        expect(hostCan(what)).toBe(true);
        expect(() => hostMust(what)).not.toThrow();
      }
    });
  });

  it('on Linux refuses each Mac-only part UNSUPPORTED, in one sentence that names the host', async () => {
    await onHost('linux', () => {
      expect(onMac()).toBe(false);
      expect(hostName()).toBe('Linux');
      expect(needsMac('ios')).toBe('iOS devices need a Mac; this host is Linux');
      for (const what of MAC_ONLY) {
        expect(hostCan(what)).toBe(false);
        expect(() => hostMust(what)).toThrow(
          expect.objectContaining({
            code: 'UNSUPPORTED',
            message: expect.stringMatching(/ needs? a Mac; this host is Linux$/) as string,
          }),
        );
      }
    });
  });

  it('is the host it was once the fake is done', async () => {
    const was = process.platform;
    await expect(
      onHost(was === 'linux' ? 'darwin' : 'linux', () => {
        throw new Error('midway');
      }),
    ).rejects.toThrow('midway');
    expect(process.platform).toBe(was);
  });

  it('is read in one file alone', () => {
    expect(code.length).toBeGreaterThan(800);
    expect(code).toContain('device-tests/run-report.test.ts');
    const readers = code.filter(
      (f) =>
        f !== relative(root, import.meta.filename) &&
        READS_PLATFORM.some((r) => r.test(readFileSync(join(root, f), 'utf8'))),
    );
    expect(readers.sort()).toEqual(READERS);
  });

  it('sees each way of reading it', () => {
    const reads = (s: string) => READS_PLATFORM.some((r) => r.test(s));
    expect(reads("if (process.platform === 'darwin')")).toBe(true);
    expect(reads("import { arch, platform } from 'node:os';")).toBe(true);
    expect(reads('os.platform()')).toBe(true);
    expect(reads("import type { Platform } from '@appdyno/protocol';")).toBe(false);
    expect(reads('d.platform')).toBe(false);
  });
});
