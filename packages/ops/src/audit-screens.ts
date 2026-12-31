import type { Screen } from '@appdyno/core';
import type { AuditResult } from '@appdyno/protocol';
import type { Session } from './session.js';
import { hintSaid } from './listed.js';

/** An audit this quick is run once more where the screen changed under it; after a slower one the answer says so. */
const AUDIT_AGAIN_MS = 3_000;

/** Another screen than `a`: by its layout and the app in front, not by words that change in place. */
const moved = (a: Screen, b: Screen) => a.hash !== b.hash || a.foreground !== b.foreground;

/**
 * Which of two screens an audit's issues are of, by the words of the elements they name: those only `before` showed,
 * and those only `after` shows.
 */
function whose(issues: AuditResult['issues'], before: Screen, after: Screen) {
  const words = (s: Screen) => new Set(s.list.map((e) => e.label));
  const was = words(before);
  const now = words(after);
  const named = issues.map((i) => [i.element?.d, i.element?.t].filter((w) => w !== undefined));
  const only = (on: Set<string>, off: Set<string>) =>
    named.filter((w) => w.some((x) => on.has(x)) && !w.some((x) => off.has(x))).length;
  const gone = only(was, now);
  const come = only(now, was);
  if (gone && !come) return 'of the screen before it';
  if (come && !gone) return 'of the screen now';
  if (gone && come)
    return `of both: ${String(gone)} name what only the screen before it showed, ${String(come)} what only the screen now shows`;
  return 'of either: the elements they name do not tell which';
}

/**
 * The audit of the screen as it stands, and what its answer says of a screen that changed while it ran, as an app's
 * sheet that came over it during an audit of 12.5 s (a SwiftUI app, iOS 27.2): a quick one is run once more on the
 * screen now. The screen is read before and after it, by layout and the app in front; `screen` is the read the issues are of, the one after it unless told.
 */
export async function auditOfScreen(s: Session, audit: () => Promise<AuditResult>) {
  let before = await s.justNow();
  let at = Date.now();
  let r = await audit();
  let ms = Date.now() - at;
  let after = await s.read();
  const again = moved(before, after) && ms < AUDIT_AGAIN_MS;
  if (again) {
    before = after;
    at = Date.now();
    r = await audit();
    ms = Date.now() - at;
    after = await s.read();
  }
  const of = moved(before, after) ? whose(r.issues, before, after) : undefined;
  const note = of
    ? `the screen changed while the audit ran (${(ms / 1000).toFixed(1)} s): these issues are ${of}; ${hintSaid('check_screen')} again audits the screen now`
    : again
      ? 'the screen changed while a first audit ran: these issues are of a second one, of the screen now'
      : undefined;
  return { r, note, screen: of === 'of the screen before it' ? before : after };
}
