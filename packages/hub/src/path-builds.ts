import { resolve } from 'node:path';
import { versionSaid, type Device } from '@appdyno/core';
import { installedNow, madeOf } from '@appdyno/ops';
import type { ComparedBuild, OpenPath, PathId } from './path-checks.js';
import { installRefused } from './window-install.js';

/** A build's file as a page that compares two says it: which build of which app it is, or why this device takes none of it. */
export type BuildTold = ComparedBuild & {
  file: string;
  app?: string;
  name?: string;
  why?: string;
  fix?: string;
};

/** What a file a person chose is, read from it with nothing sent to the device. What only an install can tell is left out. */
export async function readBuild(device: Pick<Device, 'apps'>, file: string): Promise<BuildTold> {
  try {
    const { app, name, ...numbers } = (await device.apps.packageInfo?.(file)) ?? {};
    const version = versionSaid(numbers);
    return {
      file,
      ...(app && { app }),
      ...(name && { name }),
      ...(version && { version }),
      made: madeOf(file).getTime(),
    };
  } catch (e) {
    const { text, hint } = installRefused({ ok: false, text: (e as Error).message });
    return { file, why: text, ...(hint && { fix: hint }) };
  }
}

/** The build of an app a device has now, as an answer will name it: none where the app is not there, and its name unknown. */
export async function buildOn(device: Pick<Device, 'apps' | 'serial'>, app: string | undefined) {
  if (!app) return undefined;
  const is = await installedNow(device, app);
  const gone = !is && (await device.apps.appState(app).catch(() => undefined)) === 'not_installed';
  if (gone) return undefined;
  return {
    ...(is?.version && { version: is.version }),
    ...(is?.made && { made: Date.parse(is.made) }),
  };
}

/** A build of another app than the one compared, which the other's file or the page's choice says. */
export const OTHER_APP = 'This is a build of %@, and the app to compare is %@.';
/** What a page cannot know before its press, or that changed since it read the files. */
export const REFUSALS = {
  one: 'Both files are the same one. Choose the two builds to compare.',
  gone: 'The app is not on this device. Choose the file of its old build.',
};
export const otherApp = (app: string, want: string) =>
  OTHER_APP.replace('%@', app).replace('%@', want);

/** Why two builds cannot be compared, in a person's words; `old`: read from its file, or what the device has. */
export function refusalOf(
  old: BuildTold | ComparedBuild | undefined,
  next: BuildTold,
  app: string | undefined,
) {
  if (!old) return REFUSALS.gone;
  const first: Partial<BuildTold> = old;
  for (const { why, fix } of [first, next]) if (why) return [why, fix].filter(Boolean).join(' ');
  if (old.file === next.file) return REFUSALS.one;
  const want = app ?? first.app;
  const other = [first.app, next.app].find((id) => id && want && id !== want);
  return other && want && otherApp(other, want);
}

/** A build as a goal's file keeps it. */
export const keptBuild = ({ file, version, made }: ComparedBuild = {}): ComparedBuild => ({
  ...(file && { file }),
  ...(version && { version }),
  ...(made && { made }),
});

/** The steps of two builds compared in one go; the old one is installed first only where its file was given. */
export const COMPARES = [
  'before',
  'measure-before',
  'install',
  'measure-after',
  'verdict',
] as const;
/** What puts each build on the device. */
export const PUTS: Partial<Record<string, 'old' | 'new'>> = { before: 'old', install: 'new' };

/** What a Stop says: which of the two is on the device then. */
export const STOPS = {
  none: 'Stopped. Nothing was installed.',
  old: 'Stopped. The old build stays on the device.',
  new: 'Stopped. The new build stays on the device.',
};
export const stopSaid = (open: OpenPath) =>
  open.steps.install
    ? STOPS.new
    : open.builds?.old.file && open.steps.before
      ? STOPS.old
      : STOPS.none;

/** The same two files, neither made again since. */
const same = (a: ComparedBuild, b: ComparedBuild) => a.file === b.file && a.made === b.made;

/**
 * Whether a comparison asked for again goes on with the one that stopped, by what its old build came to: the same two
 * builds of the same app, measured the same way, once the old one was measured. `installed`: what is on the device now,
 * where the old build was what the device had: another build put there since is another comparison.
 */
export function goesOn(
  was: (OpenPath & { path: PathId }) | undefined,
  want: Pick<OpenPath, 'app' | 'measure'> & { builds: NonNullable<OpenPath['builds']> },
  stoppedAt: string | undefined,
  installed: string | undefined,
) {
  if (!was?.builds || !stoppedAt) return false;
  const measured = COMPARES.findIndex((id) => id === stoppedAt) >= COMPARES.indexOf('install');
  const { old, new: next } = was.builds;
  const known = [was.found?.installed, was.builds.put];
  return (
    measured &&
    was.app === want.app &&
    was.measure === want.measure &&
    same(old, want.builds.old.file ? want.builds.old : old) &&
    Boolean(old.file) === Boolean(want.builds.old.file) &&
    next.file === want.builds.new.file &&
    (old.file !== undefined || installed === undefined || known.includes(installed))
  );
}

/** The two builds a person asks to compare, by their whole paths. */
export const asked = (b: { old?: string; new: string }) => ({
  ...(b.old && { old: resolve(b.old) }),
  new: resolve(b.new),
});
