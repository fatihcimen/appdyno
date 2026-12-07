import { createHash } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { a11yRule, criterionRow, passesGate, type RunFinding } from '@appdyno/core';
import type { RunRecord } from './run-record.js';

/** The schema a SARIF 2.1.0 log names, as code scanning's own examples do. */
export const SARIF_SCHEMA = 'https://json.schemastore.org/sarif-2.1.0.json';
const DOCS = 'https://appdyno.dev/docs';
/** Where the docs say what each accessibility rule judges, and what a run reports. */
export const A11Y_HELP = `${DOCS}/reference/tools/#accessibility-standards`;
export const FLOW_HELP = `${DOCS}/guides/flows/#a-runs-report`;
/** The rule a failed step's result is of. */
export const FLOW_RULE = 'flow-failed';
/** What a path under the repository's root is relative to. */
const SRCROOT = '%SRCROOT%';
/** A rule's tags code scanning takes: more than 20 and the file is refused. */
const TAGS_MOST = 20;

export type Level = 'error' | 'warning' | 'note';
const RANK: Record<Level, number> = { error: 0, warning: 1, note: 2 };

/** A place in a flow file, the file as the record has it: no line where nothing of the file had run. */
type At = { file: string; line?: number };

/** A file's step that failed on a device. */
export type FailedStep = At & {
  label: string;
  device: string;
  platform: string;
  message: string;
  step?: string;
  phase?: string;
  code?: string;
  rerun: string;
};

/**
 * A finding across a run, once by its rule, id and setting: at the audit steps that found it, the first the one a
 * report places it at; `error` where a step's gate counted it, `warning` where it failed and none did, `note` where a
 * person decides.
 */
export type Found = {
  f: RunFinding;
  level: Level;
  at: (At & { line: number })[];
  screens: string[];
  platform?: string;
  app?: string;
  standard: string;
};

/** A finding by what stays the same from run to run: its id is of its platform, app, rule and anchor. */
const identityOf = (f: RunFinding) =>
  `${f.rule}/${f.id}${f.variant ? `/${f.variant.setting}` : ''}`;

/** By code units, not a locale's order: the same log on every machine. */
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const byPlace = (pathOf: (file: string) => string) => (a: At, b: At) =>
  byText(pathOf(a.file), pathOf(b.file)) || (a.line ?? 0) - (b.line ?? 0);

/**
 * The steps that failed: each failed file's last go. A file that did not run, as on a device that would not open, has
 * no step that failed: the verdict and JUnit say it.
 */
function failedSteps(r: RunRecord): FailedStep[] {
  return r.cases.flatMap((c) => {
    if (c.outcome !== 'failed') return [];
    const f = c.attempts.findLast((a) => a.failure)?.failure;
    if (!f) return [];
    const device = r.devices.find((d) => d.serial === c.device);
    return [
      {
        file: f.file ?? c.file,
        ...(f.line !== undefined && { line: f.line }),
        label: c.label,
        device: device?.name ?? c.device,
        platform: device?.platform ?? '',
        message: f.message.split('\n')[0] ?? '',
        ...(f.step && { step: f.step }),
        ...(f.phase && { phase: f.phase }),
        ...(f.code && { code: f.code }),
        rerun: c.rerun,
      },
    ];
  });
}

/** Every audit's findings, each once: the level the highest any audit gave it, new against a baseline where one found it so. */
function findingsOf(r: RunRecord, pathOf: (file: string) => string): Found[] {
  const by = new Map<string, Found>();
  for (const c of r.cases)
    for (const a of c.a11y ?? [])
      for (const f of a.issues) {
        const level: Level =
          a.gate && passesGate(a.gate, f) ? 'error' : f.outcome === 'failed' ? 'warning' : 'note';
        const at = { file: a.file ?? c.file, line: a.line };
        const seen = by.get(identityOf(f));
        if (!seen) {
          by.set(identityOf(f), {
            f,
            level,
            at: [at],
            screens: [a.screen],
            ...(c.app && { app: c.app.id }),
            platform: r.devices.find((d) => d.serial === c.device)?.platform ?? '',
            standard: a.standard,
          });
          continue;
        }
        if (RANK[level] < RANK[seen.level]) Object.assign(seen, { f, level });
        if (!seen.at.some((x) => x.file === at.file && x.line === at.line)) seen.at.push(at);
        if (!seen.screens.includes(a.screen)) seen.screens.push(a.screen);
      }
  const order = byPlace(pathOf);
  return [...by.values()]
    .map((x) => ({ ...x, at: [...x.at].sort(order) }))
    .sort((a, b) => RANK[a.level] - RANK[b.level] || byText(identityOf(a.f), identityOf(b.f)));
}

/**
 * What a run has to say where code is reviewed: the steps that failed and its audits' findings, in an order that is
 * the same for the same record. `pathOf`: a file as the record has it, by the repository's root, or whole outside it.
 */
export function problemsOf(r: RunRecord, pathOf: (file: string) => string) {
  const order = byPlace(pathOf);
  return {
    failures: failedSteps(r).sort(
      (a, b) => order(a, b) || byText(a.label, b.label) || byText(a.device, b.device),
    ),
    findings: findingsOf(r, pathOf),
  };
}

/** The API to change, in the words of the toolkit that drew the element, else both of the platform's. */
const fixOf = (x: NonNullable<RunFinding['fix']>) =>
  x.framework === 'unknown'
    ? [x.api, x.alt].filter(Boolean).join(', or ')
    : `${x.framework} ${x.api}`;

/**
 * A finding in one line: what was measured, on what, by the key the source is searched for, under which setting, how
 * sure it is, and the API to change where its rule has one.
 */
export const findingLine = ({ f }: Found) =>
  [
    f.message,
    ...(f.label ? [JSON.stringify(f.label)] : []),
    // a key that is the element's words is the label again
    ...(f.key && f.key.kind !== 'label' ? [`[${f.key.kind} ${f.key.value}]`] : []),
    ...(f.variant ? [`under ${f.variant.setting}=${f.variant.value}`] : []),
    `(${[...(f.criteria.length ? [`WCAG ${f.criteria.join(', ')}`] : []), f.confidence, `id ${f.id}`].join('; ')})`,
    ...(f.fix ? [`fix: ${fixOf(f.fix)}`] : []),
  ].join(' ');

/** A failed step in one line: the device, then what the run said of it. */
export const failureLine = (x: FailedStep) => `${x.label} on ${x.device}: ${x.message}`;

const text = (words: string) => ({ text: words });

/** The first 16 hex characters of a digest: what tells two results of one line apart. */
const digest = (of: string) => createHash('sha256').update(of).digest('hex').slice(0, 16);

/**
 * Two keys: appdyno's own, and the one key code scanning matches results by. Left out, the upload makes that one from
 * the line's text, the same for every finding of one audit step.
 */
const fingerprints = (identity: string) => ({
  'appdyno/v1': identity,
  primaryLocationLineHash: `${digest(identity)}:1`,
});

/** A file where a reader of the log finds it: under the repository's root by a relative URI, else a `file:` one. */
function artifactOf(path: string) {
  return isAbsolute(path)
    ? { uri: pathToFileURL(path).href }
    : { uri: path.split('/').map(encodeURIComponent).join('/'), uriBaseId: SRCROOT };
}

const physical = (at: At, pathOf: (file: string) => string) => ({
  artifactLocation: artifactOf(pathOf(at.file)),
  ...(at.line !== undefined && { region: { startLine: Math.max(1, at.line) } }),
});

/** An accessibility rule as a reader of the log lists it: its criteria by number, name and level, and where the docs say what it judges. */
function a11yDescriptor(id: string, sample: RunFinding) {
  const rule = a11yRule(id);
  const rows = (rule?.criteria ?? sample.criteria).flatMap((sc) => criterionRow(sc) ?? []);
  const kind = rule?.class ?? sample.class;
  const judges = rows.length
    ? `WCAG ${rows.map((c) => `${c.sc} ${c.name} (Level ${c.level})`).join(', ')}`
    : kind === 'platform'
      ? "the platform's own guidance, which is no WCAG criterion"
      : 'a best practice, which is no WCAG criterion';
  return {
    id,
    shortDescription: text(
      rows.length
        ? `${id}: WCAG ${rows.map((c) => `${c.sc} ${c.name}`).join(', ')}`
        : `${id}: ${judges}`,
    ),
    fullDescription: text(
      `appdyno's accessibility rule ${id} judges ${judges}. A result is one element of one screen, at the audit step of the flow that found it, with what was measured. It is not a conformance result.`,
    ),
    help: text(`What the rule judges and how sure a finding is: ${A11Y_HELP}`),
    helpUri: A11Y_HELP,
    defaultConfiguration: { level: 'warning' },
    properties: {
      tags: ['accessibility', kind, ...rows.map((c) => `wcag-${c.sc}`)].slice(0, TAGS_MOST),
      class: kind,
      criteria: rows.map(({ sc, name, level }) => ({ sc, name, level })),
    },
  };
}

const FLOW_DESCRIPTOR = {
  id: FLOW_RULE,
  shortDescription: text("A flow's step failed"),
  fullDescription: text(
    "A step of a flow file failed on a device in an appdyno test run: an action that could not be done or a check that did not hold. The result is at the step's line, with the device and the command that runs the file alone.",
  ),
  help: text(`What a run reports and what a failure leaves: ${FLOW_HELP}`),
  helpUri: FLOW_HELP,
  defaultConfiguration: { level: 'error' },
  properties: { tags: ['test', 'flow'] },
};

/** What a baseline file said of a finding, in SARIF's words: one the file holds or waives is unchanged. */
const stateOf = (f: RunFinding) =>
  f.baseline === undefined ? undefined : f.baseline === 'new' ? 'new' : 'unchanged';

function findingResult(x: Found, ruleIndex: number, pathOf: (file: string) => string) {
  const { f } = x;
  const [first, ...more] = x.at;
  const state = stateOf(f);
  const screen = x.screens[0] ?? '';
  const within = [x.app, `screen ${screen}`].filter(Boolean).join('/');
  return {
    ruleId: f.rule,
    ruleIndex,
    level: x.level,
    message: text(findingLine(x)),
    locations: [
      {
        ...(first && { physicalLocation: physical(first, pathOf) }),
        logicalLocations: [
          {
            name: f.label ?? f.key?.value ?? f.id,
            kind: 'element',
            fullyQualifiedName: `${within}/${f.key ? `${f.key.kind}:${f.key.value}` : f.id}`,
          },
          { name: `screen ${screen}`, kind: 'resource', fullyQualifiedName: within },
        ],
      },
    ],
    ...(more.length > 0 && {
      relatedLocations: more.map((at, k) => ({
        id: k + 1,
        physicalLocation: physical(at, pathOf),
        message: text('found at this audit step too'),
      })),
    }),
    partialFingerprints: fingerprints(identityOf(f)),
    ...(state && { baselineState: state }),
    // a waiver is kept in the project's baseline file, outside the code the result is placed at
    ...(f.baseline === 'waived' && { suppressions: [{ kind: 'external' }] }),
    properties: {
      id: f.id,
      outcome: f.outcome,
      confidence: f.confidence,
      class: f.class,
      criteria: f.criteria,
      standard: x.standard,
      screens: x.screens,
      ...(x.platform && { platform: x.platform }),
      ...(x.app && { app: x.app }),
      ...(f.advisory && { advisory: f.advisory }),
      ...(f.guidance && { guidance: f.guidance }),
      ...(f.key && { key: f.key }),
      ...(f.fix && { fix: f.fix }),
      ...(f.variant && { setting: f.variant }),
      ...(f.baseline && { baseline: f.baseline }),
    },
  };
}

const failureResult = (x: FailedStep, ruleIndex: number, pathOf: (file: string) => string) => ({
  ruleId: FLOW_RULE,
  ruleIndex,
  level: 'error',
  message: text(failureLine(x)),
  locations: [
    {
      physicalLocation: physical(x, pathOf),
      logicalLocations: [{ name: x.label, kind: 'module', fullyQualifiedName: x.label }],
    },
  ],
  // by the step's words, not its line or its device's serial: a line moved or another machine is the same failure
  partialFingerprints: fingerprints(
    [FLOW_RULE, x.label, x.platform, x.phase ?? '', x.step ?? x.message].join('/'),
  ),
  properties: {
    device: x.device,
    ...(x.platform && { platform: x.platform }),
    ...(x.step && { step: x.step }),
    ...(x.phase && { phase: x.phase }),
    ...(x.code && { code: x.code }),
    rerun: x.rerun,
  },
});

/** The commit the run was of, where the record has its repository by a URI: an address as `git@host:path` is none. */
function provenance(repo: RunRecord['repo']) {
  if (!repo?.remote || !URL.canParse(repo.remote)) return undefined;
  return [
    {
      repositoryUri: repo.remote,
      revisionId: repo.commit,
      ...(repo.branch && { branch: repo.branch }),
    },
  ];
}

/**
 * A run as a SARIF 2.1.0 log, one run of the tool: a result for each step that failed and for each accessibility
 * finding of its audits, each finding once, at the flow file and the line of the audit step that found it. A rule is
 * listed where a result is of it. No category is set: whoever uploads the file names one, which a run's own would
 * take the place of.
 */
export function sarifOf(r: RunRecord, pathOf: (file: string) => string) {
  const { failures, findings } = problemsOf(r, pathOf);
  const rules: object[] = [];
  const index = new Map<string, number>();
  const ruleOf = (id: string, descriptor: () => object) => {
    const known = index.get(id);
    if (known !== undefined) return known;
    index.set(id, rules.length);
    rules.push(descriptor());
    return rules.length - 1;
  };
  const results = [
    ...failures.map((x) =>
      failureResult(
        x,
        ruleOf(FLOW_RULE, () => FLOW_DESCRIPTOR),
        pathOf,
      ),
    ),
    ...findings.map((x) =>
      findingResult(
        x,
        ruleOf(x.f.rule, () => a11yDescriptor(x.f.rule, x.f)),
        pathOf,
      ),
    ),
  ];
  const from = provenance(r.repo);
  return {
    $schema: SARIF_SCHEMA,
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'appdyno',
            ...(r.tool.version !== 'unknown' && { version: r.tool.version }),
            informationUri: 'https://appdyno.dev',
            rules,
          },
        },
        invocations: [{ executionSuccessful: true, startTimeUtc: r.began, endTimeUtc: r.ended }],
        originalUriBaseIds: {
          [SRCROOT]: { description: text("The repository's root.") },
        },
        ...(from && { versionControlProvenance: from }),
        columnKind: 'utf16CodeUnits',
        results,
      },
    ],
  };
}
