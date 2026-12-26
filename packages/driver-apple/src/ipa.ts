import { run } from '@appdyno/core';
import { readPlist } from './usbmux.js';

/** The app's own Info.plist in an `.ipa`: an app inside it, as a watch's, has one too. */
const INFO = /^Payload\/[^/]+\.app\/Info\.plist$/m;

/** An `.ipa`'s bundle id, read by `unzip` alone, so that a host with no Xcode reads it too. */
export async function ipaId(path: string): Promise<string | undefined> {
  const { stdout: names } = await run('unzip', ['-Z1', path], { maxBuffer: 64 * 1024 * 1024 });
  const info = INFO.exec(names)?.[0];
  if (!info) return undefined;
  // a name is a pattern to unzip: a bracket in an app's name stands for itself
  const member = info.replace(/[[\]*?\\]/g, '\\$&');
  const { stdout } = await run('unzip', ['-p', path, member], { encoding: 'buffer' });
  const plist = readPlist(stdout) as { CFBundleIdentifier?: unknown };
  return typeof plist.CFBundleIdentifier === 'string' ? plist.CFBundleIdentifier : undefined;
}
