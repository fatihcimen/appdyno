import type { A11yFinding, A11yScan, Fix } from '@appdyno/protocol';
import { countedCriteria, standardName } from './standards.js';
import type { SizeUnit } from './targets.js';
import { compressCriteria } from './untested.js';
import { nextStep } from '../next-step.js';

/** More of one rule, outcome and setting than this are one line. */
const FOLD_OVER = 3;
/** How many elements a folded line or a group names before it counts the rest. */
const NAMED = 3;
/** The fixed phrase: nothing an answer says is a verdict on the app as a whole. */
export const NOT_CONFORMANCE = 'Not a conformance result.';

/**
 * What a person greps for: an Android id as `id/pay`, an iOS identifier as `#pay`, else the words, else the place, in
 * tap units; else the words the issue gave, of an element no read had.
 */
export function keyWords(f: A11yFinding, unit: SizeUnit) {
  const k = f.key;
  if (k?.kind === 'id' || k?.kind === 'testTag')
    return unit === 'dp' ? `${k.kind === 'id' ? 'id' : 'tag'}/${k.value}` : `#${k.value}`;
  if (k?.kind === 'label') return JSON.stringify(k.value);
  if (f.rect)
    return `at ${Math.round(f.rect.x + f.rect.width / 2)},${Math.round(f.rect.y + f.rect.height / 2)}`;
  return f.label ? JSON.stringify(f.label) : '';
}

/** How a line names a finding's element: `keyWords` on a screen, `node 1:3` in a design's frame. */
type Keyed = (f: A11yFinding) => string;

const variantOf = (f: A11yFinding) =>
  f.variant ? ` [${f.variant.setting} ${f.variant.value}]` : '';
const letter = (f: A11yFinding) => (f.outcome === 'failed' ? 'F' : '?');

/** One WCAG finding: id, criteria, how sure, the value, the key; the words where they help. */
function line(f: A11yFinding, keyed: Keyed) {
  const key = keyed(f);
  const words =
    (f.key?.kind === 'id' || f.key?.kind === 'testTag') && f.rule.endsWith('contrast') && f.label
      ? ` ${JSON.stringify(f.label)}`
      : '';
  return `${letter(f)} ${f.id}${variantOf(f)} ${f.criteria.join(',')} ${f.confidence} ${f.message}${key ? ` ${key}` : ''}${words}`;
}

/** The API in the words of the toolkit that drew the element, else both of the platform's, each named. */
const hint = (x: Fix) =>
  x.framework === 'unknown' ? `${x.api}, or ${x.alt ?? ''}` : `${x.framework} ${x.api}`;

/**
 * What to change for the failed findings listed, a line a rule and not a finding: `fix name: React Native
 * accessibilityLabel`, each toolkit once where a screen mixes them. What to search for is each finding's key.
 */
function fixLines(fs: readonly A11yFinding[]) {
  const by = new Map<string, Set<string>>();
  for (const f of fs)
    if (f.outcome === 'failed' && f.fix)
      by.set(f.rule, (by.get(f.rule) ?? new Set()).add(hint(f.fix)));
  return [...by].map(([rule, apis]) => `fix ${rule}: ${[...apis].join('; ')}`);
}

/** The elements a line names, the same key once with how many: rows a list piles at one place while it loads. */
const keysOf = (fs: readonly A11yFinding[], keyed: Keyed) => {
  const times = new Map<string, number>();
  for (const f of fs) {
    const k = keyed(f) || f.id;
    times.set(k, (times.get(k) ?? 0) + 1);
  }
  const keys = [...times].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k));
  return `${keys.slice(0, NAMED).join(' ')}${keys.length > NAMED ? ` (+${keys.length - NAMED})` : ''}`;
};

/**
 * The WCAG findings, one a line, and more than three of one rule, outcome and setting as one. Fewer that say the same
 * at one place, as rows a list piles there while it loads, are one line with how many: its first id, the rest in data.
 */
function wcagLines(fs: readonly A11yFinding[], keyed: Keyed) {
  const groups = new Map<string, A11yFinding[]>();
  for (const f of fs) {
    const k = `${f.rule} ${f.outcome} ${variantOf(f)}`;
    groups.set(k, [...(groups.get(k) ?? []), f]);
  }
  const same = (f: A11yFinding) => line({ ...f, id: '' }, keyed);
  const done = new Set<string>();
  return fs.flatMap((f) => {
    const k = `${f.rule} ${f.outcome} ${variantOf(f)}`;
    const group = groups.get(k) ?? [];
    if (group.length <= FOLD_OVER) {
      const s = same(f);
      if (done.has(s)) return [];
      done.add(s);
      const n = group.filter((g) => same(g) === s).length;
      return [`${line(f, keyed)}${n > 1 ? ` ×${n}` : ''}`];
    }
    if (done.has(k)) return [];
    done.add(k);
    const criteria = [...new Set(group.flatMap((g) => g.criteria))].join(',');
    return [
      `${letter(f)} ${group.length} ${f.rule}${variantOf(f)} (${criteria}): ${keysOf(group, keyed)}`,
    ];
  });
}

/** What is not WCAG's, folded by where its guidance comes from: `platform 1 (under 48 dp: id/small)`. */
function alsoLine(fs: readonly A11yFinding[], keyed: Keyed) {
  const part = (cls: A11yFinding['class'], name: string) => {
    const mine = fs.filter((f) => f.class === cls);
    if (!mine.length) return [];
    const by = new Map<string, A11yFinding[]>();
    for (const f of mine)
      by.set(f.guidance ?? f.rule, [...(by.get(f.guidance ?? f.rule) ?? []), f]);
    const groups = [...by].map(([g, list]) => `${g}: ${keysOf(list, keyed)}`).join('; ');
    return [`${name} ${mine.length} (${groups})`];
  };
  const parts = [...part('platform', 'platform'), ...part('bestPractice', 'best practice')];
  return parts.length ? [`also: ${parts.join('; ')}`] : [];
}

/** Ids as a list, or `none`. */
const list = (ids: readonly string[]) => (ids.length ? ids.join(' ') : 'none');

/** What changed since the app's last scan on this device. */
function comparedLine(scan: A11yScan, app: string | undefined) {
  const c = scan.compared;
  if (!c) return [];
  const of = app ? ` of ${app}` : '';
  if ('otherScreen' in c) return [`since the last scan${of}: another screen, so no verdicts`];
  return [
    `since the last scan${of}: fixed ${list(c.fixed)}; still failing ${list(c.stillFailing)}; new ${list(c.new)}; gone ${list(c.gone)}`,
  ];
}

/** How a setting's check ended, in words. */
const ENDED: Record<NonNullable<A11yScan['sweep']>['ran'][number]['outcome'], string> = {
  checked: 'checked',
  'not-set': 'not set',
  'screen-changed': 'not checked, the screen changed',
  failed: 'not checked',
};

/** What a sweep did: each setting and how its check ended, and whether all was put back, else what to do. */
export function sweepLine(scan: Pick<A11yScan, 'sweep'>) {
  const sw = scan.sweep;
  if (!sw) return [];
  const each = sw.ran.map(
    (r) => `${r.setting} ${r.value} ${ENDED[r.outcome]}${r.why ? ` (${r.why})` : ''}`,
  );
  const back = sw.notRestored.length
    ? `could not put back ${sw.notRestored.join('; ')}: ${nextStep('set_device', { name: 'restore' })}`
    : 'all put back';
  if (sw.stopped) each.push('stopped');
  return [`settings: ${[...each, back].join('; ')}`];
}

/**
 * What a baseline file asks to be looked at beyond what a scan counts against it: its fixed ones by id, as `rewrite`
 * takes them out, and waivers that ran out. Nothing where it asks for nothing.
 */
export const baselineNote = (
  b: Pick<NonNullable<A11yScan['baseline']>, 'fixed' | 'expired'>,
  rewrite: string,
) =>
  [
    ...(b.fixed.length
      ? [`fixed ${list(b.fixed)}, in it and gone now: ${rewrite} takes them out`]
      : []),
    ...(b.expired.length ? [`waivers run out: ${b.expired.join(', ')}`] : []),
  ].join('; ');

/**
 * What a baseline file says of a scan, or what the scan wrote into it, in one line: new, known and waived counted, then
 * its note.
 */
export function baselineLine(b: NonNullable<A11yScan['baseline']>, rewrite: string) {
  const head = b.written
    ? `${b.file} written: ${b.written.added.length} put in, ${b.written.removed.length} taken out`
    : `against ${b.file}: new ${b.new.length}`;
  const note = baselineNote(b, rewrite);
  return [head, `known ${b.known}`, `waived ${b.waived}`, ...(note ? [note] : [])].join('; ');
}

/** What a scan's head counts: WCAG's findings that failed and those a person must check, and the criteria it tested. */
export function scanCounts(scan: A11yScan) {
  const wcag = scan.issues.filter((f) => f.class === 'wcag');
  const failed = wcag.filter((f) => f.outcome === 'failed').length;
  return {
    failed,
    person: wcag.length - failed,
    tested: scan.tested.length,
    criteria: countedCriteria(scan.standard).length,
  };
}

/**
 * A scan's short answer, as the tool and the Mac pane say it: the counts and what was not tested, every time; the WCAG
 * findings a line each, at most `max` of them, only the new ones against a baseline; the rest folded into one line.
 * Never a verdict on the app. `frame`: what was judged where it is a design's frame, as `design frame "Sign up" 393×852
 * pt`, each element then named by its node.
 */
export function scanSummary(
  scan: A11yScan,
  o: {
    unit: SizeUnit;
    app?: string;
    max?: number;
    folder?: string;
    rewrite?: string;
    frame?: string;
  },
): string[] {
  const keyed: Keyed = (f) =>
    o.frame && f.key?.kind === 'id' ? `node ${f.key.value}` : keyWords(f, o.unit);
  const all = countedCriteria(scan.standard);
  const { failed, person, tested, criteria } = scanCounts(scan);
  const shown = scan.baseline ? scan.issues.filter((f) => f.baseline === 'new') : scan.issues;
  const lines = shown.filter((f) => f.class === 'wcag');
  const listed = lines.slice(0, o.max ?? lines.length);
  const left = lines.length - listed.length;
  return [
    `${standardName(scan.standard)}, ${o.frame ?? 'this screen'}: ${failed} failed, ${person} for a person; ${tested} of ${criteria} criteria tested, ${scan.untested.length} not. ${NOT_CONFORMANCE}`,
    ...comparedLine(scan, o.app),
    ...(scan.baseline ? [baselineLine(scan.baseline, o.rewrite ?? 'a write')] : []),
    ...wcagLines(listed, keyed),
    ...(left > 0
      ? [
          `(+${left} more${o.folder ? ` in ${o.folder}/scan.json` : ', not listed: dir keeps every one'})`,
        ]
      : []),
    ...fixLines(listed),
    ...alsoLine(shown, keyed),
    `not tested: ${
      compressCriteria(
        scan.untested,
        all.map((c) => c.sc),
      ) || 'none'
    }`,
    ...(scan.truncated ? ['more were found than listed: the audit stopped at its limit'] : []),
    ...sweepLine(scan),
    ...(o.folder ? [`full detail: ${o.folder}/scan.json, crops in ${o.folder}/crops`] : []),
  ];
}
