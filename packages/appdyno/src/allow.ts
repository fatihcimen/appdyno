import { readFileSync } from 'node:fs';
import {
  DEFAULT_POLICY,
  OWN_WAIT_MS,
  projectHidden,
  secretsOf,
  ServerContext,
  SHARE_BY_LIBRARY,
  ToolError,
  writeDirsOf,
  type Policy as ToolPolicy,
} from '@appdyno/ops';
import type { ConnectOptions, Policy, Signing, TeamSigning } from './library.js';
import { deviceProviders } from './providers.js';

/** An `allowDevices` or `allowUrls` as a program gave it: plain JavaScript can give anything, said here, not as a TypeError on every call. */
export function regularExpression(
  given: unknown,
  [name, example] = ['allowDevices', '/^emulator-/'],
): RegExp | undefined {
  if (given === undefined || given instanceof RegExp) return given;
  throw new ToolError(
    `${name} takes a regular expression, as ${example}, not ${typeof given === 'object' ? 'an object' : `a ${typeof given}`}`,
    'INVALID_ARGUMENT',
    'new RegExp(text) makes one of a pattern held as text',
  );
}

/** A list of texts as a program gave it, said here where it is none. */
function texts(given: unknown, name: string): string[] {
  if (given === undefined) return [];
  if (Array.isArray(given) && given.every((x) => typeof x === 'string')) return given;
  throw new ToolError(`${name} takes a list of texts, as ['a', 'b']`, 'INVALID_ARGUMENT');
}

/** What a program allows, by either spelling: the options `connect` has by name, and `policy`, which adds to them. */
type Allowed = Pick<
  ConnectOptions,
  'allowDevices' | 'allowUrls' | 'allowWrite' | 'allowBuild' | 'secrets'
> & { policy?: Policy };

/**
 * A program's options as the policy the tools keep, for `connect` and for a device opened from code alike. A link's
 * list is `policy.urls`, else `allowUrls`; secrets and folders are those of both, and those the environment names for
 * a server: `APPDYNO_SECRETS`, `APPDYNO_SECRETS_FILE` and `APPDYNO_ALLOW_WRITE`. The headers and fields the project's
 * `.appdyno/redact` lists are hidden for a program as for a server, by the folder it runs in.
 */
export function policyFor(given: Allowed): ToolPolicy {
  const { policy = {} } = given;
  const devices = regularExpression(given.allowDevices);
  const urls =
    regularExpression(policy.urls, ['policy.urls', '/^myapp:/']) ??
    regularExpression(given.allowUrls, ['allowUrls', '/^myapp:/']);
  const named = projectHidden();
  return {
    ...DEFAULT_POLICY,
    ...(devices && { devices }),
    ...(urls && { urls }),
    ...(given.allowBuild === true && { allowBuild: true }),
    ...(process.env.APPDYNO_ASK === '1' && { asks: 'person' as const }),
    // a program names such a phone itself, and it is reached by its name alone
    allowCloud: true,
    // off by either: the variable that turns it off for a server turns it off for a program too
    ...((policy.passcode === false || process.env.APPDYNO_NO_PASSCODE === '1') && {
      passcode: false,
    }),
    apps: texts(policy.apps, 'policy.apps'),
    // `secrets` by its name takes one text too, as it did before `policy` was there
    secrets: secretsOf(process.env, [
      ...[given.secrets ?? []].flat(),
      ...texts(policy.secrets, 'policy.secrets'),
    ]),
    ...(named.length > 0 && { named }),
    writeDirs: writeDirsOf([
      ...texts(given.allowWrite, 'allowWrite'),
      ...texts(policy.write, 'policy.write'),
    ]),
  };
}

/**
 * How long a program's waits for what another process holds last, as a context takes them: `waitMs` as it gave it,
 * and 5 minutes for a pool device where it gave none, as a program is no client with a short call.
 */
export function waitsOf(given: { waitMs?: unknown }) {
  const { waitMs } = given;
  if (waitMs !== undefined && !(typeof waitMs === 'number' && waitMs >= 0))
    throw new ToolError('waitMs is a number of ms, 0 or more', 'INVALID_ARGUMENT');
  return { ...(waitMs !== undefined && { waitMs }), defaultWaitMs: OWN_WAIT_MS };
}

/**
 * An iPhone's signing as a program gave it: a profile's path, and no other field but a keychain and its password; or a
 * team's id alone.
 */
export function signingOf(given: unknown): Signing | TeamSigning | undefined {
  if (given === undefined) return undefined;
  const { profile, keychain, keychainPassword, team } = given as Record<string, unknown>;
  const text = (x: unknown): x is string | undefined => x === undefined || typeof x === 'string';
  if (team !== undefined && profile === undefined && keychain === undefined) {
    if (typeof team !== 'string' || !/^[A-Z0-9]{10}$/.test(team))
      throw new ToolError(
        'signing.team is a team id: 10 capital letters and digits',
        'INVALID_ARGUMENT',
      );
    return { team };
  }
  if (typeof profile !== 'string' || !profile || !text(keychain) || !text(keychainPassword))
    throw new ToolError(
      "signing takes a provisioning profile's path as profile, and a keychain and keychainPassword as texts; or a team's id alone, as team",
      'INVALID_ARGUMENT',
    );
  return {
    profile,
    ...(keychain !== undefined && { keychain }),
    ...(keychainPassword !== undefined && { keychainPassword }),
  };
}

/** This package's version, from its own manifest, which `src` and `dist` both sit beside: none where it cannot be read. */
function ownVersion() {
  try {
    const manifest = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    return (JSON.parse(manifest) as { version?: string }).version;
  } catch {
    return undefined;
  }
}

/** The context a program's calls go through, of its options: the program is the person's own, as a command line is. */
export function contextOf(options: Omit<ConnectOptions, 'devices'>) {
  const version = ownVersion();
  const { device, app, share = process.env.APPDYNO_SHARE === '1' } = options;
  return new ServerContext(
    policyFor(options),
    deviceProviders(false, undefined, undefined, {}, signingOf(options.signing)),
    {
      ...(device && { device }),
      ...(app && { app }),
      claims: { share, how: SHARE_BY_LIBRARY },
      ...waitsOf(options),
      tool: 'appdyno library',
      env: process.env,
      ...(version && { version }),
    },
  );
}
