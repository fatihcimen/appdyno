import type { ErrorCode } from '@appdyno/protocol';

const UNINSTALL_FIRST =
  'uninstalling it first takes the installed app away with all it keeps on the device; nothing uninstalls it by itself';

/** `adb install`'s refusals a person can act on, by the reason it names: the code, what it means and what to do. */
export const REFUSED: Record<string, [ErrorCode, string, string]> = {
  INSTALL_FAILED_UPDATE_INCOMPATIBLE: [
    'PERMISSION_REQUIRED',
    'the app on the device is signed with another key',
    `install a build signed with the installed app's key; or ${UNINSTALL_FIRST}`,
  ],
  INSTALL_FAILED_VERSION_DOWNGRADE: [
    'INVALID_ARGUMENT',
    'the file is an older version than the app on the device',
    `install a build whose versionCode is at least the installed one's; or ${UNINSTALL_FIRST}`,
  ],
  INSTALL_FAILED_INSUFFICIENT_STORAGE: [
    'UNSUPPORTED',
    'the device has no room for it',
    'a person frees space on the device (Settings, Storage), then install again',
  ],
  INSTALL_FAILED_OLDER_SDK: [
    'UNSUPPORTED',
    "the device's Android is older than the app's minSdk",
    'install it on a device with a newer Android, or build it with a lower minSdk',
  ],
  INSTALL_FAILED_NO_MATCHING_ABIS: [
    'UNSUPPORTED',
    "its native libraries are for another processor than the device's",
    "build it for the device's ABI (adb shell getprop ro.product.cpu.abilist), or install it on another device",
  ],
};

/** The makers whose phones refuse an install over USB with no prompt while their own switch for it is off. */
export const XIAOMI = /\b(xiaomi|redmi|poco)\b/i;
/** A refusal sooner than this had no prompt for anyone to answer: a phone that asks gives a person 10 s. */
export const AT_ONCE_MS = 5_000;

/** What Android 17 warns of a `.dm` it cannot load, after it installed the app; alone, a refusal for it. */
export const WRONG_PROFILE = 'The profile is in the wrong format';

const INSTALLED = /^(Success|Completed with warning\(s\))$/;

/** What the device warned of, in its own words, where it says after it that it installed the app all the same. */
export const warningOf = (out: string) => {
  const at = out.search(/^Warning\b/m);
  const lines = out
    .slice(at)
    .split('\n')
    .map((l) => l.trim());
  if (at < 0 || !lines.some((l) => INSTALLED.test(l))) return undefined;
  return lines
    .filter((l) => l && !INSTALLED.test(l))
    .join(' ')
    .replace(/^Warning:?\s*/, '');
};
