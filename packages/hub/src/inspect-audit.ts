import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  anchorsOf,
  baselineNote,
  contrastShown,
  criterionRow,
  evaluate,
  keyWords,
  scanCounts,
  scanSummary,
  sizeUnitOf,
  writeScanFiles,
  type LastScan,
  type Screen,
  type SizeUnit,
  type UiElement,
  type ViewerOrder,
} from '@appdyno/core';
import type { A11yFinding, A11yScan, AuditResult, Standard } from '@appdyno/protocol';
import { baselineOf, ownReach, redact, type Size } from '@appdyno/ops';
import type { InspectPort } from './inspect.js';
import { baselineFor, judgedByBaseline, theirBaseline } from './window-baseline.js';

/** An app's scans kept to compare with, newest first: a screen left and come back to, as after a rebuild, is among them. */
const KEPT_SCANS = 8;

/**
 * One audit of one screen: of all kinds for the Accessibility pane, else of contrast alone, for the pointer. `scan`: its
 * observations as the rules judge them; `was`: what the scan it was compared with found that this one does not.
 */
export type Audit = {
  screen: Screen;
  all: boolean;
  r?: AuditResult;
  elements?: UiElement[];
  scan?: A11yScan;
  was?: A11yFinding[];
  why?: string;
  /** When it ended. */
  at?: number;
  /** Which audit of the device it is: judged again under another standard, it is never compared with itself. */
  n?: number;
  /** The baseline file chosen for its app, and why it could not be read. */
  baseline?: { file: string; why?: string | undefined };
};

/** What the pane names the step that writes a baseline file, as `check_screen`'s line names `accessibility_baseline`. */
export const REWRITE = 'Update Baseline';

/** A finding as the Accessibility pane lists it, with where it stands on the picture: its words are cleaned already. */
export function findingShown(f: A11yFinding, unit: SizeUnit, size: Size | undefined) {
  return {
    id: f.id,
    type: f.type,
    rule: f.rule,
    message: f.message,
    // a contrast's figures as a person reads them: the tool's own four places and its words stay in `message`
    ...(f.measured?.kind === 'contrast' && { shown: contrastShown(f.message, f.measured) }),
    ...(f.label && { label: f.label }),
    ...(f.rect &&
      size && {
        rect: {
          x: f.rect.x / size.w,
          y: f.rect.y / size.h,
          w: f.rect.width / size.w,
          h: f.rect.height / size.h,
        },
      }),
    outcome: f.outcome,
    confidence: f.confidence,
    class: f.class,
    criteria: f.criteria,
    ...(f.advisory && { advisory: f.advisory }),
    ...(f.guidance && { guidance: f.guidance }),
    // what a person searches the source for: `id/pay`, `#pay`, or the words
    ...(f.key && { key: keyWords(f, unit) }),
    ...(f.fix && { fix: f.fix.api }),
    ...(f.variant && { variant: `${f.variant.setting} ${f.variant.value}` }),
    ...(f.verdict && { verdict: f.verdict }),
    ...(f.baseline && { baseline: f.baseline }),
  };
}

/**
 * Findings that say the same at one place, as rows a list piles there while it loads, as one with how many: the first
 * one's id, as `check_screen`'s line has it.
 */
function onceEach(shown: ReturnType<typeof findingShown>[]) {
  const seen = new Map<string, ReturnType<typeof findingShown> & { count?: number }>();
  for (const f of shown) {
    const { id: _id, verdict: _verdict, ...same } = f;
    const k = JSON.stringify(same);
    const first = seen.get(k);
    if (first) first.count = (first.count ?? 1) + 1;
    else seen.set(k, { ...f });
  }
  return [...seen.values()];
}

/** Each criterion a message names, with its name in WCAG's words. */
export const namesOf = (scs: Iterable<string>) =>
  Object.fromEntries(
    [...new Set(scs)].flatMap((sc) => {
      const name = criterionRow(sc)?.name;
      return name ? [[sc, name]] : [];
    }),
  );

/**
 * A window's own scans of each app, to compare with: never the device's last scan, which an agent's `check_screen`
 * compares with, as a screen audited here by itself would take an agent's fixed findings from it.
 */
export function windowScans(o: InspectPort) {
  const kept = new Map<string, { record: LastScan; scan: A11yScan; n: number }[]>();
  let audits = 0;
  /**
   * An audit's observations as the rules judge them, under the standard chosen. The pane's, whole, is compared with this
   * window's newest scan of the screen, by the same rule as `check_screen`'s (half its elements here), and kept.
   */
  return (a: Audit, r: AuditResult, elements: UiElement[], standard: Standard) => {
    const app = a.screen.foreground;
    const keep = a.all && !r.truncated && app ? app : undefined;
    const here = new Set(anchorsOf(elements));
    const n = (a.n ??= ++audits);
    const last = keep
      ? kept
          .get(keep)
          ?.find(
            ({ record: k, n: of }) =>
              of !== n &&
              k.standard === standard &&
              k.anchors.filter((x) => here.has(x)).length * 2 >= k.anchors.length,
          )
      : undefined;
    const hello = o.device.hello;
    const { scan, record } = evaluate(r, {
      platform: o.device.platform,
      device: {
        serial: o.device.serial,
        os: hello?.osVersion ?? '',
        ...(hello?.model && { model: hello.model }),
        virtual: o.device.virtual,
      },
      ...sizeUnitOf(o.device),
      elements,
      standard,
      ...(!a.all && { types: o.device.platformScreen.contrastAudits }),
      ...(app && { app: { id: app } }),
      ...(last && { last: last.record }),
      clean: (text) => redact(o.policy, text),
    });
    const c = scan.compared;
    const gone = new Set(c && !('otherScreen' in c) ? [...c.fixed, ...c.gone] : []);
    a.r = r;
    a.elements = elements;
    // the pointer's contrast is judged by no baseline: only what the pane lists is
    const judged = a.all ? judgedByBaseline({ scan, record }, app, o.policy) : { scan };
    a.scan = judged.scan;
    a.baseline =
      'file' in judged && judged.file ? { file: judged.file, why: judged.why } : undefined;
    a.was = last?.scan.issues.filter((f) => !f.variant && gone.has(f.id)) ?? [];
    const others = (kept.get(keep ?? '') ?? []).filter(
      (k) => k.n !== n || k.record.standard !== standard,
    );
    if (keep) kept.set(keep, [{ record, scan, n }, ...others].slice(0, KEPT_SCANS));
  };
}

/** The Accessibility pane's message: where its audit stands under `standard`, and what it found once done. */
export function auditMessage(
  o: InspectPort,
  state: string,
  standard: Standard,
  a: Audit | undefined,
): Extract<ViewerOrder, { op: 'audit' }> {
  const { unit } = sizeUnitOf(o.device);
  const size = a && o.sizeOf(a.screen);
  const scan = a?.scan;
  const note = scan?.baseline && baselineNote(scan.baseline, REWRITE);
  const c = scan?.compared;
  const fixed = new Set(c && !('otherScreen' in c) ? c.fixed : []);
  const baselineFile = a?.baseline?.file ?? baselineFor((a?.screen ?? o.latest())?.foreground);
  const was = (a?.was ?? []).map((f) => ({
    id: f.id,
    verdict: fixed.has(f.id) ? 'fixed' : 'gone',
    message: f.message,
    ...(f.label && { label: f.label }),
    class: f.class,
    criteria: f.criteria,
    ...(f.guidance && { guidance: f.guidance }),
  }));
  return {
    op: 'audit',
    state,
    standard,
    issues: onceEach((scan?.issues ?? []).map((f) => findingShown(f, unit, size))),
    ...(scan && {
      // the head of the tool's own answer, and its numbers, which the pane says in a person's words
      summary: scanSummary(scan, { unit })[0] ?? '',
      counts: { ...scanCounts(scan), ...(scan.baseline && { fresh: scan.baseline.new.length }) },
      untested: scan.untested,
      names: namesOf([
        ...scan.issues.flatMap((f) => [...f.criteria, ...(f.advisory ?? [])]),
        ...scan.untested,
        ...was.flatMap((f) => f.criteria),
      ]),
      was,
    }),
    ...(note && { baselineNote: note }),
    ...(baselineFile && { baselineFile }),
    ...(a?.baseline?.why && { baselineWhy: a.baseline.why }),
    ...(scan?.truncated && { truncated: true }),
    ...(a?.why && { why: a.why }),
    ...(a?.at && { at: a.at }),
  };
}

/**
 * What Update Baseline would write into the app's file, by the check shown, as the pane asks a person before it writes:
 * the findings it puts in, by their ids as the pane lists them, and the file's it takes out as fixed, by their rule and
 * element as the file names them. A file not there yet takes in every finding shown.
 */
export function baselinePreview(o: Pick<InspectPort, 'policy'>, a: Audit | undefined) {
  const scan = a?.all ? a.scan : undefined;
  const file = a?.baseline?.file;
  if (!scan || !file) return { ok: false, text: 'Nothing checked yet to write' };
  const b = scan.baseline;
  if (!b) {
    const none = a.baseline?.why?.startsWith('no accessibility baseline ');
    if (!none) return { ok: false, text: a.baseline?.why ?? 'Nothing checked yet to write' };
    return { ok: true, file, added: scan.issues.map((f) => f.id), removed: [] };
  }
  try {
    const fixed = new Set(b.fixed);
    const { base } = baselineOf(ownReach(o.policy), theirBaseline(file), false);
    const removed = base.findings
      .filter(
        (k) =>
          fixed.has(k.id) &&
          k.platform === scan.platform &&
          k.app === (scan.app?.id ?? '') &&
          k.standard === scan.standard,
      )
      .map(({ id, rule, criteria, anchor }) => ({ id, rule, criteria, anchor }));
    return { ok: true, file, added: b.new, removed };
  } catch (e) {
    return { ok: false, text: (e as Error).message };
  }
}

/**
 * The scan the pane shows, whole, as `check_screen` with `dir` writes it, in a folder on the Desktop: with its picture and crops only
 * while the screen is still the one checked, as those of another would mark the wrong places. One that fails says why.
 */
export async function saveScan(o: InspectPort, a: Audit | undefined) {
  await writeScan(o, a).catch((e: unknown) => o.say(e instanceof Error ? e.message : String(e)));
}

/** The check shown written to its folder on the Desktop, and the pane told where. */
async function writeScan(o: InspectPort, a: Audit | undefined) {
  if (!a?.scan) {
    o.say('Nothing checked yet to save');
    return;
  }
  const folder = join(homedir(), 'Desktop', `${o.fileName()} accessibility`);
  const same = o.may() && o.latest()?.hash === a.screen.hash;
  const shot = same
    ? await o.device.screenshot({ format: 'png', quality: 100 }).catch(() => undefined)
    : undefined;
  writeScanFiles(
    folder,
    a.scan,
    shot?.meta.format === 'png' ? shot.data : undefined,
    o.sizeOf(a.screen)?.w,
  );
  // the pane keeps where it went, with a way to it: a note goes in seconds, and a person who looked away finds a folder
  o.tell({
    op: 'answer',
    name: 'accessibility',
    exported: folder,
    ok: true,
    text: 'Saved to the Desktop',
  });
}
