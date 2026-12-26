import { dataPath, type AppData, type Device } from '@appdyno/core';

/** What the system keeps in an app's folder, no file the app wrote: iOS's record of the container and SystemData, ART's compiled code. */
export const SYSTEM_ENTRY =
  /^(\.com\.apple\.mobile_container_manager\.metadata\.plist|SystemData|code_cache)(\/|$)/;

/**
 * The App Groups of the app a Data pane shows, each app's read once, and the one shown in place of the app's own
 * container: none once the pane asks for its own, or another app is shown.
 */
export function appGroups(data: () => AppData) {
  let app: string | undefined;
  let shown: string | undefined;
  const groups = new Map<string, string[]>();
  const of = () => (app && groups.get(app)) || [];
  return {
    /** What a part tells of them, where the app has any. */
    told: () => (of().length > 0 ? { groups: of() } : {}),
    shown: () => shown,
    /** The app the pane shows now, and the group it asked for, "" for the app's own container. */
    async follow(now: string, asked?: string) {
      if (now !== app) shown = undefined;
      app = now;
      if (!groups.has(now))
        groups.set(
          now,
          (await data()
            .groups?.(now)
            .catch(() => [])) ?? [],
        );
      if (asked !== undefined) shown = of().includes(asked) ? asked : undefined;
    },
  };
}

/**
 * What is chosen into `to`, else all of an app's data, or an App Group's top folders, as no app's download takes a group.
 */
export async function pullTo(
  device: Device,
  own: AppData,
  pkg: string,
  to: string,
  path?: string,
  group?: string,
) {
  if (path) return own.copyOut(pkg, [dataPath(path)], to);
  if (!group) return device.apps.downloadData(pkg, to);
  const top = (await own.files(pkg, '')).filter(
    (e) => !e.path.includes('/') && !SYSTEM_ENTRY.test(e.path),
  );
  await own.copyOut(
    pkg,
    top.map((e) => e.path),
    to,
  );
}
