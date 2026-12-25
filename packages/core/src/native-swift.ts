import { dirname, join } from 'node:path';
import { run } from './run.js';

/** What a build with Swift among its sources needs besides them. */
export type SwiftPart = {
  /** The header of what its Swift reads of its Objective-C, one of the build's headers. */
  bridge: string;
  /** The oldest macOS it is for, where MACOSX_DEPLOYMENT_TARGET names none: swiftc does not read that. */
  floor: string;
};

type Opts = { env?: NodeJS.ProcessEnv; timeout: number };

export const isSwift = (file: string) => file.endsWith('.swift');

/** The kinds of Mac clang's words name, by `-arch` each, or this one's. */
function archsOf(flags: string[]): string[] {
  const named = flags.filter((_, i) => flags[i - 1] === '-arch');
  return named.length > 0 ? named : [process.arch === 'arm64' ? 'arm64' : 'x86_64'];
}

/** What a build's Swift is compiled by, but for the kind of Mac: with `flags`, whose names defined it has too. */
export const swiftWords = (part: SwiftPart, flags: string[]) => [
  'swiftc',
  '-parse-as-library',
  '-O',
  '-wmo',
  '-swift-version',
  '5',
  '-module-name',
  'Viewer',
  '-import-objc-header',
  part.bridge,
  ...flags.filter((f) => f.startsWith('-D')).flatMap((f) => [f, '-Xcc', f]),
];

/**
 * The Swift files of a build, one module, compiled into the one object `to`: for each kind of Mac by itself, as swiftc
 * makes one at a time where clang takes several, and then joined.
 */
export async function swiftObject(
  part: SwiftPart,
  flags: string[],
  sources: string[],
  to: string,
  opts: Opts,
) {
  const macos = (opts.env ?? process.env).MACOSX_DEPLOYMENT_TARGET ?? part.floor;
  const archs = archsOf(flags);
  const made = archs.map((arch) => (archs.length > 1 ? `${to}-${arch}` : to));
  await Promise.all(
    archs.map((arch, i) => {
      const target = ['-target', `${arch}-apple-macosx${macos}`];
      const words = [...swiftWords(part, flags), ...target, '-c', '-o', made[i] ?? '', ...sources];
      return run('xcrun', words, opts);
    }),
  );
  if (archs.length > 1) await run('xcrun', ['lipo', '-create', ...made, '-output', to], opts);
}

/** Where clang, which links a build, finds the libraries a Swift object names: swiftc knows them by itself. */
export async function swiftLibraries(opts: Opts): Promise<string[]> {
  const asked = (words: string[]) => run('xcrun', words, opts).then((r) => r.stdout.trim());
  const [sdk, swiftc] = await Promise.all([
    asked(['--show-sdk-path']),
    asked(['--find', 'swiftc']),
  ]);
  return [
    `-L${join(sdk, 'usr/lib/swift')}`,
    `-L${join(dirname(dirname(swiftc)), 'lib/swift/macosx')}`,
  ];
}
