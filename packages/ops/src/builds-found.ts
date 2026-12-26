import { readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { ago, readState, stateDir, updateState, type BuildKind } from '@appdyno/core';
import { z } from 'zod';

/** A build found on this Mac: its path, name and kind, when it was made, and whether the device in use takes it. */
export type Build = { path: string; name: string; kind: BuildKind; at: string; fits: boolean };

const KIND_WORDS: Record<BuildKind, string> = {
  simulator: 'an iOS simulator build',
  iphone: 'an iPhone build',
  apk: 'an Android APK',
  aab: 'an Android App Bundle',
};

/** Where Xcode keeps what it builds, and the symbols of each: a package or a dSYM there is one this Mac made. */
export const xcodeFolder = () => join(homedir(), 'Library/Developer/Xcode');

/** Where an install reads a package beside the folders a tool reads: what Xcode built, and what the person downloaded. */
export const packageFolders = () => [xcodeFolder(), join(homedir(), 'Downloads')];

const Projects = z.array(z.string());
const projectsFile = () => join(stateDir(), 'projects.json');
/** The projects kept, newest first. */
const KEPT = 20;
/** How many builds an answer offers. */
const OFFERED = 10;
/** How far down a folder a Gradle module's `build` or an Xcode build's `Build/Products` is looked for: `android/app/build`. */
const DEPTH = 4;
/** What holds no build of the project's own, and is large: never walked. */
const SKIP = /^(\.|node_modules$|Pods$|DerivedData$|intermediates$)/;

/** A project `build_and_run` built, so that its builds are found later. */
export const keepProject = (folder: string) =>
  updateState(projectsFile(), Projects, (now = []) =>
    [folder, ...now.filter((p) => p !== folder)].slice(0, KEPT),
  );

/** The folders in `dir`, by name; none where it cannot be read. */
const foldersIn = (dir: string) => {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
  } catch {
    return [];
  }
};

const made = (path: string, kind: BuildKind) => {
  try {
    return { path, name: basename(path), kind, at: statSync(path).mtime.toISOString() };
  } catch {
    return undefined;
  }
};

/** An Xcode build's apps for a simulator or an iPhone, in its `Build/Products`, by the folder's own name. */
const xcodeApps = (products: string) =>
  foldersIn(products).flatMap((config) => {
    const kind = config.endsWith('-iphonesimulator')
      ? 'simulator'
      : config.endsWith('-iphoneos')
        ? 'iphone'
        : undefined;
    if (!kind) return [];
    const dir = join(products, config);
    return foldersIn(dir)
      .filter((f) => f.endsWith('.app'))
      .map((f) => made(join(dir, f), kind));
  });

/** A Gradle module's APKs and bundles, under its `build/outputs`. */
const gradleOutputs = (outputs: string) =>
  (['apk', 'bundle'] as const).flatMap((sub) => {
    const dir = join(outputs, sub);
    let names: string[];
    try {
      names = readdirSync(dir, { recursive: true, encoding: 'utf8' });
    } catch {
      return [];
    }
    const ext = sub === 'apk' ? '.apk' : '.aab';
    return names
      .filter((n) => n.endsWith(ext))
      .map((n) => made(join(dir, n), sub === 'apk' ? 'apk' : 'aab'));
  });

/**
 * The builds in a folder, `DEPTH` folders down at most: a Gradle module's outputs, in its `build`, and an Xcode build's
 * products, in its `Build`, neither of which is walked further.
 */
function buildsIn(dir: string, depth = DEPTH): ReturnType<typeof made>[] {
  const name = basename(dir);
  // a Gradle module's, or the folder xcodebuild's -derivedDataPath named, as CI names it
  if (name === 'build')
    return [...gradleOutputs(join(dir, 'outputs')), ...xcodeApps(join(dir, 'Build/Products'))];
  if (name === 'Build') return xcodeApps(join(dir, 'Products'));
  if (depth === 0) return [];
  return foldersIn(dir)
    .filter((f) => !SKIP.test(f) && !/\.(app|xcarchive)$/.test(f))
    .flatMap((f) => buildsIn(join(dir, f), depth - 1));
}

/**
 * The newest builds on this Mac, those `takes` says the device takes first: Xcode's DerivedData for a simulator and an
 * iPhone, and the Gradle outputs of `folder`, else of each project `build_and_run` built. Only names, kinds and dates
 * are read.
 */
export function buildsFound(takes: (kind: BuildKind) => boolean, folder?: string): Build[] {
  const derived = join(xcodeFolder(), 'DerivedData');
  const found = [
    ...(folder
      ? []
      : foldersIn(derived).flatMap((p) => xcodeApps(join(derived, p, 'Build/Products')))),
    ...(folder ? [folder] : (readState(projectsFile(), Projects) ?? [])).flatMap((p) =>
      buildsIn(p),
    ),
  ];
  const seen = new Set<string>();
  return found
    .filter((b): b is NonNullable<typeof b> => !!b && !seen.has(b.path) && !!seen.add(b.path))
    .map((b) => ({ ...b, fits: takes(b.kind) }))
    .sort((a, b) => Number(b.fits) - Number(a.fits) || b.at.localeCompare(a.at))
    .slice(0, OFFERED);
}

/** The builds as a line each: name, kind and age, whether this device takes it, and where it is. */
export const buildLines = (builds: Build[], now = Date.now()) =>
  builds.map(
    (b) =>
      `${b.name}, ${KIND_WORDS[b.kind]}, ${ago(b.at, now)}${b.fits ? '' : ', not for this device'}: ${b.path}`,
  );
