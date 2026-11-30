import { dirname, join } from 'node:path';
import {
  deviceState,
  elementsOf,
  evaluate,
  LastScan,
  originEvidence,
  scanFolderOf,
  sizeUnitOf,
  writeScanFiles,
  type Screen,
} from '@appdyno/core';
import type { A11yScan, AuditResult, Standard } from '@appdyno/protocol';
import { z } from 'zod';
import type { Policy } from './policy.js';
import type { Session } from './session.js';
import { inside } from './writes.js';

/** Each app's last scan on a device, by app: a CLI command, one process each, and a server session both compare. */
export const lastScans = deviceState('a11y-scans', z.record(z.string(), LastScan));

/**
 * An audit's observations judged by the rules, against the app's last scan on this device, which this one then is.
 * The elements are the read the checks ran on where the device gives it, else the screen read after the audit. Where
 * the device observed anything, what it tells of whose views they are is read once, for each finding's origin and fix.
 */
export async function scanOfAudit(
  s: Session,
  r: AuditResult,
  screen: Screen,
  o: { standard?: Standard; types?: readonly string[]; clean: (w: string) => string },
): Promise<A11yScan> {
  const hello = s.device.hello;
  const app = screen.foreground ?? s.appId;
  const serial = s.device.serial;
  // a scan the device cut short is missing what it dropped: compared, that would read as fixed
  const whole = !r.truncated;
  const last = app && whole ? lastScans.read(serial)?.[app] : undefined;
  const origin = r.issues.length ? await originEvidence(s.device, app) : {};
  const { scan, record } = evaluate(r, {
    platform: s.device.platform,
    device: {
      serial,
      os: hello?.osVersion ?? '',
      ...(hello?.model && { model: hello.model }),
      virtual: s.device.virtual,
    },
    ...sizeUnitOf(s.device),
    elements: r.read ? elementsOf(r.read.tree, r.read.traversal) : screen.elements,
    ...(o.standard && { standard: o.standard }),
    ...(o.types && { types: o.types }),
    ...(app && { app: { id: app } }),
    ...(last && { last }),
    origin,
    clean: o.clean,
  });
  if (app && whole) lastScans.update(serial, (now) => ({ ...now, [app]: record }));
  return scan;
}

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
