import { ago, type CallScope, type Device, type ViewerControl } from '@appdyno/core';
import { askInApp, type ServerContext } from '@appdyno/ops';

/** What an op answered, as a pane shows it. */
type Answer = { ok: boolean; text: string; hint?: string };

/** Why not, in a person's words where the op said one of `INSTALL_SAYS`. */
export const installRefused = (answer: Answer): Answer => {
  const said = INSTALL_SAYS.find(([words]) => words.test(answer.text));
  return said ? { ok: false, text: said[1], hint: said[2] } : answer;
};
/** One op's call by a pane, as `windowSends` makes it. */
type Call = (
  name: string,
  op: string,
  args: Record<string, unknown>,
  app?: string,
  theirs?: boolean | CallScope['ask'],
  pathTheirs?: boolean,
) => Promise<{ answer: Answer; data: Record<string, unknown> | undefined }>;

/**
 * Why an install did not go, as a person reads it, and what to do: a driver says it to whoever calls its tool, and here
 * that is a person at a window. What none of these takes is said in the op's own words; an MCP answer is never changed.
 */
export const INSTALL_SAYS: readonly (readonly [RegExp, string, string])[] = [
  [
    /built for an iPhone \(iPhoneOS\), not for a simulator/,
    'This is a build for an iPhone, and this is a simulator.',
    'Build it for a simulator: in Xcode, choose a simulator as the destination. An .ipa is always for an iPhone.',
  ],
  [
    /built for a simulator \(iPhoneSimulator\), not for an iPhone/,
    'This is a build for a simulator, and this is an iPhone.',
    'Build it for a device, signed for this iPhone: in Xcode, choose the iPhone as the destination.',
  ],
  [
    / is an Android app, and this is /,
    'This is an Android app.',
    'Install it on an Android device.',
  ],
  [
    / is an iOS app \(\.\w+\), and this is Android$/,
    'This is an iOS app.',
    'Install it on an iPhone or a simulator.',
  ],
  [
    /this Mac has no debug key/,
    'An .aab installs signed, and this Mac has no debug key to sign it with.',
    'Build any app for debugging once in Android Studio, which makes the key, then try again.',
  ],
  [
    /^bundletool runs on Java/,
    'Installing an .aab needs Java, and this Mac has none.',
    'Install Android Studio, which brings Java, then try again.',
  ],
  [
    /^no \.app in /,
    'There is no app in it.',
    'Choose a .zip with one .app at its top, or the app itself.',
  ],
  [/ holds \d+ apps: /, 'It holds more than one app.', 'Choose the app itself.'],
  [
    /^not a local \.apk, \.aab or \.apks file/,
    'Android installs an .apk, an .aab or an .apks.',
    'Choose one of those, built for Android.',
  ],
  [
    /^not a local \.app bundle, \.ipa, \.zip or \.xcarchive/,
    'An iPhone or a simulator installs an .app, an .ipa, a .zip of an app or an .xcarchive.',
    'Choose one of those, built for this kind of device.',
  ],
  [
    /the file is an older version than the app on the device/,
    'This build is older than the one on the device, and Android puts an older one only over a debug build.',
    'Uninstall the app first, which removes its data, or use debug builds.',
  ],
  [
    /the app on the device is signed with another key/,
    'It is signed with another key than the app on the device.',
    'Use builds signed with the same key, or uninstall the app first, which removes its data.',
  ],
  [/its question got no yes/, 'Nothing was installed: its question in the window got no yes.', ''],
];

/** Each kind of build, as a person names it. */
const KINDS: Record<string, string> = {
  simulator: 'iOS simulator build',
  iphone: 'iPhone build',
  apk: 'Android APK',
  aab: 'Android App Bundle',
};

const INSTALLED = 'Installed %@';
const INSTALLED_FRESH = 'Installed %@ fresh: what it kept on this device was removed first';
const SIGNED = "Signed with this Mac's debug key, as a debug build is";
const NO_PACKAGE = 'Choose a package to install';

/** What the pane says of an install that went, and of the builds, which the window's table says in Turkish. */
export const INSTALL_WORDS = [
  ...Object.values(KINDS),
  INSTALLED,
  INSTALLED_FRESH,
  SIGNED,
  NO_PACKAGE,
];

type Found = { path: string; name: string; kind: string; at: string; fits: boolean };

/**
 * The Apps pane's install, by `manage_app install`, the op an agent calls, with the same arguments: a package dropped on
 * the window or the pane, or chosen by Install… or from the builds found, which the same op offers with no package. What
 * it would lose, or download, is asked in this window's own question. What came of it goes back in a person's words.
 */
export function installSends(
  ctx: ServerContext,
  device: Device,
  call: Call,
  tell: (name: string, m: Record<string, unknown>) => void,
) {
  /** What was installed, by the name the device lists it under, and how. */
  const installed = async (data: Record<string, unknown> | undefined) => {
    const id = typeof data?.app === 'string' ? data.app : '';
    const listed = id
      ? (await device.apps.listApps(false).catch(() => [])).find((a) => a.id === id)
      : undefined;
    const name = listed?.name ?? id;
    const done = typeof data?.done === 'string' ? data.done : '';
    const text = (/^uninstalled /m.test(done) ? INSTALLED_FRESH : INSTALLED).replace('%@', name);
    const signed = done.includes("signed with this Mac's debug key");
    return { ok: true, text, ...(signed && { hint: SIGNED }) };
  };

  return {
    appInstall: async (m: ViewerControl<'appInstall'>) => {
      const path = typeof m.path === 'string' ? m.path.trim() : '';
      // a package the window was given, or nothing: with none the op would offer builds, which the menu asks for
      if (!path) {
        tell('apps', { ok: false, text: NO_PACKAGE });
        return;
      }
      const args = { action: 'install', path, ...(m.fresh === true && { fresh: true }) };
      // the package the person dropped or chose, wherever it is
      const { answer, data } = await call(
        'apps',
        'manage_app',
        args,
        undefined,
        askInApp(ctx),
        true,
      );
      tell('apps', answer.ok ? await installed(data) : installRefused(answer));
    },
    appBuilds: async () => {
      const { answer, data } = await call('', 'manage_app', { action: 'install' });
      const found = (data?.builds ?? []) as Found[];
      const now = Date.now();
      const builds = found.map((b) => ({
        path: b.path,
        name: b.name,
        kind: KINDS[b.kind] ?? b.kind,
        age: ago(b.at, now),
        fits: b.fits,
      }));
      tell('apps', answer.ok ? { builds } : { builds: [], buildsWhy: answer.text });
    },
  };
}
