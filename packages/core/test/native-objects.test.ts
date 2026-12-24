import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CARRIED,
  helpersCarried,
  nativeBinary,
  nativeId,
  type NativeBuild,
} from '../src/native.js';

/**
 * xcrun with no compiler behind it. What it compiles with is the SDK of SDK_VERSION and the clang of CLANG, each asked
 * a line of CALLS.tools, and the question that has FAIL in it fails. Each other call is a line of CALLS, and the file
 * after `-o` holds the files after it, so an object holds its source and a program the objects it was linked from. A
 * source that says `broken` fails, as clang can, after its output was begun; one that says `held back` waits for the
 * file GO, at most 10 s. A link of an empty object fails, as one of a source that says `calls nothing` does.
 */
const XCRUN = `#!/bin/sh
case "$*" in
  *--show-sdk-*|*--version*)
    printf '%s\\n' "$*" >> "$CALLS.tools"
    case "$*" in *"\${FAIL:-none}"*) echo "xcrun: error: no such SDK" >&2; exit 1 ;; esac
    case "$*" in
      *--show-sdk-path*) echo /sdk ;;
      *--show-sdk-version*) echo "\${SDK_VERSION:-27.2}" ;;
      *--show-sdk-build-version*) echo 27C1 ;;
      *) echo "clang \${CLANG:-1}" ;;
    esac
    exit 0 ;;
esac
printf '%s\\n' "$*" >> "$CALLS"
case " $* " in *' -c '*) links= ;; *) links=1 ;; esac
while [ "$1" != -o ]; do shift; done
out=$2
shift 2
if grep -q 'held back' "$@"; then
  for i in $(seq 1 200); do [ -e "$GO" ] && break; sleep 0.05; done
fi
if [ "$links" ]; then
  for o in "$@"; do [ -s "$o" ] || { echo "ld: file is empty in '$o'" >&2; exit 1; }; done
  if grep -q 'calls nothing' "$@"; then echo 'Undefined symbols for architecture arm64:' >&2; exit 1; fi
fi
cat "$@" > "$out"
if grep -q broken "$@"; then echo "error: broken" >&2; exit 1; fi
`;

let dir: string;
let calls: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'appdyno-objects-'));
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'xcrun'), XCRUN);
  chmodSync(join(bin, 'xcrun'), 0o755);
  calls = join(dir, 'calls');
  writeFileSync(calls, '');
  vi.stubEnv('PATH', `${bin}:${process.env.PATH ?? ''}`);
  vi.stubEnv('CALLS', calls);
  vi.stubEnv('APPDYNO_NATIVE_DIR', join(dir, 'built'));
  vi.stubEnv('GO', join(dir, 'go'));
});
afterEach(() => vi.unstubAllEnvs());

/** A build of three sources and a header, in a folder of its own. */
function build(): NativeBuild & { sources: string[]; headers: string[] } {
  const src = join(dir, 'src');
  mkdirSync(src, { recursive: true });
  const sources = ['main.m', 'one.m', 'two.m'].map((f) => join(src, f));
  for (const s of sources) writeFileSync(s, `// ${s}\n`);
  const header = join(src, 'parts.h');
  writeFileSync(header, '// parts\n');
  return { name: 'parts', sources, headers: [header], flags: ['clang', '-O2'] };
}

/** What xcrun was asked since the last look: the sources compiled, and how many links. */
function asked() {
  const lines = readFileSync(calls, 'utf8').split('\n').filter(Boolean);
  writeFileSync(calls, '');
  const compiled = lines.filter((l) => l.includes(' -c ')).map((l) => l.split('/').pop());
  return { compiled: compiled.sort(), links: lines.length - compiled.length };
}

const kept = () => readdirSync(join(dir, 'built', 'objects', 'parts'));

/** How many times xcrun was asked what it compiles with. */
const toolsAsked = () =>
  existsSync(`${calls}.tools`) ? readFileSync(`${calls}.tools`, 'utf8').split('\n').length - 1 : 0;

describe('a build of many sources', () => {
  it('compiles only the source that changed, and links the objects it kept of the others', async () => {
    const b = build();
    const first = await nativeBinary(b);
    expect(asked()).toEqual({ compiled: ['main.m', 'one.m', 'two.m'], links: 1 });
    writeFileSync(b.sources[1] ?? '', '// one, changed\n');
    const second = await nativeBinary(b);
    expect(asked()).toEqual({ compiled: ['one.m'], links: 1 });
    expect(readFileSync(second, 'utf8')).toBe(
      `// ${b.sources[0] ?? ''}\n// one, changed\n// ${b.sources[2] ?? ''}\n`,
    );
    // each build is still a program of its own, by the same name in a folder of its id
    expect(second).not.toBe(first);
    expect(dirname(dirname(second))).toBe(join(dir, 'built'));
    expect(second.endsWith('/parts')).toBe(true);
    expect(readdirSync(dirname(second))).toEqual(['parts']);
  });

  it('is found at once the second time, with nothing compiled', async () => {
    const b = build();
    const first = await nativeBinary(b);
    // by the id it always had, so that a program built before is still found
    const id = createHash('sha256');
    for (const f of [...b.sources, ...b.headers]) id.update(readFileSync(f));
    expect(basename(dirname(first))).toBe(id.update('clang -O2').digest('hex').slice(0, 16));
    asked();
    const tools = toolsAsked();
    await expect(nativeBinary(b)).resolves.toBe(first);
    expect(asked()).toEqual({ compiled: [], links: 0 });
    // nor is the compiler asked what it is
    expect(toolsAsked()).toBe(tools);
  });

  it.each([
    [
      'a header',
      (b: ReturnType<typeof build>) => {
        writeFileSync(b.headers[0] ?? '', '// parts, changed\n');
        return b;
      },
    ],
    ['a flag', (b: ReturnType<typeof build>) => ({ ...b, flags: [...b.flags, '-DMORE'] })],
    [
      'the oldest macOS it is for',
      (b: ReturnType<typeof build>) => {
        writeFileSync(b.sources[1] ?? '', '// one, changed\n');
        return { ...b, env: { ...process.env, MACOSX_DEPLOYMENT_TARGET: '14.0' } };
      },
    ],
    // as the build's environment chooses it: an Xcode updated in place, or another chosen
    [
      'the compiler',
      (b: ReturnType<typeof build>) => {
        writeFileSync(b.sources[1] ?? '', '// one, changed\n');
        return { ...b, env: { ...process.env, CLANG: '2' } };
      },
    ],
    [
      'the SDK',
      (b: ReturnType<typeof build>) => {
        writeFileSync(b.sources[1] ?? '', '// one, changed\n');
        return { ...b, env: { ...process.env, SDK_VERSION: '27.4' } };
      },
    ],
  ])('compiles every source again after a change of %s', async (_, change) => {
    const b = build();
    await nativeBinary(b);
    asked();
    await nativeBinary(change(b));
    expect(asked()).toEqual({ compiled: ['main.m', 'one.m', 'two.m'], links: 1 });
  });

  it('keeps the objects of its last program alone', async () => {
    const b = build();
    await nativeBinary(b);
    const before = kept();
    expect(before).toHaveLength(3);
    writeFileSync(b.sources[1] ?? '', '// one, changed\n');
    await nativeBinary(b);
    const after = kept();
    expect(after).toHaveLength(3);
    expect(after.filter((f) => before.includes(f))).toHaveLength(2);
  });

  it.each(['--show-sdk-build-version', '--version'])(
    'where xcrun does not answer %s, compiles every source, and keeps or takes away nothing',
    async (question) => {
      const b = build();
      await nativeBinary(b);
      const before = kept();
      asked();
      writeFileSync(b.sources[1] ?? '', '// one, changed\n');
      vi.stubEnv('FAIL', question);
      const binary = await nativeBinary(b);
      expect(asked()).toEqual({ compiled: ['main.m', 'one.m', 'two.m'], links: 1 });
      expect(readFileSync(binary, 'utf8')).toContain('// one, changed\n');
      expect(kept()).toEqual(before);
    },
  );

  it('keeps nothing of a source that failed, and makes no program', async () => {
    const b = build();
    writeFileSync(b.sources[2] ?? '', '// broken\n');
    await expect(nativeBinary(b)).rejects.toThrow('broken');
    const objects = join(dir, 'built', 'objects', 'parts');
    const held = existsSync(objects) ? kept() : [];
    expect(held.map((f) => readFileSync(join(objects, f), 'utf8')).join('')).not.toContain(
      'broken',
    );
    // nor any part of the program, or of what it was compiled into
    for (const id of readdirSync(join(dir, 'built')).filter((f) => f !== 'objects'))
      expect(readdirSync(join(dir, 'built', id))).toEqual([]);
    asked();
    writeFileSync(b.sources[2] ?? '', '// two, mended\n');
    await nativeBinary(b);
    expect(asked().compiled).toContain('two.m');
  });

  it('links what it took of the objects kept, though another build of its name took them away meanwhile', async () => {
    const b = build();
    await nativeBinary(b);
    asked();
    writeFileSync(b.sources[1] ?? '', '// one, held back\n');
    const held = nativeBinary(b);
    // it compiles once it has taken all it had kept
    while (!readFileSync(calls, 'utf8').includes('one.m')) await sleep(20);
    // none of its sources is held back, or it would wait for the first
    const other = { ...b, sources: b.sources.map((f) => join(dir, 'other', basename(f))) };
    mkdirSync(join(dir, 'other'));
    for (const f of other.sources) writeFileSync(f, '// of another checkout\n');
    await nativeBinary(other);
    expect(kept()).toHaveLength(3);
    writeFileSync(join(dir, 'go'), '');
    expect(readFileSync(await held, 'utf8')).toBe(
      `// ${b.sources[0] ?? ''}\n// one, held back\n// ${b.sources[2] ?? ''}\n`,
    );
  });

  it('compiles again what it kept where a kept object is damaged, and keeps it whole', async () => {
    const b = build();
    await nativeBinary(b);
    // as a Mac that lost its power just after the build can leave them
    for (const f of kept()) writeFileSync(join(dir, 'built', 'objects', 'parts', f), '');
    asked();
    writeFileSync(b.sources[1] ?? '', '// one, changed\n');
    const binary = await nativeBinary(b);
    expect(readFileSync(binary, 'utf8')).toBe(
      `// ${b.sources[0] ?? ''}\n// one, changed\n// ${b.sources[2] ?? ''}\n`,
    );
    expect(asked()).toEqual({ compiled: ['main.m', 'one.m', 'two.m'], links: 2 });
    writeFileSync(b.sources[1] ?? '', '// one, changed again\n');
    await nativeBinary(b);
    expect(asked()).toEqual({ compiled: ['one.m'], links: 1 });
  });

  it('compiles nothing again where the sources themselves do not link', async () => {
    const b = build();
    await nativeBinary(b);
    asked();
    writeFileSync(b.sources[1] ?? '', '// one calls nothing\n');
    await expect(nativeBinary(b)).rejects.toThrow('Undefined symbols');
    expect(asked()).toEqual({ compiled: ['one.m'], links: 1 });
  });

  it('made twice at once, gives both the one program, and keeps each object once', async () => {
    const b = build();
    const [one, two] = await Promise.all([nativeBinary(b), nativeBinary(b)]);
    expect(one).toBe(two);
    expect(readFileSync(one, 'utf8')).toBe(b.sources.map((s) => `// ${s}\n`).join(''));
    expect(kept()).toHaveLength(3);
  });
});

describe('a program the package carries built', () => {
  /** A package's folder of built programs, `parts` among them, said to be of the sources `id` names. */
  const carried = (id: string) => {
    const folder = join(dir, 'carried');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'parts'), 'built by the release');
    writeFileSync(join(folder, CARRIED), JSON.stringify({ parts: id }));
    return folder;
  };

  it('is run as it is, and nothing is compiled or asked of a compiler', async () => {
    const b = build();
    const folder = carried(await nativeId(b));
    await expect(nativeBinary(b, folder)).resolves.toBe(join(folder, 'parts'));
    expect(asked()).toEqual({ compiled: [], links: 0 });
    expect(toolsAsked()).toBe(0);
    expect(existsSync(join(dir, 'built'))).toBe(false);
  });

  it('of other sources, or gone, or of a list that does not read, leaves the build to this Mac', async () => {
    const b = build();
    const other = carried(await nativeId(b));
    writeFileSync(b.sources[1] ?? '', '// one, changed\n');
    const made = await nativeBinary(b, other);
    expect(made.startsWith(join(dir, 'built'))).toBe(true);
    const gone = carried(await nativeId(b));
    rmSync(join(gone, 'parts'));
    await expect(nativeBinary(b, gone)).resolves.toBe(made);
    const broken = carried('');
    writeFileSync(join(broken, CARRIED), '{');
    await expect(nativeBinary(b, broken)).resolves.toBe(made);
    await expect(nativeBinary(b, join(dir, 'no such folder'))).resolves.toBe(made);
  });

  it('or by the app leaves this Mac nothing to compile, which doctor asks no compiler for', () => {
    vi.stubEnv('APPDYNO_HELPERS', undefined);
    expect(helpersCarried(carried('any'))).toBe(true);
    expect(helpersCarried(join(dir, 'no such folder'))).toBe(false);
    vi.stubEnv('APPDYNO_HELPERS', '/Applications/Appdyno.app/Contents/Helpers');
    expect(helpersCarried(join(dir, 'no such folder'))).toBe(true);
  });
});
