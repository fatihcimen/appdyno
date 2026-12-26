import type { AppNotification, NotificationsAnswer } from '@appdyno/core';
import { assertPkg, shq, type Adb } from './adb.js';

const SOURCE = "the notification manager's dump";
/** Where the system keeps an app's dismissed notifications: only with notification history on, a person's setting. */
const HISTORY = 'settings get secure notification_history_enabled';
const NO_HISTORY =
  'dismissed ones are not kept: Android keeps them only with notification history on, a setting of the person';

/**
 * What a value of the dump's extras holds, `String (Order shipped)`; none for `null`. shortcut: a value of more than one
 * line is left out, as the dump breaks it; read it whole once an app's text is seen to need it.
 */
const extra = (block: string, key: string) =>
  new RegExp(`^\\s*android\\.${key}=\\w+ \\((.*)\\)$`, 'm').exec(block)?.[1];

/** A record's line of `key=value`, its first. */
const field = (block: string, key: string) => new RegExp(`\\b${key}=([^\\s:]+)`).exec(block)?.[1];

/**
 * The notifications of `app` and no other in a dump of `dumpsys notification --noredact --package app`, which matches
 * every package whose name holds that one: those it shows, by their title, text, channel, importance and time, then
 * those dismissed, by their channel alone, as the archive keeps them.
 */
export function parseNotifications(dump: string, app: string): AppNotification[] {
  // the list it shows alone: one being posted is listed again among those enqueued, until it is shown
  const list = dump.split(/^ {2}Notification List:$/m)[1]?.split(/^ {2}\S/m)[0] ?? '';
  const shown = list.split(/^ {4}NotificationRecord\(/m).slice(1);
  const out: AppNotification[] = [];
  for (const whole of shown) {
    if (field(whole, 'pkg') !== app) continue;
    // its public version repeats the extras, which are its own
    const own = whole.split(/^\s*publicNotification=/m)[0] ?? whole;
    const when = Number(/^\s*when=(\d+)/m.exec(own)?.[1]);
    const title = extra(own, 'title');
    const text = extra(own, 'text');
    const channel = field(own, 'channel');
    const importance = Number(field(own, 'importance'));
    out.push({
      ...(when > 0 && { at: new Date(when).toISOString() }),
      ...(title !== undefined && { title }),
      ...(text !== undefined && { text }),
      ...(channel && { channel }),
      ...(Number.isInteger(importance) && { importance }),
    });
  }
  const archive = /^ {2}mArchive=.*\n((?: {4}StatusBarNotification\(.*\n)*)/m.exec(dump)?.[1] ?? '';
  for (const line of archive.split('\n'))
    if (field(line, 'pkg') === app) {
      const channel = field(line, 'channel');
      out.push({ ...(channel && { channel }), dismissed: true });
    }
  return out;
}

/** The app's notifications, read from the system and never posted; nothing of another app's leaves the device's dump. */
export async function androidNotifications(
  adb: Adb,
  serial: string,
  app: string,
): Promise<NotificationsAnswer> {
  const said = await adb.exec(
    serial,
    `${HISTORY}; dumpsys notification --noredact --package ${shq(assertPkg(app))}`,
  );
  const history = said.split('\n')[0]?.trim() === '1';
  return {
    notifications: parseNotifications(said, app),
    source: SOURCE,
    ...(!history && { note: NO_HISTORY }),
  };
}
