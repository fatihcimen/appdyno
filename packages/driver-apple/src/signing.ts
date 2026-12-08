import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { BRAND_VERSION, brandRunner } from './brand.js';
import { parsePlist, plistXml } from './usbmux.js';
import { plistText } from './webinspector.js';
import { run, must } from '@appdyno/core';

/**
 * Where the phone's signing comes from: a development profile for the runner and an identity. Without a
 * keychain the search list is asked (the login keychain, unlocked in a session); a password is needed
 * only for a keychain that is locked.
 */
export type PhoneSigning = { profile: string; keychain?: string; keychainPassword?: string };

/** Signing as a program gives it: a profile, or the team whose profile Xcode makes and renews. */
export type GivenSigning = Partial<PhoneSigning> & { team?: string };

/** A profile with less than this left signs nothing: a session would outlive it. */
export const USABLE_MS = 3_600_000;

/** From APPDYNO_IOS_PROFILE (with APPDYNO_IOS_KEYCHAIN, APPDYNO_IOS_KEYCHAIN_PASSWORD); nothing if unset. */
export function phoneSigningFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): PhoneSigning | undefined {
  const { APPDYNO_IOS_PROFILE: profile, APPDYNO_IOS_KEYCHAIN: keychain } = env;
  const keychainPassword = env.APPDYNO_IOS_KEYCHAIN_PASSWORD;
  if (!profile) return undefined;
  return { profile, ...(keychain && { keychain }), ...(keychainPassword && { keychainPassword }) };
}

export type Profile = {
  team: string;
  appId: string;
  certSha1: string[];
  devices: string[];
  expires?: string;
};

/** The runner's id under a profile: a wildcard's own, or the profile's id for a UI test runner. */
export function runnerAppId(appId: string): string {
  if (appId === '*') return 'dev.appdyno.Runner.xctrunner';
  if (appId.endsWith('.*')) return `${appId.slice(0, -1)}appdynoRunner.xctrunner`;
  if (appId.endsWith('.xctrunner')) return appId;
  throw new DeviceError(
    'INVALID_ARGUMENT',
    `the profile is for ${appId}, not a UI test runner (*.xctrunner) or a wildcard`,
  );
}

/** Development identities by certificate hash: those that sign, and the others with why `security` passes them over. */
export type Identities = { valid: Set<string>; unusable: Map<string, string> };

const STATUS_WORDS: Record<string, string> = {
  CSSMERR_TP_CERT_REVOKED: 'revoked',
  CSSMERR_TP_CERT_EXPIRED: 'expired',
};

/**
 * The development identities a `security find-identity` listing names. Even `-v` lists a revoked or expired one, with
 * its status after the name: such a one signs nothing a phone installs.
 */
export function developmentIdentities(listing: string): Identities {
  const ids: Identities = { valid: new Set(), unusable: new Map() };
  for (const m of listing.matchAll(
    /\b([0-9A-F]{40}) "(?:Apple Development|iPhone Developer):[^\n]*?"[ \t]*(.*)$/gm,
  )) {
    const hash = must(m[1], 'a hash');
    const status = (m[2] ?? '').trim().replace(/^\((.*)\)$/, '$1');
    if (status) ids.unusable.set(hash, STATUS_WORDS[status] ?? status);
    else ids.valid.add(hash);
  }
  return ids;
}

/** Each certificate, by its hash's first 8 characters, with what the keychain holds of it where that is no signing identity. */
export const certificateWords = (ids: Identities, certs: string[]) =>
  certs
    .map(
      (h) =>
        `${h.slice(0, 8)}${ids.valid.has(h) ? '' : ` ${ids.unusable.get(h) ?? 'not in the keychain'}`}`,
    )
    .join(', ');

export const NEW_CERTIFICATE =
  'make a new development certificate (Xcode, Settings, Accounts, Manage Certificates) and a profile with it';

const breadth = (id: string) => (id === '*' ? 2 : id.endsWith('.*') ? 1 : 0);
// Xcode's provisioning also makes one for the test app under our id, which is no runner's
const holdsRunner = (id: string) =>
  breadth(id) > 0 || (id.startsWith('dev.appdyno.') && id.endsWith('.xctrunner'));

/**
 * The profile that signs the runner for a phone: it names the phone, has not expired and a development
 * identity at hand has one of its certificates. Found by itself only under a wildcard or an id of ours:
 * a profile for another app's runner would put ours over theirs on the phone (name it with
 * APPDYNO_IOS_PROFILE if that is meant). The broadest wildcard first, then the latest expiry, then the
 * path, so the same machine always chooses the same profile.
 */
export function chooseProfile<P extends Profile & { path: string }>(
  profiles: P[],
  udid: string,
  identities: Set<string>,
  now = Date.now(),
): P | undefined {
  return profiles
    .filter(
      (p) =>
        p.devices.includes(udid) &&
        (p.expires === undefined || Date.parse(p.expires) > now) &&
        p.certSha1.some((h) => identities.has(h)) &&
        holdsRunner(p.appId),
    )
    .sort(
      (a, b) =>
        breadth(b.appId) - breadth(a.appId) ||
        Date.parse(b.expires ?? '') - Date.parse(a.expires ?? '') ||
        a.path.localeCompare(b.path),
    )[0];
}

/**
 * Why each profile that names the phone and could hold the runner signs nothing, by its file: its end, and each of its
 * certificates' identity as the keychain holds it. The same profile under several paths is said once.
 */
export function whySkipped(
  profiles: (Profile & { path: string })[],
  udid: string,
  ids: Identities,
  now = Date.now(),
): string[] {
  const said = profiles
    .filter((p) => p.devices.includes(udid) && holdsRunner(p.appId))
    .map((p) => {
      const on = p.expires ?? '';
      const end = on ? Date.parse(on) : Infinity;
      const why = [
        ...(end < now ? [`expired on ${on}`] : []),
        ...(end >= now && end < now + USABLE_MS ? [`ends within the hour, on ${on}`] : []),
        ...(p.certSha1.some((h) => ids.valid.has(h))
          ? []
          : [`certificates ${certificateWords(ids, p.certSha1)}`]),
      ];
      return why.length ? `${basename(p.path)} (${p.appId}): ${why.join('; ')}` : '';
    });
  return [...new Set(said.filter(Boolean))];
}

/** Identities of a keychain (no keychain: the search list). */
export const listIdentities = async (keychain?: string) =>
  (
    await run('security', [
      'find-identity',
      '-v',
      '-p',
      'codesigning',
      ...(keychain ? [keychain] : []),
    ])
  ).stdout;

export function parseProfile(xml: string): Profile {
  const p = parsePlist(xml) as Record<string, unknown>;
  const ent = (p.Entitlements ?? {}) as Record<string, unknown>;
  const team = plistText((p.TeamIdentifier as unknown[] | undefined)?.[0]);
  const full = plistText(ent['application-identifier']);
  return {
    team,
    appId: full.startsWith(`${team}.`) ? full.slice(team.length + 1) : full,
    // SHA-1 is how Apple names a signing identity (`security find-identity`, `codesign -s`): a name to match, no check
    certSha1: ((p.DeveloperCertificates as string[] | undefined) ?? []).map((b64) =>
      createHash('sha1').update(Buffer.from(b64, 'base64')).digest('hex').toUpperCase(),
    ),
    devices: ((p.ProvisionedDevices as string[] | undefined) ?? []).map(String),
    ...(typeof p.ExpirationDate === 'string' && { expires: p.ExpirationDate }),
  };
}

/**
 * A profile's own words: a signed message whose content, the property list, stands in it whole, as `security cms -D`
 * would give it. Read here, with no keychain and no process; the phone checks the signature.
 */
export async function readProfile(path: string): Promise<Profile> {
  const bytes = await readFile(path).catch((e: unknown) => {
    throw new DeviceError(
      'UNSUPPORTED',
      `cannot read the signing profile ${path}: ${e instanceof Error ? e.message : String(e)}`,
    );
  });
  const start = bytes.indexOf('<?xml');
  const end = bytes.indexOf('</plist>', start);
  if (start < 0 || end < 0)
    throw new DeviceError(
      'UNSUPPORTED',
      `${path} is not a provisioning profile: it holds no property list`,
    );
  return parseProfile(bytes.toString('utf8', start, end + '</plist>'.length));
}

/** The runner's entitlements: the minimum a development-signed UI test runner needs. */
export function runnerEntitlements(team: string, appId: string): string {
  const id = `${team}.${appId}`;
  return plistXml({
    'application-identifier': id,
    'com.apple.developer.team-identifier': team,
    'get-task-allow': true,
    'keychain-access-groups': [id],
  });
}

/** The stamp in CFBundleVersion: tells our build apart from any other runner with the same id. */
export const stampOf = (key: string) => `appdyno-${key.slice(0, 12)}`;

/**
 * The runner, re-signed for the phone: its bundle ids become the profile's (the test bundle's is the
 * runner's without ".xctrunner"), the profile is embedded, every bundle is signed inside out with the
 * profile's identity from the keychain. Cached per runner build, profile and identity.
 */
export async function signedRunner(
  builtApp: string,
  signing: PhoneSigning,
  cacheDir: string,
  now = Date.now(),
): Promise<{ app: string; appId: string; stamp: string; key: string; expires?: string }> {
  const profile = await readProfile(signing.profile);
  if (profile.expires && Date.parse(profile.expires) < now + USABLE_MS)
    throw new DeviceError(
      'UNSUPPORTED',
      `the runner's profile ${signing.profile} ${Date.parse(profile.expires) < now ? 'expired' : 'expires'} on ${profile.expires}`,
      'download it again, or name its team with `appdyno ios team <id>` and leave the profile out, so Xcode renews it',
    );
  const appId = runnerAppId(profile.appId);
  // the runner's entitlements allow a debugger: only a development identity signs it
  const ids = developmentIdentities(await listIdentities(signing.keychain));
  const identity = profile.certSha1.find((h) => ids.valid.has(h));
  if (!identity)
    throw new DeviceError(
      'UNSUPPORTED',
      `the keychain has no identity of the profile's certificates that signs: ${certificateWords(ids, profile.certSha1)}`,
      profile.certSha1.some((h) => ids.unusable.has(h)) ? NEW_CERTIFICATE : undefined,
    );
  const binary = join(builtApp, 'PlugIns/Runner.xctest/Runner');
  const key = createHash('sha256')
    .update(await readFile(binary))
    .update(await readFile(signing.profile))
    .update(identity)
    .update(`brand ${BRAND_VERSION}`)
    .digest('hex');
  const stamp = stampOf(key);
  const dir = join(cacheDir, key.slice(0, 16));
  const app = join(dir, 'Runner-Runner.app');
  const made = { app, appId, stamp, key, ...(profile.expires && { expires: profile.expires }) };
  if (existsSync(join(dir, '.ok'))) return made;

  const tmp = `${dir}.tmp`;
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { recursive: true });
  const tmpApp = join(tmp, 'Runner-Runner.app');
  await cp(builtApp, tmpApp, { recursive: true, verbatimSymlinks: true });
  const xctest = join(tmpApp, 'PlugIns/Runner.xctest');
  const plutil = (args: string[]) => run('plutil', args);
  await plutil(['-replace', 'CFBundleIdentifier', '-string', appId, join(tmpApp, 'Info.plist')]);
  await plutil(['-replace', 'CFBundleVersion', '-string', stamp, join(tmpApp, 'Info.plist')]);
  await plutil([
    '-replace',
    'CFBundleIdentifier',
    '-string',
    appId.replace(/\.xctrunner$/, ''),
    join(xctest, 'Info.plist'),
  ]);
  await cp(signing.profile, join(tmpApp, 'embedded.mobileprovision'));
  // the home screen shows it as appdyno, with its icon
  await brandRunner(tmpApp);
  for (const d of [tmpApp, xctest])
    await rm(join(d, '_CodeSignature'), { recursive: true, force: true });
  const entitlements = join(tmp, 'entitlements.plist');
  await writeFile(entitlements, runnerEntitlements(profile.team, appId));
  // the only keychain operation: unlocking a named one for codesign (its content is never changed)
  if (signing.keychain && signing.keychainPassword) {
    const { keychain } = signing;
    // a failed command's words hold its arguments, the password among them: said without them
    await run('security', ['unlock-keychain', '-p', signing.keychainPassword, keychain]).catch(
      () => {
        throw new DeviceError(
          'UNSUPPORTED',
          `the keychain ${keychain} could not be unlocked with the password given`,
        );
      },
    );
  }
  const sign = (path: string, extra: string[] = []) =>
    run(
      'codesign',
      [
        '--force',
        '--sign',
        identity,
        ...(signing.keychain ? ['--keychain', signing.keychain] : []),
        '--timestamp=none',
        ...extra,
        path,
      ],
      {
        timeout: 120_000,
      },
    );
  const inside = async (d: string) =>
    (await readdir(d).catch(() => [] as string[])).map((f) => join(d, f));
  for (const f of [
    ...(await inside(join(tmpApp, 'Frameworks'))),
    ...(await inside(join(xctest, 'Frameworks'))),
  ])
    await sign(f);
  await sign(xctest);
  await sign(tmpApp, ['--entitlements', entitlements]);
  await writeFile(join(tmp, '.ok'), key);
  await rm(dir, { recursive: true, force: true });
  await rename(tmp, dir);
  return made;
}

/** xcodebuild's input for the phone: the runner hosts the test bundle and is its own target app. */
export function phoneXctestrun(app: string, appId: string): string {
  return plistXml({
    Runner: {
      TestHostPath: app,
      TestBundlePath: '__TESTHOST__/PlugIns/Runner.xctest',
      UITargetAppPath: app,
      UITargetAppBundleIdentifier: appId,
      IsUITestBundle: true,
      IsXCTRunnerHostedTestBundle: true,
      IsAppHostedTestBundle: false,
      SystemAttachmentLifetime: 'keepNever',
      UserAttachmentLifetime: 'keepNever',
      TestingEnvironmentVariables: {},
      EnvironmentVariables: {},
      CommandLineArguments: [],
    },
    __xctestrun_metadata__: { FormatVersion: 1 },
  });
}
