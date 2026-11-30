import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import {
  baselineText,
  deviceState,
  elementsOf,
  EMPTY_BASELINE,
  evaluate,
  LastScan,
  parseBaseline,
  scanFolderOf,
  sizeUnitOf,
  utcDay,
  withBaseline,
  writeScanFiles,
  type A11yBaseline,
  type Evaluated,
  type Screen,
} from '@appdyno/core';
import type { A11yScan, AuditResult, Standard } from '@appdyno/protocol';
import { z } from 'zod';
import { redactLog, type Policy } from './policy.js';
import type { Session } from './session.js';
import { ToolError } from './tool.js';
import { inside, textInside } from './writes.js';

/** Each app's last scan on a device, by app: a CLI command, one process each, and a server session both compare. */
export const lastScans = deviceState('a11y-scans', z.record(z.string(), LastScan));

/**
 * An audit's observations judged by the rules, against the app's last scan on this device, which this one then is.
 * The elements are the read the checks ran on where the device gives it, else the screen read after the audit.
 */
export function scanOfAudit(
  s: Session,
  r: AuditResult,
  screen: Screen,
  o: { standard?: Standard; types?: readonly string[]; clean: (w: string) => string },
): Evaluated {
  const hello = s.device.hello;
  const app = screen.foreground ?? s.appId;
  const serial = s.device.serial;
  // a scan the device cut short is missing what it dropped: compared, that would read as fixed
  const whole = !r.truncated;
  const last = app && whole ? lastScans.read(serial)?.[app] : undefined;
  const judged = evaluate(r, {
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
    clean: o.clean,
  });
  if (app && whole) lastScans.update(serial, (now) => ({ ...now, [app]: judged.record }));
  return judged;
}

/** What a baseline file holds, as a refusal says it. */
const BASELINE_SHAPE =
  'it holds {"version": 1, "findings": [...], "waivers": [{"rule": "text-contrast", "anchor": "#promo*", "reason": "why", "expires": "2027-03-31", "by": "who"}]}, a waiver naming an id or a rule';

/**
 * A baseline file where a tool reads and writes, refused before the device is asked: to write, a file not there yet is
 * an empty one, and one that is there must read as a baseline, so that no other file is written over.
 */
export function baselineOf(policy: Pick<Policy, 'writeDirs'>, file: string, write: boolean) {
  const path = write ? inside(policy, file) : resolve(file);
  if (write && !existsSync(path)) return { path, base: EMPTY_BASELINE };
  let text: string;
  try {
    text = textInside(policy, path);
  } catch (e) {
    if (!(e instanceof ToolError) || e.code !== 'NOT_FOUND') throw e;
    throw new ToolError(
      `no accessibility baseline ${path}`,
      'NOT_FOUND',
      'check_screen with check accessibility_baseline and baseline writes it',
    );
  }
  try {
    return { path, base: parseBaseline(text) };
  } catch (e) {
    throw new ToolError(
      `${path}: ${e instanceof z.ZodError ? z.prettifyError(e) : (e as Error).message}`,
      'INVALID_ARGUMENT',
      BASELINE_SHAPE,
    );
  }
}

/** An e-mail address and a JWT, with no word's edge: an identifier joins its parts with `_`, as `row_<id>`. */
const IDENTIFIER_SECRETS = [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, /eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]+/g];

/**
 * The scan against its baseline, and with `write` the file as the scan leaves it, written in its place. An anchor is
 * hidden more than an answer's words, as git keeps the file for ever: the run's secrets, what a log's line hides by
 * its shape, an e-mail address and a JWT; it is matched so hidden.
 */
export function againstBaseline(
  { scan, record }: Evaluated,
  { path, base }: { path: string; base: A11yBaseline },
  write: boolean,
  policy: Policy,
) {
  const near = relative(process.cwd(), path);
  const file = near && !near.startsWith('..') && !isAbsolute(near) ? near : path;
  const clean = (s: string) =>
    IDENTIFIER_SECRETS.reduce((t, re) => t.replace(re, '•••'), redactLog(policy, s));
  const judged = withBaseline(scan, record, base, { file, today: utcDay(), write, clean });
  if (judged.written) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, baselineText(judged.written));
  }
  return judged.scan;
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
