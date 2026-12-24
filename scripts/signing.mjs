// Who signs what a release gives a person to run, and how Apple is asked to scan it: for scripts/build-app.mjs and
// scripts/build-helpers.mjs. With no identity they sign ad hoc. These turn on the rest; each is a secret the person
// releasing holds, and none is ever looked up on this machine:
//   APPDYNO_SIGN_IDENTITY     the Developer ID Application identity below, and no other
//   APPDYNO_NOTARY_APPLE_ID, APPDYNO_NOTARY_PASSWORD, APPDYNO_NOTARY_TEAM     notarize: a double click opens it
//   APPDYNO_NOTARY_PROFILE    the same from `notarytool store-credentials`, which keeps the password off the process list
//
// --release refuses a build that is not signed and notarized: a release opens with a double click, or it is no release.
import { execFileSync } from 'node:child_process';

/** The oldest macOS a program of a release runs on. */
export const MIN_MACOS = '13.5';

const IDENTITY = 'Developer ID Application: Fatih Cimen (BKXMF846AT)';

export const { APPDYNO_SIGN_IDENTITY: identity } = process.env;
const { APPDYNO_NOTARY_PROFILE: profile } = process.env;
const [appleId, password, team] = ['APPLE_ID', 'PASSWORD', 'TEAM'].map(
  (k) => process.env[`APPDYNO_NOTARY_${k}`],
);
/** How notarytool logs in; none, and nothing is notarized. */
const credentials = profile
  ? ['--keychain-profile', profile]
  : appleId && password && team
    ? ['--apple-id', appleId, '--password', password, '--team-id', team]
    : [];
export const notary = credentials.length > 0;

if (identity && identity !== IDENTITY) throw new Error(`only ${IDENTITY} signs this app`);
if (notary && !identity) throw new Error('notarizing needs APPDYNO_SIGN_IDENTITY');
if (process.argv.includes('--release') && !(identity && notary))
  throw new Error(
    'a release is signed and notarized: set APPDYNO_SIGN_IDENTITY, and APPDYNO_NOTARY_PROFILE or APPDYNO_NOTARY_APPLE_ID, _PASSWORD and _TEAM',
  );

/**
 * @param {string} file
 * @param {...string} args
 */
export const sh = (file, ...args) =>
  execFileSync(file, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

/**
 * With the hardened runtime, which notarizing asks for.
 * @param {string} path
 * @param {...string} more
 */
export function codesign(path, ...more) {
  const how = identity ? ['--sign', identity, '--timestamp'] : ['--sign', '-'];
  sh('codesign', '--force', '--options', 'runtime', ...how, ...more, path);
}

/**
 * notarytool, signed in.
 * @param {string} verb
 * @param {...string} args
 */
export const notarytool = (verb, ...args) =>
  sh('xcrun', 'notarytool', verb, ...credentials, ...args);
