import { onLine, quoted, type AppNotification } from '@appdyno/core';
import type { Session } from './session.js';
import { ToolError } from './tool.js';

const UNREAD =
  "this device's notifications are not read here: an Android device's are, from the system and never posted";

/** The notifications `app` posted, their words as `hide` leaves them; refused where the device reads none. */
export async function notificationsOf(s: Session, app: string, hide: (words: string) => string) {
  if (!s.device.notifications) throw new ToolError(UNREAD, 'UNSUPPORTED');
  const read = await s.device.notifications(app);
  return {
    ...read,
    notifications: read.notifications.map((n) => ({
      ...n,
      ...(n.title !== undefined && { title: hide(n.title) }),
      ...(n.text !== undefined && { text: hide(n.text) }),
    })),
  };
}

/** One notification as an answer's line: `shown <time> <channel> importance 3: "Title" text`. */
export const notificationLine = (n: AppNotification) =>
  n.dismissed
    ? `dismissed${n.channel ? ` ${onLine(n.channel)}` : ''}: its words are not kept`
    : `shown${n.at ? ` ${n.at}` : ''}${n.channel ? ` ${onLine(n.channel)}` : ''}${n.importance === undefined ? '' : ` importance ${n.importance}`}: ${quoted(n.title ?? '')}${n.text ? ` ${onLine(n.text)}` : ''}`;
