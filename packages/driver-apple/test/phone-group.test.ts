import { describe, expect, it } from 'vitest';
import type { Devicectl } from '../src/devicectl.js';
import { PhoneApps } from '../src/phone-manage.js';

const PHONE = '00008110-000000000000001E';

describe("an iPhone's App Group data", () => {
  /** `devicectl device info apps --include-app-group-identifiers`, as the phone listed appdyno's fixture: no group. */
  const phone = (groups: string[]) => {
    const asked: string[][] = [];
    const ctl = {
      udid: PHONE,
      json: (args: string[]) => {
        asked.push(args);
        return Promise.resolve({
          result: {
            apps: [
              {
                bundleIdentifier: 'dev.app',
                appGroupIdentifiers: groups,
                containerAccessible: true,
              },
              { bundleIdentifier: 'dev.other', appGroupIdentifiers: [] },
            ],
          },
        });
      },
      terminate: (app: string) => {
        asked.push(['terminate', app]);
        return Promise.resolve();
      },
    } as unknown as Devicectl;
    return { asked, apps: new PhoneApps(ctl) };
  };

  it('copies the group container whole, of a group an app on the phone is in', async () => {
    const { asked, apps } = phone(['group.dev.app']);
    await apps.downloadData('group.dev.app', '/tmp/out');
    await apps.replaceData('group.dev.app', '/tmp/in');
    const copies = asked.filter((a) => a[1] === 'copy').map((a) => [a[2], ...a.slice(5)].join(' '));
    expect(copies).toEqual([
      'from --domain-type appGroupDataContainer --domain-identifier group.dev.app --source . --destination /tmp/out',
      'to --domain-type appGroupDataContainer --domain-identifier group.dev.app --source /tmp/in --destination . --remove-existing-content true',
    ]);
    // the group's apps stop first, as one may hold its files open
    expect(asked.filter((a) => a[0] === 'terminate')).toEqual([['terminate', 'dev.app']]);
  });

  it('refuses a group no app on the phone is in, as devicectl fails with no word of why', async () => {
    const { asked, apps } = phone([]);
    await expect(apps.downloadData('group.dev.app', '/tmp/out')).rejects.toThrow(
      'no app on this phone is in the App Group group.dev.app',
    );
    expect(asked.some((a) => a[1] === 'copy')).toBe(false);
  });
});
