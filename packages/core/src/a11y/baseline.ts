import {
  PLATFORMS,
  Standard,
  type A11yFinding,
  type A11yScan,
  type SweepVariant,
} from '@appdyno/protocol';
import { z } from 'zod';
import { verdictKey, type LastScan } from './compare.js';

/** Where a project keeps its accessibility baseline, from its root: beside `test.json`, committed with the flows. */
export const BASELINE_FILE = '.appdyno/a11y-baseline.json';

/** An id as `findingIds` makes it. */
const Id = z.string().regex(/^[0-9a-z]{4,6}$/, 'an id is 4 to 6 of 0-9 and a-z');

/** A finding accepted as known: what its id is made of, and never its words, place or values. */
const Known = z
  .object({
    id: Id,
    platform: z.enum(PLATFORMS),
    app: z.string(),
    standard: Standard,
    rule: z.string().min(1),
    criteria: z.array(z.string()),
    anchor: z.string().min(1),
    /** `setting=value` as it was found, matched by the setting alone; absent for the screen as it was. */
    variant: z.string().optional(),
  })
  .strict();

/** A finding let through on purpose: by its id, or its rule and anchor with `*`; why, until which day (UTC) and by whom. */
const Waiver = z
  .object({
    id: Id.optional(),
    rule: z.string().min(1).optional(),
    anchor: z.string().min(1).optional(),
    reason: z.string().trim().min(1, 'a waiver says why'),
    expires: z.iso.date().optional(),
    by: z.string().min(1).optional(),
  })
  .strict()
  .refine((w) => w.id !== undefined || w.rule !== undefined, 'a waiver names an id or a rule');

/**
 * The file: what a person reviews in a pull request. A field it does not know is refused, as `expiry` for `expires`
 * would otherwise waive for ever without a word, and so is a version this one cannot read.
 */
export const A11yBaseline = z
  .object({
    version: z.literal(1, 'version 1 is what this appdyno reads: a newer one wrote this'),
    findings: z.array(Known).default([]),
    waivers: z.array(Waiver).default([]),
  })
  .strict();
export type A11yBaseline = z.infer<typeof A11yBaseline>;
type Known = A11yBaseline['findings'][number];
type Waiver = A11yBaseline['waivers'][number];
type Status = NonNullable<A11yFinding['baseline']>;

export const EMPTY_BASELINE: A11yBaseline = { version: 1, findings: [], waivers: [] };

/** A baseline file's text, read: throws on JSON that is not one, as a `ZodError` or a `SyntaxError`. */
export const parseBaseline = (text: string) => A11yBaseline.parse(JSON.parse(text));

/** In code-point order, as `localeCompare` would differ between two machines. */
const byKey =
  <T>(key: (t: T) => string) =>
  (a: T, b: T) =>
    key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0;

/** The file as it is written: sorted, each object's fields in one order, so a write with nothing new changes no byte. */
export function baselineText(b: A11yBaseline) {
  const findings = b.findings
    .map((f) => ({
      id: f.id,
      platform: f.platform,
      app: f.app,
      standard: f.standard,
      rule: f.rule,
      criteria: f.criteria,
      anchor: f.anchor,
      ...(f.variant !== undefined && { variant: f.variant }),
    }))
    .sort(
      byKey((f) =>
        [f.platform, f.app, f.standard, f.rule, f.anchor, f.variant ?? '', f.id].join('\0'),
      ),
    );
  const waivers = b.waivers
    .map((w) => ({
      ...(w.id !== undefined && { id: w.id }),
      ...(w.rule !== undefined && { rule: w.rule }),
      ...(w.anchor !== undefined && { anchor: w.anchor }),
      reason: w.reason,
      ...(w.expires !== undefined && { expires: w.expires }),
      ...(w.by !== undefined && { by: w.by }),
    }))
    .sort(
      byKey((w) =>
        [w.rule ?? '', w.anchor ?? '', w.id ?? '', w.expires ?? '', w.reason].join('\0'),
      ),
    );
  return `${JSON.stringify({ version: 1, findings, waivers }, null, 2)}\n`;
}

/** Today as an `expires` is read: the day in UTC, so a laptop and a CI machine agree. */
export const utcDay = (now = new Date()) => now.toISOString().slice(0, 10);

/** `*` any run of characters, the rest itself. */
const glob = (pattern: string) =>
  new RegExp(
    `^${pattern
      .split('*')
      .map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*')}$`,
  );
// an id is 6 characters only while another of its scan shares its first 4
const sameId = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);
const waives = (w: Waiver, f: { id: string; rule: string; anchor: string }) =>
  (w.id === undefined || sameId(w.id, f.id)) &&
  (w.rule === undefined || glob(w.rule).test(f.rule)) &&
  (w.anchor === undefined || glob(w.anchor).test(f.anchor));
const waiverName = (w: Waiver) =>
  `${w.id ?? [w.rule, w.anchor].filter(Boolean).join(' ')} (${w.expires ?? ''})`;

const variantText = (v: SweepVariant | undefined) => v && `${v.setting}=${v.value}`;
/** A setting by its name alone: a phone's mode, or its Android version, sets the value it was checked at. */
const settingOf = (v: string | undefined) => v?.split('=')[0];
/** A finding as the file matches it: under a setting by the setting's name, so one file reads alike on every phone. */
const keyOf = (f: Parameters<typeof verdictKey>[0]) =>
  verdictKey({ ...f, variant: settingOf(f.variant) });
/** One finding of a scan: an id and a setting are one alone. */
const own = (f: { id: string; variant?: string | undefined }) => `${f.id} ${f.variant ?? ''}`;

/** Each finding of the scan against the file, and the file's of this scan's group that are fixed. */
function judge(b: A11yBaseline, scan: A11yScan, record: LastScan, today: string) {
  const app = scan.app?.id ?? '';
  const ours = (k: Known) =>
    k.platform === scan.platform && k.app === app && k.standard === scan.standard;
  const known = new Set(b.findings.filter(ours).map(keyOf));
  const live = b.waivers.filter((w) => w.expires === undefined || w.expires >= today);
  const old = b.waivers.filter((w) => w.expires !== undefined && w.expires < today);
  const status = new Map<string, Status>();
  const expired = new Set<string>();
  for (const f of record.findings) {
    for (const w of old) if (waives(w, f)) expired.add(waiverName(w));
    const s = live.some((w) => waives(w, f)) ? 'waived' : known.has(keyOf(f)) ? 'known' : 'new';
    status.set(own(f), s);
  }
  const now = new Set(record.findings.map(keyOf));
  const here = new Set(record.anchors);
  // the file holds many screens: one whose element is not on this one says nothing, and a scan cut short nothing at all
  const fixed = scan.truncated
    ? []
    : b.findings.filter(
        (k) =>
          ours(k) &&
          !now.has(keyOf(k)) &&
          here.has(k.anchor) &&
          Object.hasOwn(record.rules, k.rule) &&
          (k.variant === undefined ||
            record.variants.some((v) => settingOf(v) === settingOf(k.variant))),
      );
  return { ours, status, expired: [...expired], fixed };
}

/**
 * The baseline as this scan writes it: in the scan's platform, app and standard, its findings no live waiver lets
 * through put in, and the file's it found again or calls fixed taken out; every other finding, and every waiver, kept.
 */
function merged(
  b: A11yBaseline,
  scan: A11yScan,
  record: LastScan,
  was: ReturnType<typeof judge>,
): A11yBaseline {
  const now = new Set([...record.findings, ...was.fixed].map(keyOf));
  // one the file holds at another value of its setting keeps the value it was written at: no byte changes for the phone
  const held = new Map(b.findings.filter(was.ours).map((k) => [keyOf(k), k.variant]));
  const criteria = new Map(
    scan.issues.map((f) => [own({ id: f.id, variant: variantText(f.variant) }), f.criteria]),
  );
  const added = record.findings
    .filter((f) => was.status.get(own(f)) !== 'waived')
    .map((f) => ({
      id: f.id,
      platform: scan.platform,
      app: scan.app?.id ?? '',
      standard: scan.standard,
      rule: f.rule,
      criteria: criteria.get(own(f)) ?? [],
      anchor: f.anchor,
      ...(f.variant !== undefined && { variant: held.get(keyOf(f)) ?? f.variant }),
    }));
  return {
    ...b,
    findings: [...b.findings.filter((k) => !was.ours(k) || !now.has(keyOf(k))), ...added],
  };
}

/**
 * A scan against a baseline file: each finding marked `new`, `known` or `waived`, the new ones first, and what the file
 * says of the scan. With `write`, the file as the scan leaves it too, and the marks are against that. `clean` hides
 * what the file may not hold in the anchors, so an identifier the app built from a secret is written and matched hidden.
 */
export function withBaseline(
  scan: A11yScan,
  raw: LastScan,
  b: A11yBaseline,
  o: { file: string; today: string; write?: boolean; clean?: (s: string) => string },
): { scan: A11yScan; written?: A11yBaseline } {
  const clean = o.clean ?? ((s: string) => s);
  const record = {
    ...raw,
    anchors: raw.anchors.map(clean),
    findings: raw.findings.map((f) => ({ ...f, anchor: clean(f.anchor) })),
  };
  const was = judge(b, scan, record, o.today);
  const written = o.write ? merged(b, scan, record, was) : undefined;
  const is = written ? judge(written, scan, record, o.today) : was;
  const issues = scan.issues.map((f): A11yFinding => ({
    ...f,
    baseline: is.status.get(own({ id: f.id, variant: variantText(f.variant) })) ?? 'new',
  }));
  const count = (s: Status) => issues.filter((f) => f.baseline === s).length;
  const ids = (ks: readonly Known[]) => [...new Set(ks.map((k) => k.id))];
  const keys = (x: A11yBaseline) => new Set(x.findings.filter(was.ours).map(keyOf));
  const [before, after] = [keys(b), written && keys(written)];
  return {
    scan: {
      ...scan,
      issues: [
        ...issues.filter((f) => f.baseline === 'new'),
        ...issues.filter((f) => f.baseline !== 'new'),
      ],
      baseline: {
        file: o.file,
        new: [...new Set(issues.filter((f) => f.baseline === 'new').map((f) => f.id))],
        known: count('known'),
        waived: count('waived'),
        fixed: ids(is.fixed),
        expired: is.expired,
        ...(written &&
          after && {
            written: {
              added: ids(written.findings.filter((k) => was.ours(k) && !before.has(keyOf(k)))),
              removed: ids(b.findings.filter((k) => was.ours(k) && !after.has(keyOf(k)))),
            },
          }),
      },
    },
    ...(written && { written }),
  };
}
