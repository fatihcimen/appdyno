import { describe, expect, it } from 'vitest';
import type { Adb } from '../src/adb.js';
import { androidNotifications, parseNotifications } from '../src/notifications.js';

const APP = 'dev.appdyno.fixture';

/**
 * A record as an API 37 emulator printed it for the fixture's own notification (`dumpsys notification --noredact
 * --package dev.appdyno.fixture`), with its stats lines left out.
 */
const record = (pkg: string, title: string, text: string, channel = 'fixture_orders') =>
  `    NotificationRecord(0x0ad472af: pkg=${pkg} user=UserHandle{0} id=1 tag=null importance=3 key=0|${pkg}|1|null|10231: Notification(channel=${channel} shortcut=null contentView=null vibrate=null sound=null defaults=0 flags=0 color=0x00000000 vis=PRIVATE))
      uid=10231 userId=0
      opPkg=${pkg}
      flags=0
      key=0|${pkg}|1|null|10231
      notification=
            contentIntent=null
            when=1795281342402/1795281342402
            extras={
                android.title=String (${title})
                android.reduced.images=Boolean (true)
                android.text=String (${text})
                android.showWhen=Boolean (true)
            }
      publicNotification=
            extras={
                android.title=String (Hidden)
            }
      mSystemImportance=UNSPECIFIED
`;

const dump = (
  records: string,
  archive = '',
) => `Current Notification Manager state (filtered to '${APP}'):
  Notification List:
${records}
  mArchive=Archive (${archive ? 1 : 0} notifications)
${archive}
  Snoozed notifications:
`;

/** A dismissed one in the archive, as it printed with notification history on. */
const DISMISSED = `    StatusBarNotification(pkg=${APP} user=UserHandle{0} id=1 tag=null key=0|${APP}|1|null|10231: Notification(channel=fixture_orders shortcut=null contentView=null vibrate=null sound=null defaults=0 flags=0 color=0x00000000 vis=PRIVATE))
`;

describe("an app's notifications, read from the system", () => {
  it('reads one it shows by its title, text, channel, importance and time, its public version left out', () => {
    expect(
      parseNotifications(dump(record(APP, 'Order shipped', 'Box #42 arrives tomorrow')), APP),
    ).toEqual([
      {
        at: new Date(1795281342402).toISOString(),
        title: 'Order shipped',
        text: 'Box #42 arrives tomorrow',
        channel: 'fixture_orders',
        importance: 3,
      },
    ]);
  });

  it("takes the app alone: the dump's filter takes every name that holds its own", () => {
    const both =
      record(`${APP}.oldtarget`, 'Other', 'not this one') + record(APP, 'Mine', 'this one');
    expect(parseNotifications(dump(both), APP).map((n) => n.title)).toEqual(['Mine']);
  });

  it('leaves out one still being posted, which the dump lists again among those enqueued', () => {
    const posting = `${record(APP, 'Old', 'shown')}  Enqueued Notification List:\n${record(APP, 'New', 'not shown yet')}`;
    expect(parseNotifications(dump(posting), APP).map((n) => n.title)).toEqual(['Old']);
  });

  it('reads a dismissed one by its channel alone, as the archive keeps it', () => {
    expect(parseNotifications(dump('', DISMISSED), APP)).toEqual([
      { channel: 'fixture_orders', dismissed: true },
    ]);
    expect(parseNotifications(dump('', DISMISSED.replaceAll(APP, 'com.other.app')), APP)).toEqual(
      [],
    );
  });

  it('asks for the app by its own name, says when dismissed ones are not kept, and checks the name first', async () => {
    const asked: string[] = [];
    const adb = {
      exec: (_serial: string, command: string) => {
        asked.push(command);
        return Promise.resolve(`null\n${dump(record(APP, 'Hi', 'there'))}`);
      },
    } as unknown as Adb;
    const read = await androidNotifications(adb, 'emulator-5554', APP);
    expect(asked).toEqual([
      `settings get secure notification_history_enabled; dumpsys notification --noredact --package '${APP}'`,
    ]);
    expect(read.notifications).toHaveLength(1);
    expect(read.note).toContain('notification history');
    await expect(androidNotifications(adb, 'emulator-5554', "x'; rm -rf /")).rejects.toThrow(
      /not a package name/,
    );
  });
});
