import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import {
  buildScreen,
  elementsOf,
  evaluate,
  KEYBOARD_REF,
  logNotes,
  ORIENTATIONS,
  originEvidence,
  otherHosts,
  rotationOf,
  sizeUnitOf,
  type Device as Driven,
  type ScreenOptions,
} from '@appdyno/core';
import {
  CALL_LINK,
  checkApp,
  checkUrl,
  inside,
  redactLog,
  type Policy as ToolPolicy,
} from '@appdyno/ops';
import {
  AUDIT_TYPES,
  DeviceError,
  STANDARDS,
  type AuditType,
  type Standard,
  type Traversal,
  type Tree,
} from '@appdyno/protocol';
import type { Device, DeviceWindow, Screen, Touched, TouchOptions } from './device-types.js';

/** What the members here are made of: the driver's device, the program's policy, and how this entry reads a screen. */
export type Opened = {
  device: Driven;
  policy: ToolPolicy;
  /** The app the device was opened for. */
  app: string | undefined;
  reads: ScreenOptions;
  clean: (text: string) => string;
  shown: (tree: Tree, traversal?: Traversal[]) => Screen;
  /** The screen read now, or of a tree just read. */
  screen: (tree?: Tree) => Promise<Screen>;
  /** The screen come to rest after what replaces it, as a launch or a link. */
  rested: (options?: TouchOptions) => Promise<Touched>;
  letGo: () => void;
};

/** A window's kind, by Android's number for it, which an iPhone's read gives too. */
const WINDOW_TYPES: Record<number, DeviceWindow['type']> = {
  1: 'app',
  2: 'keyboard',
  3: 'system',
  4: 'overlay',
};

const LINES = { given: 200, most: 1_000 };

/** How many crash reports are given, as `read_logs` gives them. */
const CRASHES = { given: 5, most: 20 };

const wrong = (message: string, hint?: string) =>
  new DeviceError('INVALID_ARGUMENT', message, hint);

/** The kinds of issue an audit was asked for, said here where one is none. */
function auditTypes(given: string[] | undefined): AuditType[] | undefined {
  const known = (t: string): t is AuditType => (AUDIT_TYPES as readonly string[]).includes(t);
  if (given === undefined || given.every(known)) return given;
  throw wrong(`an audit's types are of ${AUDIT_TYPES.join(', ')}`);
}

/** The standard an audit was asked to count against, said here where it is none. */
function auditStandard(given: string | undefined): Standard | undefined {
  const known = (t: string): t is Standard => (STANDARDS as readonly string[]).includes(t);
  if (given === undefined || known(given)) return given;
  throw wrong(`an audit's standard is one of ${STANDARDS.join(', ')}`);
}
/** What a device is asked for: observations the rules may judge as passed, more than the findings given back. */
const OBSERVED_MAX = 200;
const FINDINGS = 50;

/** What a device does beside reading and touching: its picture, its logs, its links, its windows and its agent. */
export function membersOf({
  device,
  policy,
  app,
  reads,
  clean,
  shown,
  screen,
  rested,
  letGo,
}: Opened): Pick<
  Device,
  | 'screenshot'
  | 'logs'
  | 'openLink'
  | 'windows'
  | 'setOrientation'
  | 'audit'
  | 'clearData'
  | 'stopAgent'
> {
  const { serial } = device;
  return {
    screenshot: (async ({ path, ...given }: { path?: string } = {}) => {
      // refused before anything is asked of the device
      const to = path === undefined ? undefined : inside(policy, path);
      const { meta, data } = await device.screenshot({ format: 'png', ...given });
      const shot = { format: meta.format, width: meta.w, height: meta.h };
      if (to === undefined) return { ...shot, data };
      await mkdir(dirname(to), { recursive: true });
      await writeFile(to, data);
      return { ...shot, path: to };
    }) as Device['screenshot'],
    async logs({ since, level = 'info', maxLines = LINES.given, ...q } = {}) {
      const of = q.app ?? app;
      if (!of) throw wrong('logs takes an app', 'give app, or open the device with one');
      if (!Number.isInteger(maxLines) || maxLines < 1 || maxLines > LINES.most)
        throw wrong(`maxLines is a whole number from 1 to ${LINES.most}`);
      const read = await device.logs({
        app: checkApp(policy, of),
        level,
        maxLines,
        timed: true,
        ...(since !== undefined && { since }),
      });
      // the newest as many as asked: a driver may give every line since a time, or more than it was asked for
      const { source } = read;
      const note = logNotes(read);
      const [lines, marks] = [read.lines.slice(-maxLines), read.marks?.slice(-maxLines)];
      return {
        lines: lines.map((line, n) => {
          const mark = marks?.[n];
          return {
            text: redactLog(policy, line),
            ...(mark && { at: mark.at }),
            ...(mark?.level && { level: mark.level }),
          };
        }),
        source,
        ...(note && { note }),
      };
    },
    async openLink(url, { app: into, ...o } = {}) {
      const href = checkUrl(policy, url, device.platform);
      if (CALL_LINK.test(href) && !policy.urls)
        throw new DeviceError(
          'POLICY_DENIED',
          'a link that places a call is opened only where policy.urls names it',
        );
      if (into !== undefined) checkApp(policy, into);
      if (policy.apps.length > 0) {
        // as the device tells before the link is sent, or not at all
        const opener = await device.apps.opener(href, into);
        if (!opener || !policy.apps.includes(opener))
          throw new DeviceError(
            'POLICY_DENIED',
            opener
              ? `the link opens in ${opener}, not an app of policy.apps`
              : 'this device cannot tell that the link opens in an app of policy.apps',
          );
      }
      await device.openUrl(href, into);
      return rested(o);
    },
    async windows() {
      const tree = await device.tree();
      const keyboard = buildScreen(tree, reads).list.find((e) => e.ref === KEYBOARD_REF)?.rect;
      return {
        windows: tree.windows.map(({ type, pkg, layer, active, focused, b: [l, t, r, b] }) => ({
          type: WINDOW_TYPES[type] ?? 'other',
          ...(pkg && { pkg }),
          rect: { x: l, y: t, width: r - l, height: b - t },
          layer,
          active,
          focused,
        })),
        // open, and the device says where
        ...(keyboard && keyboard.height > 0 && { keyboard }),
      };
    },
    async setOrientation(orientation) {
      if (!ORIENTATIONS.includes(orientation))
        throw wrong(`an orientation is one of ${ORIENTATIONS.join(', ')}`);
      await device.setOrientation(rotationOf(orientation, device.platform, device.hello?.screen));
    },
    async audit({ types, maxIssues = FINDINGS, standard } = {}) {
      const asked = auditTypes(types);
      const against = auditStandard(standard);
      if (!Number.isInteger(maxIssues) || maxIssues < 1 || maxIssues > OBSERVED_MAX)
        throw wrong(`maxIssues is a whole number from 1 to ${OBSERVED_MAX}`);
      const r = await device.audit({ ...(asked && { types: asked }), maxIssues: OBSERVED_MAX });
      // the read the checks ran on, where the device gives it, with what it tells of the order
      const tree = r.read?.tree ?? (await device.tree());
      const { elements, foreground } = r.read ? shown(tree, r.read.traversal) : await screen(tree);
      // the engine of the app in front, as a dialog of another is no screen of the app opened
      const origin = r.issues.length ? await originEvidence(device, foreground ?? app) : {};
      const { scan } = evaluate(r, {
        platform: device.platform,
        device: { serial, os: device.hello?.osVersion ?? '', virtual: device.virtual },
        ...sizeUnitOf(device),
        elements: elementsOf(tree, r.read?.traversal),
        ...(against && { standard: against }),
        ...(asked && { types: asked }),
        ...(app && { app: { id: app } }),
        origin,
        clean,
      });
      return {
        issues: scan.issues.slice(0, maxIssues).map((f) => ({
          type: f.type,
          rule: f.rule,
          message: f.message,
          ...(f.label && { label: f.label }),
          ...(f.rect && { rect: f.rect }),
          id: f.id,
          outcome: f.outcome,
          confidence: f.confidence,
          class: f.class,
          criteria: f.criteria,
          ...(f.advisory && { advisory: f.advisory }),
          ...(f.guidance && { guidance: f.guidance }),
          ...(f.key && { key: f.key }),
          ...(f.measured && { measured: f.measured }),
          ...(f.origin && { origin: f.origin }),
          ...(f.fix && { fix: f.fix }),
          source: f.source,
        })),
        truncated: scan.truncated || scan.issues.length > maxIssues,
        elements,
        order: elements
          .flatMap((e) => (e.order === undefined ? [] : [{ ref: e.ref, at: e.order }]))
          .sort((a, b) => a.at - b.at)
          .map((e) => e.ref),
        standard: scan.standard,
        tested: scan.tested,
        untested: scan.untested,
      };
    },
    async clearData(id) {
      if (!device.virtual)
        throw new DeviceError(
          'UNSUPPORTED',
          `${serial} is a phone: clearData clears an app on an emulator or a simulator alone`,
        );
      await device.apps.clearData(checkApp(policy, id));
    },
    async stopAgent({ force = false } = {}) {
      const [other] = otherHosts(serial);
      if (other && !force)
        throw new DeviceError(
          'AGENT_CONFLICT',
          `pid ${other.pid} uses the agent on ${serial}`,
          'close that process first, or stop it under it with force: true',
        );
      await device.stopAgent();
      letGo();
    },
  };
}

/** What a device kept of the app and holds for it: its crashes, its clipboard, and whether its agent is up. */
export function keptOf({
  device,
  policy,
  app,
  clean,
}: Pick<Opened, 'device' | 'policy' | 'app' | 'clean'>): Pick<
  Device,
  'crashes' | 'setClipboard' | 'clipboard' | 'agentRunning'
> {
  return {
    async crashes({ since, limit = CRASHES.given, ...q } = {}) {
      const of = q.app ?? app;
      if (!of) throw wrong('crashes takes an app', 'give app, or open the device with one');
      if (!Number.isInteger(limit) || limit < 1 || limit > CRASHES.most)
        throw wrong(`limit is a whole number from 1 to ${CRASHES.most}`);
      const { reports, source, note } = await device.crashes({
        app: checkApp(policy, of),
        limit,
        ...(since !== undefined && { since }),
      });
      return {
        reports: reports.map(({ at, reason, detail, file }) => ({
          at,
          reason: clean(reason),
          ...(detail && { detail: redactLog(policy, detail) }),
          ...(file && { file }),
        })),
        source,
        ...(note && { note }),
      };
    },
    async setClipboard(text) {
      if (policy.secrets.some((x) => x && text.includes(x)))
        throw new DeviceError('POLICY_DENIED', 'a secret is never put on the clipboard');
      await device.setClipboard(text);
    },
    async clipboard() {
      const now = await device.getClipboard();
      return now === undefined ? undefined : clean(now);
    },
    agentRunning: () => Promise.resolve(device.agentUp),
  };
}
