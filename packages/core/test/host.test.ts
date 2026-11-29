import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { onHost } from '@appdyno/testing/fake-host.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  hostCan,
  hostMust,
  hostName,
  needsMac,
  onMac,
  openPath,
  openssl,
  studioSdk,
  userDir,
  type MacOnly,
} from '../src/host.js';
import { stateDir } from '../src/state.js';

const root = join(import.meta.dirname, '../../..');
const MAC_ONLY: MacOnly[] = ['iOS', 'window', 'hub', 'textscan'];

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

/** Outside the iOS driver, which is the Mac's alone, what names a folder of the Mac's own, and why. */
const MAC_FOLDERS: Record<string, string> = {
  'packages/core/src/host.ts': "a person's folders on each host",
  'packages/appdyno/src/alert.ts': "the Mac's own sound: elsewhere a line on the terminal",
  'packages/cli/src/clients.ts': "a Mac client's own file, where its maker keeps it",
  'packages/cli/src/on-path.ts': "the Mac app's link, which the app alone makes",
  'packages/ops/src/builds-found.ts':
    "Xcode's DerivedData, where a Mac's builds are found: elsewhere there is none",
  'packages/driver-android/src/emulator-runs.ts':
    "an emulator's own run files on a Mac, read for the live window and to tell an emulator that ended",
};

describe('the host', () => {
  it("runs the Mac's own openssl, elsewhere the one on the PATH, and says so where a host has none", async () => {
    await onHost('linux', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'appdyno-openssl-'));
      writeFileSync(join(dir, 'openssl'), '#!/bin/sh\necho "on the path: $*"\n', { mode: 0o755 });
      vi.stubEnv('PATH', dir);
      expect((await openssl(['version'])).stdout).toBe('on the path: version\n');
      vi.stubEnv('PATH', mkdtempSync(join(tmpdir(), 'appdyno-none-')));
      await expect(openssl(['version'])).rejects.toMatchObject({
        code: 'UNSUPPORTED',
        message: 'this host has no openssl to make or read a certificate with',
        hint: 'install openssl',
      });
    });
    vi.unstubAllEnvs();
    await onHost('darwin', async () => {
      vi.stubEnv('PATH', '');
      expect((await openssl(['version'])).stdout).toMatch(/SSL/);
    });
    vi.unstubAllEnvs();
  });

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
      expect(needsMac('iOS')).toBe('iOS devices need a Mac; this host is Linux');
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

describe("a person's folders", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("on a Mac are its caches whatever XDG's variables say, and the SDK is Android Studio's", async () => {
    vi.stubEnv('XDG_STATE_HOME', '/x/state');
    vi.stubEnv('XDG_CACHE_HOME', '/x/cache');
    await onHost('darwin', () => {
      expect(userDir('state')).toBe(join(homedir(), 'Library/Caches'));
      expect(userDir('cache')).toBe(join(homedir(), 'Library/Caches'));
      expect(studioSdk()).toBe(join(homedir(), 'Library/Android/sdk'));
    });
  });

  it("on Linux are XDG's, or its defaults where a variable is unset or not absolute", async () => {
    await onHost('linux', () => {
      vi.stubEnv('XDG_STATE_HOME', '/x/state');
      vi.stubEnv('XDG_CACHE_HOME', '/x/cache');
      expect([userDir('state'), userDir('cache')]).toEqual(['/x/state', '/x/cache']);
      vi.stubEnv('XDG_STATE_HOME', '');
      vi.stubEnv('XDG_CACHE_HOME', 'relative/cache');
      expect([userDir('state'), userDir('cache')]).toEqual([
        join(homedir(), '.local/state'),
        join(homedir(), '.cache'),
      ]);
      expect(studioSdk()).toBe(join(homedir(), 'Android/Sdk'));
    });
  });

  it('keep the state where they always were on a Mac, and in XDG_STATE_HOME on Linux, unless APPDYNO_STATE_DIR says', async () => {
    const said = process.env.APPDYNO_STATE_DIR;
    delete process.env.APPDYNO_STATE_DIR;
    try {
      vi.stubEnv('XDG_STATE_HOME', '/x/state');
      await onHost('darwin', () =>
        expect(stateDir()).toBe(join(homedir(), 'Library/Caches/appdyno')),
      );
      await onHost('linux', () => expect(stateDir()).toBe('/x/state/appdyno'));
    } finally {
      process.env.APPDYNO_STATE_DIR = said;
    }
    await onHost('linux', () => expect(stateDir()).toBe(said));
  });

  it("are named in a path only where the Mac's own are meant", () => {
    const naming = code.filter(
      (f) =>
        /^packages\/[^/]+\/src\//.test(f) &&
        !f.startsWith('packages/driver-apple/') &&
        readFileSync(join(root, f), 'utf8').includes('Library/'),
    );
    expect(naming.sort()).toEqual(Object.keys(MAC_FOLDERS).sort());
  });
});

describe('a file opened for a person', () => {
  afterEach(() => vi.unstubAllEnvs());

  it("goes to each host's own opener, and to none, with no error, where there is none", async () => {
    const bin = mkdtempSync(join(tmpdir(), 'appdyno-opener-'));
    // the only openers this test can reach: each writes down what it was given
    for (const opener of ['open', 'xdg-open'])
      writeFileSync(join(bin, opener), `#!/bin/sh\necho "$1" > "${bin}/${opener}.said"\n`, {
        mode: 0o755,
      });
    vi.stubEnv('PATH', bin);
    const page = '/no/such/folder/page.html';
    for (const [host, opener] of [
      ['darwin', 'open'],
      ['linux', 'xdg-open'],
    ] as const) {
      await onHost(host, () => openPath(page));
      await vi.waitFor(
        () => expect(readFileSync(join(bin, `${opener}.said`), 'utf8')).toBe(`${page}\n`),
        { timeout: 5_000 },
      );
    }
    vi.stubEnv('PATH', mkdtempSync(join(tmpdir(), 'appdyno-no-opener-')));
    await onHost('linux', () => expect(() => openPath(page)).not.toThrow());
  });
});
