import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deviceState, run, type PackageInfo } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { z } from 'zod';

/** What an iOS app owns in its container; the rest there is the system's. */
export const DATA_FOLDERS = ['Documents', 'Library', 'tmp'];

/** A key of an app's Info.plist, as plutil writes it: `json`, or `raw` for a string. */
const plistKey = async (app: string, key: string, as: 'json' | 'raw') =>
  (await run('plutil', ['-extract', key, as, '-o', '-', join(app, 'Info.plist')])).stdout;

/** The platforms an app was built for, as its bundle says: `iPhoneOS`, `iPhoneSimulator`. */
const platformsOf = async (app: string) =>
  JSON.parse(await plistKey(app, 'CFBundleSupportedPlatforms', 'json')) as string[];

/** What an iOS device installs from: an app, an `.ipa`, a `.zip` with the app at its top (a CI artifact), an archive. */
const PACKAGE = /\.(app|ipa|zip|xcarchive)$/;

/** What each kind of device runs, and what to build for it instead of a build for the other kind. */
const BUILT_FOR = {
  iPhoneOS: [
    'an iPhone',
    "build it for a device, signed for this phone: in Xcode choose the iPhone or Any iOS Device as the destination, or xcodebuild -destination 'generic/platform=iOS'",
  ],
  iPhoneSimulator: [
    'a simulator',
    "build it for a simulator: in Xcode choose a simulator as the destination, or xcodebuild -destination 'generic/platform=iOS Simulator' (an .ipa is always a device's)",
  ],
} as const;

/** The one `.app` in `folder`, or a refusal that says what `path` holds instead. */
function oneApp(folder: string, path: string) {
  const apps = existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith('.app')) : [];
  const [app, other] = apps;
  if (app && !other) return join(folder, app);
  throw new DeviceError(
    'INVALID_ARGUMENT',
    app ? `${path} holds ${apps.length} apps: ${apps.join(', ')}` : `no .app in ${path}`,
    path.endsWith('.zip')
      ? 'give a .zip with one .app at its top, as a CI artifact of a build is, or the .app itself'
      : undefined,
  );
}

/**
 * The `.app` a package holds: itself, an `.ipa`'s under `Payload`, the one at a `.zip`'s top, or an `.xcarchive`'s.
 * What is unpacked goes in `unpack()`, a folder for it alone: `facts` unpacks what says what the app is, and no more.
 */
async function appOf(path: string, unpack: () => string, facts: boolean) {
  if (path.endsWith('.app')) return path;
  if (path.endsWith('.xcarchive')) return oneApp(join(path, 'Products/Applications'), path);
  const dir = unpack();
  const ipa = path.endsWith('.ipa');
  const within = ipa ? 'Payload/' : '';
  const only = facts ? [`${within}*.app/Info.plist`] : ipa ? ['Payload/*'] : [];
  // unzip's 11: nothing in it has that name, which the look below says in words
  await run('unzip', ['-q', path, ...only, '-d', dir], { timeout: 300_000 }).catch((e: unknown) => {
    if (!facts || (e as { code?: unknown }).code !== 11) throw e;
  });
  return oneApp(join(dir, within), path);
}

type Runs = 'iPhoneOS' | 'iPhoneSimulator';

/**
 * Work with an `.app`, or the one a package holds (`PACKAGE`): what this kind of device cannot run is refused first, as
 * the tools' own words say nothing of why.
 */
async function withApp<T>(
  given: string | string[],
  platform: Runs,
  work: (app: string) => Promise<T>,
  facts = false,
): Promise<T> {
  const [path = '', ...more] = [given].flat();
  if (more.length > 0)
    throw new DeviceError(
      'UNSUPPORTED',
      `an iOS app installs from one .app or .ipa, not ${more.length + 1} files`,
      'give path the one .app or .ipa',
    );
  if (/\.(apk|aab|apks)$/.test(path))
    throw new DeviceError(
      'UNSUPPORTED',
      `${path} is an Android app, and this is ${BUILT_FOR[platform][0]}`,
    );
  if (!PACKAGE.test(path) || !existsSync(path))
    throw new DeviceError(
      'INVALID_ARGUMENT',
      `not a local .app bundle, .ipa, .zip or .xcarchive: ${path}`,
    );
  let dir: string | undefined;
  try {
    const app = await appOf(path, () => (dir = mkdtempSync(join(tmpdir(), 'appdyno-ipa-'))), facts);
    const built = await platformsOf(app);
    if (!built.includes(platform)) {
      const other = Object.entries(BUILT_FOR).find(([p]) => built.includes(p))?.[1][0];
      throw new DeviceError(
        'UNSUPPORTED',
        `${path} is built for ${other ? `${other} (${built.join(', ')})` : built.join(', ')}, not for ${BUILT_FOR[platform][0]} (${platform}): nothing was sent to it`,
        BUILT_FOR[platform][1],
      );
    }
    return await work(app);
  } finally {
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Installs an `.app`, or the one a package holds, where it goes in as any other. `allowed` hears the bundle id once all
 * that can refuse here has passed and before anything reaches the device, and may refuse it by throwing.
 */
export const installingApp = (
  given: string | string[],
  platform: Runs,
  install: (app: string) => Promise<unknown>,
  allowed?: (app: string) => unknown,
) =>
  withApp(given, platform, async (app) => {
    if (allowed) await allowed((await plistKey(app, 'CFBundleIdentifier', 'raw')).trim());
    await install(app);
  });

/** What a package says of its app, with nothing sent to a device; one this kind cannot run is refused as its install is. */
export const packageInfo = (path: string, platform: Runs): Promise<PackageInfo> =>
  withApp(
    path,
    platform,
    async (app) => {
      const read = async (...keys: string[]) => {
        for (const key of keys) {
          const said = await plistKey(app, key, 'raw').catch(() => '');
          if (said.trim()) return said.trim();
        }
        return undefined;
      };
      const [id, name, version, build] = await Promise.all([
        read('CFBundleIdentifier'),
        read('CFBundleDisplayName', 'CFBundleName'),
        read('CFBundleShortVersionString'),
        read('CFBundleVersion'),
      ]);
      return {
        ...(id && { app: id }),
        ...(name && { name }),
        ...(version && { version }),
        ...(build && { build }),
      };
    },
    true,
  );

/**
 * The pseudo-languages, by Android's names for them, in the arguments iOS reads for each: every localized string twice
 * as long, and the layout and its writing right to left, as Xcode's pseudo-languages are.
 */
const PSEUDO: Readonly<Record<string, string[]>> = {
  'en-XA': ['-NSDoubleLocalizedStrings', 'YES'],
  'ar-XB': ['-AppleTextDirection', 'YES', '-NSForceRightToLeftWritingDirection', 'YES'],
};

/** A language for one launch, in the arguments the system reads for it. */
const languageArgs = (language: string | undefined) =>
  !language
    ? []
    : (PSEUDO[language] ?? [
        '-AppleLanguages',
        `(${language})`,
        '-AppleLocale',
        language.replace('-', '_'),
      ]);

/** The language each app is launched in by this tool, kept on this Mac: nothing on the device holds one for an app. */
const appLanguages = deviceState('app-languages', z.record(z.string(), z.string()));
const LANGUAGE = /^[A-Za-z]{2,3}([-_][A-Za-z0-9]{2,8})*$/;

/** The arguments of every launch this tool makes: its own language, else the one the app is held in. */
export const launchLanguage = (device: string, app: string, language?: string) =>
  languageArgs(language ?? appLanguages.read(device)?.[app]);

/**
 * An app held in a language for every launch this tool makes, or let go with ''; one that runs starts again in it.
 * What the answer says of where it holds.
 */
export async function holdAppLanguage(
  device: string,
  app: string,
  language: string,
  restart: () => Promise<void>,
) {
  if (language && !LANGUAGE.test(language))
    throw new DeviceError('INVALID_ARGUMENT', `locale: a language such as tr-TR, not ${language}`);
  appLanguages.update(device, (now = {}) => {
    const { [app]: _, ...rest } = now;
    const next = language ? { ...rest, [app]: language.replace('_', '-') } : rest;
    return Object.keys(next).length > 0 ? next : undefined;
  });
  await restart().catch((e: unknown) => {
    const held = language ? `held in ${language}` : 'let go';
    throw new DeviceError(
      e instanceof DeviceError ? e.code : 'INTERNAL',
      `${app} is ${held} for this tool's launches, but did not start again: ${e instanceof Error ? e.message : String(e)}`,
    );
  });
  return `${app}'s launches by this tool, not the system's own text`;
}

export const appLanguage = (device: string, app: string) => appLanguages.read(device)?.[app] ?? '';

/** A locale read with its languages after it, as a whole device's reads: `en_US (languages en-US, tr-TR)`. */
const WITH_LANGUAGES = /^(.*?) ?\(languages (.*)\)$/;

/**
 * A whole device's locale as `set` takes it: the locale, and its languages where the value lists them, `none` for no
 * list; a locale alone, none listed.
 */
export function wholeLocaleParts(value: string): { locale: string; languages?: string[] | 'none' } {
  const both = WITH_LANGUAGES.exec(value);
  if (!both) return { locale: value };
  const languages = both[2] === 'none' ? 'none' : (both[2] ?? '').split(', ').filter(Boolean);
  const wrong = languages === 'none' ? undefined : languages.find((l) => !/^[\w-]+$/.test(l));
  if (wrong !== undefined)
    throw new DeviceError('INVALID_ARGUMENT', `locale: a language is as tr-TR, not ${wrong}`);
  return { locale: both[1] ?? '', languages };
}

export function on(v: string, yes: string, no: string) {
  const word = ({ on: yes, true: yes, off: no, false: no } as Record<string, string>)[v] ?? v;
  if (word !== yes && word !== no) throw new DeviceError('INVALID_ARGUMENT', `on or off, not ${v}`);
  return word;
}

/** iOS's text sizes, as simctl and devicectl both take them. */
export const TEXT_SIZES = [
  'extra-small',
  'small',
  'medium',
  'large',
  'extra-large',
  'extra-extra-large',
  'extra-extra-extra-large',
  'accessibility-medium',
  'accessibility-large',
  'accessibility-extra-large',
  'accessibility-extra-extra-large',
  'accessibility-extra-extra-extra-large',
];

/** A text size iOS has, else a refusal that names them: simctl says "Invalid argument" to another and exits 0. */
export function textSize(value: string) {
  if (!TEXT_SIZES.includes(value))
    throw new DeviceError(
      'INVALID_ARGUMENT',
      `text_size on iOS is a size, not ${value}`,
      `one of ${TEXT_SIZES.join(', ')}`,
    );
  return value;
}

/** A text size that does not read back as it was set is refused, with what it reads. */
export function heldSize(value: string, now: string, said = '') {
  if (now !== value)
    throw new DeviceError(
      'UNSUPPORTED',
      `asked for text_size ${value} and it reads ${now}${said ? `: ${said}` : ''}`,
    );
}
