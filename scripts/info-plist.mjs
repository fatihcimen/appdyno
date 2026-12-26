// The Info.plist of the app and of the window's app in it, for scripts/build-app.mjs.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * What the app speaks. Its words are in its code, so this is all that tells macOS, which writes its own words in a panel
 * or a menu by it, and offers these for the app in System Settings › Language & Region.
 */
const LANGUAGES = ['en', 'tr'];

/**
 * No Dock icon of its own: a window's process takes one, and gives it up with the window. `folder`: a bundle's name
 * where it is not the app's. macOS shows a bundle by its folder's name where that differs from the name the bundle
 * gives, as one a person renamed: a device's window read "Appdyno Window". A display name localized
 * from one that is the folder's is taken whole, as the system's own apps' are. `accent`: the colour in the bundle's
 * catalog that the system's controls wear where a person chose none in System Settings.
 * @param {string} to
 * @param {{ name: string; version: string; icon: string; minMacos: string; identifier: string; executable: string; folder?: string; accent?: string }} about
 */
export function infoPlist(to, about) {
  const { name, version, icon, folder } = about;
  if (folder)
    for (const language of LANGUAGES) {
      mkdirSync(join(to, `Resources/${language}.lproj`), { recursive: true });
      writeFileSync(
        join(to, `Resources/${language}.lproj/InfoPlist.strings`),
        `CFBundleDisplayName = "${name}";\n`,
      );
    }
  const keys = {
    CFBundleDevelopmentRegion: 'en',
    CFBundleDisplayName: folder ?? name,
    CFBundleExecutable: about.executable,
    CFBundleIconFile: icon,
    CFBundleIconName: icon,
    CFBundleIdentifier: about.identifier,
    CFBundleInfoDictionaryVersion: '6.0',
    CFBundleName: name,
    CFBundlePackageType: 'APPL',
    CFBundleShortVersionString: version,
    CFBundleVersion: version,
    LSApplicationCategoryType: 'public.app-category.developer-tools',
    LSMinimumSystemVersion: about.minMacos,
    ...(about.accent && { NSAccentColorName: about.accent }),
  };
  const entries = Object.entries(keys).map(
    ([k, v]) => `  <key>${k}</key>\n  <string>${v}</string>`,
  );
  const languages = LANGUAGES.map((l) => `    <string>${l}</string>`).join('\n');
  writeFileSync(
    join(to, 'Info.plist'),
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
${entries.join('\n')}${folder ? '\n  <key>LSHasLocalizedDisplayName</key>\n  <true/>' : ''}
  <key>CFBundleLocalizations</key>
  <array>
${languages}
  </array>
  <key>LSUIElement</key>
  <true/>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
`,
  );
}
