import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  inCheckout,
  NATIVE_PARTS,
  nativeBinary,
  nativeFile,
  NeedError,
  onMac,
} from '../src/index.js';
import { checkoutOf } from '../src/native.js';

const root = join(import.meta.dirname, '../../..');

describe('a native part', () => {
  it.each([
    ['viewer', 'main.m'],
    ['mac', 'TextScan.m'],
    ['ios', 'Appdyno.xcodeproj'],
    ['ios', 'SimHelper/SimHID.m'],
    ['ios', 'Branding'],
  ] as const)('%s has %s where the list says', (part, file) => {
    expect(existsSync(join(root, NATIVE_PARTS[part].repo, file))).toBe(true);
    expect(nativeFile(part, file)).toBe(join(root, NATIVE_PARTS[part].repo, file));
  });

  it('knows a checkout by the project in it, so a folder of that name is no checkout', () => {
    expect(inCheckout('ios')).toBe(join(root, 'ios'));
    expect(NATIVE_PARTS.agent.repo).toMatch(/^android\//);
  });

  it('takes for a checkout only the repository its code is a package of, not a project it is installed in', () => {
    /** A folder that has all a checkout is known by, and the folder some code of it would run from. */
    const tree = (...code: string[]) => {
      const top = mkdtempSync(join(tmpdir(), 'appdyno-native-'));
      mkdirSync(join(top, 'ios', 'Appdyno.xcodeproj'), { recursive: true });
      writeFileSync(join(top, 'package.json'), '{ "name": "appdyno-workspace" }');
      mkdirSync(join(top, ...code), { recursive: true });
      return { top, here: join(top, ...code) };
    };
    for (const code of [
      ['packages', 'core', 'src'],
      ['packages', 'core', 'dist'],
      // the one file of the published package, run where it was built
      ['packages', 'appdyno', 'dist'],
    ]) {
      const { top, here } = tree(...code);
      expect(checkoutOf(here), code.join('/')).toBe(top);
    }
    // a project with an `ios` of that name, and the root's name too, is still a project
    for (const code of [
      ['node_modules', 'appdyno', 'dist'],
      ['node_modules', '.pnpm', 'node_modules', 'appdyno', 'dist'],
    ]) {
      const { here } = tree(...code);
      expect(checkoutOf(here), code.join('/')).toBeUndefined();
    }
    const other = tree('packages', 'app', 'dist');
    writeFileSync(join(other.top, 'package.json'), '{ "name": "my-app" }');
    expect(checkoutOf(other.here)).toBeUndefined();
  });

  it('says what is missing, and from where', () => {
    expect(() => nativeFile('mac', 'NoSuch.m')).toThrow('NoSuch.m is missing from this install');
  });
});

describe('a compile', () => {
  afterEach(() => vi.unstubAllEnvs());

  it.skipIf(!onMac())(
    'of many sources, each on a core of its own, links them into one program',
    async () => {
      const dir = mkdtempSync(join(tmpdir(), 'appdyno-native-'));
      vi.stubEnv('APPDYNO_NATIVE_DIR', join(dir, 'built'));
      const sources = [0, 1, 2].map((i) => join(dir, `part${String(i)}.c`));
      writeFileSync(
        sources[0] ?? '',
        '#include <stdio.h>\nint one(void);\nint two(void);\nint main(void) { printf("%d", one() + two()); }\n',
      );
      writeFileSync(sources[1] ?? '', 'int one(void) { return 40; }\n');
      writeFileSync(sources[2] ?? '', 'int two(void) { return 2; }\n');
      const binary = await nativeBinary({ name: 'parts', sources, flags: ['clang', '-O2'] });
      expect(execFileSync(binary, { encoding: 'utf8' })).toBe('42');
      // the program's folder holds it alone: what each source was compiled into is kept apart, for the next build
      expect(readdirSync(dirname(binary))).toEqual(['parts']);
    },
  );

  it('with no compiler says what a person needs', async () => {
    vi.stubEnv('PATH', '/nowhere');
    await expect(
      nativeBinary({
        name: 'x',
        sources: [nativeFile('mac', 'TextScan.m')],
        flags: ['--no-such-flag', String(Date.now())],
      }),
    ).rejects.toBeInstanceOf(NeedError);
  });
});
