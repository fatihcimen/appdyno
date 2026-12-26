import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { run } from './run.js';

/**
 * What this host is and can do, read here alone: a test fakes `process.platform` to be another host
 * (`@appdyno/testing/fake-host.js`). A Mac runs all of appdyno; Linux drives Android.
 */

/** What only a Mac does, in the words a refusal of it says: Xcode drives iOS, AppKit draws the windows, Vision reads. */
const MAC_ONLY = {
  iOS: 'iOS devices need a Mac',
  window: 'the live window needs a Mac',
  hub: 'the hub needs a Mac',
  textscan: "reading a picture's words needs a Mac",
} as const;

export type MacOnly = keyof typeof MAC_ONLY;

/** The platform as Node names it, `darwin` or `linux`: a download's key, a record's word. */
export const hostOs = () => process.platform;

/** This host is a Mac, with its own tools: `vm_stat`, `osascript`, `open`, Xcode's. */
export const onMac = () => hostOs() === 'darwin';

/** This host as a person names it. */
export const hostName = () => (onMac() ? 'macOS' : hostOs() === 'linux' ? 'Linux' : hostOs());

/** Whether this host does `what`: a Mac does each of them, and no other host does any. */
export const hostCan = (_what: MacOnly) => onMac();

/** The one sentence that refuses `what` on this host: `iOS devices need a Mac; this host is Linux`. */
export const needsMac = (what: MacOnly) => `${MAC_ONLY[what]}; this host is ${hostName()}`;

/** Refuses `what` in that sentence, `UNSUPPORTED`, where this host cannot do it. */
export function hostMust(what: MacOnly) {
  if (!hostCan(what)) throw new DeviceError('UNSUPPORTED', needsMac(what));
}

const XDG = {
  state: { name: 'XDG_STATE_HOME', home: '.local/state' },
  cache: { name: 'XDG_CACHE_HOME', home: '.cache' },
} as const;

/**
 * A person's folder for files of a kind: on a Mac `~/Library/Caches` for both, whatever XDG's variables say; elsewhere
 * XDG's, `state` for what is kept (tokens, measurements, a push service's key) and `cache` for what is fetched or built
 * again. A variable that is not an absolute path is passed over, as XDG says.
 */
export function userDir(kind: keyof typeof XDG) {
  if (onMac()) return join(homedir(), 'Library/Caches');
  const said = process.env[XDG[kind].name];
  return said && isAbsolute(said) ? said : join(homedir(), XDG[kind].home);
}

/**
 * Where appdyno keeps what may not be lost: one folder of this person's, from their home folder alone, and no folder of
 * caches, which a cleaner empties. No variable moves it.
 */
export const keptDir = (...names: string[]) =>
  join(homedir(), onMac() ? 'Library/Application Support' : '.local/state', 'appdyno', ...names);

/**
 * Where the wrong tries of a saved device passcode are counted, kept: each place a variable moved it to would count from
 * 0, and a count that is gone reads as none.
 */
export const passcodeDir = () => keptDir('passcode');

/**
 * `openssl` with `args`, to its end: the Mac's own, and on another host the one on the PATH, as `zip` is; refused in
 * words where the host has none.
 */
export async function openssl(args: string[], timeout = 30_000) {
  try {
    return await run(onMac() ? '/usr/bin/openssl' : 'openssl', args, { timeout });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    throw new DeviceError(
      'UNSUPPORTED',
      'this host has no openssl to make or read a certificate with',
      'install openssl',
    );
  }
}

/** Where Android Studio puts the SDK on this host. */
export const studioSdk = () => join(homedir(), onMac() ? 'Library/Android/sdk' : 'Android/Sdk');

/**
 * Opens a file as a person would, by `open` on a Mac and `xdg-open` elsewhere, left to run on its own: where neither
 * opens it, the path the caller printed stands.
 */
export function openPath(path: string) {
  const opener = spawn(onMac() ? 'open' : 'xdg-open', [path], { detached: true, stdio: 'ignore' });
  opener.on('error', () => undefined);
  opener.unref();
}
