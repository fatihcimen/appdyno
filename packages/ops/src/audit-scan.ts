import { dirname, join } from 'node:path';
import {
  deviceState,
  elementsOf,
  evaluate,
  LastScan,
  scanFolderOf,
  sizeUnitOf,
  writeScanFiles,
  type Screen,
  type Swept,
} from '@appdyno/core';
import type { A11yScan, AuditResult, Standard, SweepVariant } from '@appdyno/protocol';
import { z } from 'zod';
import type { Policy } from './policy.js';
import type { Session } from './session.js';
import { inside } from './writes.js';

/** Each app's last scan on a device, by app: a CLI command, one process each, and a server session both compare. */
export const lastScans = deviceState('a11y-scans', z.record(z.string(), LastScan));
/** What a device is asked for: observations the rules may judge as passed, more than the findings an answer lists. */
export const OBSERVED_MAX = 200;

/** What an audit is judged in: the device, its unit, the app in front and the standard; and what may show of words. */
export type ScanOptions = {
  standard?: Standard | undefined;
  types?: readonly string[] | undefined;
  clean: (w: string) => string;
};

/**
 * An audit's observations judged by the rules, compared with nothing: the scan, what to keep of it, and the elements
 * it was of. The elements are the read the checks ran on where the device gives it, else the screen read after the
 * audit. `variant`: the setting the screen was under; `last`: the scan to compare with.
 */
export function evaluatedOf(
  s: Session,
  r: AuditResult,
  screen: Screen,
  o: ScanOptions & { variant?: SweepVariant; last?: LastScan | undefined },
) {
  const hello = s.device.hello;
  const app = screen.foreground ?? s.appId;
  const serial = s.device.serial;
  const elements = r.read ? elementsOf(r.read.tree, r.read.traversal) : screen.elements;
  const { scan, record } = evaluate(r, {
    platform: s.device.platform,
    device: {
      serial,
      os: hello?.osVersion ?? '',
      ...(hello?.model && { model: hello.model }),
      virtual: s.device.virtual,
    },
    ...sizeUnitOf(s.device),
    elements,
    ...(o.standard && { standard: o.standard }),
    ...(o.types && { types: o.types }),
    ...(app && { app: { id: app } }),
    ...(o.variant && { variant: o.variant }),
    ...(o.last && { last: o.last }),
    clean: o.clean,
  });
  return { scan, record, elements, window: screen.window, app };
}

/** The app's last scan on this device to compare with: none for a scan the device cut short, or of no app. */
export const lastScanOf = (s: Session, app: string | undefined, whole: boolean) =>
  app && whole ? lastScans.read(s.device.serial)?.[app] : undefined;

/** A scan kept as the app's last on this device, unless the device cut it short: compared, that would read as fixed. */
export function keepScan(s: Session, app: string | undefined, whole: boolean, record: LastScan) {
  if (app && whole) lastScans.update(s.device.serial, (now) => ({ ...now, [app]: record }));
}

/**
 * An audit's observations judged by the rules, against the app's last scan on this device, which this one then is:
 * the scan, and the screen it was of.
 */
export function scanOfAudit(s: Session, r: AuditResult, screen: Screen, o: ScanOptions) {
  const app = screen.foreground ?? s.appId;
  // a scan the device cut short is missing what it dropped: compared, that would read as fixed
  const whole = !r.truncated;
  const judged = evaluatedOf(s, r, screen, { ...o, last: lastScanOf(s, app, whole) });
  keepScan(s, app, whole, judged.record);
  return judged;
}

/**
 * A session's last audit: its scan as answered, the screen as it was with what its rules made of it, and that screen's
 * layout digest, which a flow's run keeps of each audit step and compares a language's run with.
 */
export const lastAudit = new WeakMap<Session, { scan: A11yScan; swept: Swept; screen: string }>();

/** Where a scan's detail may go, refused before anything is asked of the device: a folder the server writes in. */
export const scanDirAllowed = (policy: Pick<Policy, 'writeDirs'>, dir: string) =>
  inside(policy, join(dir, 'scan.json'));

/**
 * The scan's full detail under `dir`, in a folder of its own that the server writes in. The picture is taken after
 * the audit, of the screen it was of; a device that gives no PNG gives no crops.
 */
export async function writeScanDetail(
  s: Session,
  policy: Pick<Policy, 'writeDirs'>,
  dir: string,
  scan: A11yScan,
) {
  const folder = dirname(inside(policy, join(scanFolderOf(dir, scan.at), 'scan.json')));
  // shortcut: the picture the Android checks read stays in the driver, so this is a second one; keep theirs once the driver returns it
  const shot = await s.device.screenshot({ format: 'png', quality: 100 });
  const { w } = await s.standing();
  return writeScanFiles(folder, scan, shot.meta.format === 'png' ? shot.data : undefined, w);
}
