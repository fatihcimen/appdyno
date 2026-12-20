import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { A11Y_RULES, type RunAudit, type RunFinding } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  A11Y_HELP,
  FLOW_HELP,
  FLOW_RULE,
  sarifOf,
  type RunCase,
  type RunRecord,
} from '../src/index.js';
import { aCase, aRecord, failed } from '@appdyno/testing/run-records.js';

/** A path as the repository names it: the record's own, which the fixture writes from its root. */
const asIs = (file: string) => file;

const finding = (id: string, over: Partial<RunFinding> = {}): RunFinding => ({
  id,
  type: 'contrast',
  rule: 'text-contrast',
  message: '1.673:1 #C8C8C8 on #FFFFFF',
  label: 'Pay',
  outcome: 'failed',
  confidence: 'certain',
  class: 'wcag',
  criteria: ['1.4.3'],
  key: { kind: 'id', value: 'pay' },
  ...over,
});

const audit = (line: number, issues: RunFinding[], over: Partial<RunAudit> = {}): RunAudit => ({
  line,
  screen: 'c0ffee12',
  ms: 40,
  gate: 'certain',
  standard: 'wcag22-aa',
  issues,
  ...over,
});

const audited = (label: string, a11y: RunAudit[], over: Partial<RunCase> = {}) =>
  aCase(label, { app: { id: 'dev.app' }, a11y, ...over });

const Text = z.object({ text: z.string() });
const Level = z.enum(['none', 'note', 'warning', 'error']);
const Place = z.object({
  physicalLocation: z.object({
    artifactLocation: z.object({ uri: z.string(), uriBaseId: z.string().optional() }),
    region: z.object({ startLine: z.number().int().min(1) }).optional(),
  }),
  logicalLocations: z
    .array(z.object({ name: z.string(), kind: z.string(), fullyQualifiedName: z.string() }))
    .optional(),
});
const Result = z.object({
  ruleId: z.string(),
  ruleIndex: z.number().int().min(0),
  level: Level,
  message: Text,
  // code scanning shows a result by its location
  locations: z.array(Place).length(1),
  relatedLocations: z.array(Place.extend({ id: z.number().int(), message: Text })).optional(),
  // the one key code scanning matches results by, and appdyno's own
  partialFingerprints: z.object({ primaryLocationLineHash: z.string(), 'appdyno/v1': z.string() }),
  baselineState: z.enum(['new', 'unchanged', 'updated', 'absent']).optional(),
  suppressions: z.array(z.object({ kind: z.enum(['inSource', 'external']) })).optional(),
  properties: z.record(z.string(), z.unknown()),
});
// code scanning wants each text of a rule, a description under 1024 characters and 20 tags at most
const Rule = z.object({
  id: z.string().min(1),
  shortDescription: z.object({ text: z.string().max(1024) }),
  fullDescription: z.object({ text: z.string().max(1024) }),
  help: Text,
  helpUri: z.url(),
  defaultConfiguration: z.object({ level: Level }),
  properties: z.object({
    tags: z.array(z.string()).max(20),
    criteria: z.array(z.object({ sc: z.string(), name: z.string(), level: z.string() })).optional(),
  }),
});
const Run = z
  .object({
    tool: z.object({
      driver: z.object({
        name: z.string(),
        version: z.string().optional(),
        informationUri: z.url(),
        rules: z.array(Rule),
      }),
    }),
    invocations: z.array(z.object({ executionSuccessful: z.boolean() })),
    originalUriBaseIds: z.record(z.string(), z.object({})),
    versionControlProvenance: z
      .array(
        z.object({ repositoryUri: z.url(), revisionId: z.string(), branch: z.string().optional() }),
      )
      .optional(),
    automationDetails: z.unknown().optional(),
    results: z.array(Result),
  })
  .superRefine((run, ctx) => {
    const fault = (message: string) => ctx.addIssue({ code: 'custom', message });
    const { rules } = run.tool.driver;
    if (new Set(rules.map((r) => r.id)).size !== rules.length) fault('a rule id is listed twice');
    for (const r of run.results) {
      if (rules[r.ruleIndex]?.id !== r.ruleId) fault(`ruleIndex of ${r.ruleId} is another rule`);
      for (const at of [...r.locations, ...(r.relatedLocations ?? [])]) {
        const { uri, uriBaseId } = at.physicalLocation.artifactLocation;
        if (
          uriBaseId === undefined
            ? !uri.startsWith('file:///')
            : !(uriBaseId in run.originalUriBaseIds)
        )
          fault(`the URI ${uri} has no base that is defined`);
      }
    }
  });
/**
 * What SARIF 2.1.0 requires of the objects this log holds (a log's `version` and `runs`, a run's `tool.driver.name`,
 * a result's `message`, a rule's `id`, an invocation's `executionSuccessful`, a region's `startLine` of 1 or more, a
 * base id that is defined), and what GitHub's code scanning requires beside.
 */
const Log = z.object({
  $schema: z.string(),
  version: z.literal('2.1.0'),
  runs: z.array(Run).length(1),
});

/** A log as its schema reads it, or the test fails saying where it falls short. */
const read = (log: unknown) => {
  const parsed = Log.parse(JSON.parse(JSON.stringify(log)));
  const run = parsed.runs[0];
  if (!run) throw new Error('the log has no run');
  return run;
};
const faults = (log: unknown) =>
  Log.safeParse(log).error?.issues.map((i) => `${i.path.join('.')}: ${i.message}`) ?? [];
const runOf = (cases: RunCase[], over: Partial<RunRecord> = {}, pathOf = asIs) =>
  read(sarifOf(aRecord(cases, over), pathOf));
const resultsOf = (cases: RunCase[], pathOf = asIs) => runOf(cases, {}, pathOf).results;
const only = <T>(results: T[]) => {
  expect(results).toHaveLength(1);
  const [one] = results;
  if (!one) throw new Error('no result');
  return one;
};

describe("a run's SARIF log", () => {
  const mixed = () => [
    failed('login.flow'),
    audited('pay.flow', [
      audit(7, [
        finding('k3f9'),
        finding('m2x1', { confidence: 'likely', baseline: 'known' }),
        finding('p8q7', {
          rule: 'duplicate-name',
          outcome: 'cantTell',
          confidence: 'needs-human',
          criteria: ['2.4.6'],
          baseline: 'waived',
        }),
        finding('t5t5', {
          rule: 'text-clipped',
          class: 'bestPractice',
          criteria: [],
          guidance: 'cut at the default size',
        }),
      ]),
      audit(12, [finding('k3f9', { baseline: 'new' })]),
    ]),
  ];

  it('is SARIF 2.1.0 by its required fields, and what code scanning asks of a rule and a result', () => {
    const log = sarifOf(
      aRecord(mixed(), {
        repo: { commit: 'a'.repeat(40), dirty: false, remote: 'https://github.com/o/r.git' },
      }),
      asIs,
    );
    expect(faults(log)).toEqual([]);
    expect(log.$schema).toBe('https://json.schemastore.org/sarif-2.1.0.json');
    const run = read(log);
    expect(run.tool.driver).toMatchObject({
      name: 'appdyno',
      version: '1.3.0',
      informationUri: 'https://appdyno.dev',
    });
    expect(run.versionControlProvenance).toEqual([
      { repositoryUri: 'https://github.com/o/r.git', revisionId: 'a'.repeat(40) },
    ]);
    // whoever uploads the file names its category: one set here would take that one's place
    expect(run.automationDetails).toBeUndefined();
    // nothing in it that JSON does not keep
    expect(JSON.parse(JSON.stringify(log))).toEqual(log);
  });

  it('is told from a log that falls short of them', () => {
    type Loose = {
      version: string;
      runs: {
        tool: { driver: { name?: string } };
        originalUriBaseIds?: unknown;
        results: {
          level: string;
          ruleIndex: number;
          message: { text?: string };
          locations: { physicalLocation: { region: { startLine: number } } }[];
        }[];
      }[];
    };
    const broken = (change: (log: Loose) => void) => {
      const log = JSON.parse(JSON.stringify(sarifOf(aRecord(mixed()), asIs))) as Loose;
      change(log);
      return faults(log);
    };
    const first = (log: Loose) => {
      const run = log.runs[0];
      const result = run?.results[1];
      if (!run || !result) throw new Error('the log has no second result');
      return { run, result };
    };
    expect(broken(() => undefined)).toEqual([]);
    expect(broken((l) => (l.version = '2.0.0'))).toEqual([expect.stringMatching(/^version: /)]);
    expect(broken((l) => delete first(l).run.tool.driver.name)).toEqual([
      expect.stringMatching(/^runs\.0\.tool\.driver\.name: /),
    ]);
    expect(broken((l) => delete first(l).result.message.text)).toEqual([
      expect.stringMatching(/^runs\.0\.results\.1\.message\.text: /),
    ]);
    expect(broken((l) => (first(l).result.level = 'fatal'))).toEqual([
      expect.stringMatching(/^runs\.0\.results\.1\.level: /),
    ]);
    expect(broken((l) => (first(l).result.ruleIndex = 0))).toEqual([
      'runs.0: ruleIndex of text-contrast is another rule',
    ]);
    expect(
      broken((l) => {
        const at = first(l).result.locations[0];
        if (at) at.physicalLocation.region.startLine = 0;
      }),
    ).toEqual([expect.stringMatching(/region\.startLine: /)]);
    expect(broken((l) => delete first(l).run.originalUriBaseIds)).toEqual([
      expect.stringMatching(/^runs\.0\.originalUriBaseIds: /),
    ]);
  });

  it('leaves out a repository whose address is no URI, and a version it does not know', () => {
    const run = runOf([], {
      tool: { version: 'unknown' },
      repo: { commit: 'a'.repeat(40), dirty: false, remote: 'git@github.com:o/r.git' },
    });
    expect(run.versionControlProvenance).toBeUndefined();
    expect(run.tool.driver.version).toBeUndefined();
    expect(run.results).toEqual([]);
    expect(run.tool.driver.rules).toEqual([]);
  });

  it('places a failed step at its file and line, as an error, with the device and the command that runs it alone', () => {
    const r = only(resultsOf([failed('login.flow')]));
    expect(r).toMatchObject({
      ruleId: FLOW_RULE,
      level: 'error',
      message: {
        text: 'login.flow on Pixel 8: line 14, step 6: no element matches {"text":"Continue"}',
      },
      locations: [
        {
          physicalLocation: {
            artifactLocation: { uri: 'flows/login.flow', uriBaseId: '%SRCROOT%' },
            region: { startLine: 14 },
          },
        },
      ],
      properties: {
        device: 'Pixel 8',
        platform: 'android',
        step: 'tap text=Continue',
        rerun: 'appdyno test flows/login.flow --device emulator-5554',
      },
    });
  });

  it("places a step of a file the flow runs at that file, and a failure before any step at the flow's file with no line", () => {
    const inner = failed('login.flow');
    const f = inner.attempts[0]?.failure;
    if (f) f.file = 'flows/shared/sign-in.flow';
    const none = failed('b.flow');
    const g = none.attempts[0]?.failure;
    if (g) {
      delete g.line;
      delete g.step;
    }
    const [b, a] = resultsOf([inner, none]);
    expect(a?.locations[0]?.physicalLocation).toEqual({
      artifactLocation: { uri: 'flows/shared/sign-in.flow', uriBaseId: '%SRCROOT%' },
      region: { startLine: 14 },
    });
    expect(b?.locations[0]?.physicalLocation).toEqual({
      artifactLocation: { uri: 'flows/b.flow', uriBaseId: '%SRCROOT%' },
    });
  });

  it('has no result for a file that passed, was flaky or did not run, whatever kept it from running', () => {
    const flaky = { ...failed('b.flow'), outcome: 'flaky' as const };
    // a device that would not open: what it said is in the record, and no step of the file failed
    const closed = failed('c.flow', { outcome: 'not_run', why: 'the Android agent is not built' });
    expect(
      resultsOf([aCase('a.flow'), flaky, closed, aCase('d.flow', { outcome: 'not_run' })]),
    ).toEqual([]);
  });

  it("gives a finding the step's gate counted an error, another that failed a warning, and one for a person a note", () => {
    const results = resultsOf(mixed().slice(1));
    expect(results.map((r) => [r.ruleId, r.level, r.properties.id])).toEqual([
      ['text-contrast', 'error', 'k3f9'],
      ['text-clipped', 'warning', 't5t5'],
      ['text-contrast', 'warning', 'm2x1'],
      ['duplicate-name', 'note', 'p8q7'],
    ]);
  });

  it('counts by the gate each audit was held to, and gives no error where no gate counted', () => {
    const likely = finding('m2x1', { confidence: 'likely' });
    const person = finding('p8q7', { outcome: 'cantTell', confidence: 'needs-human' });
    const level = (gate: RunAudit['gate'], f: RunFinding) => {
      const { gate: _, ...bare } = audit(3, [f]);
      return only(resultsOf([audited('a.flow', [gate ? { ...bare, gate } : bare])])).level;
    };
    expect(level('certain', likely)).toBe('warning');
    expect(level('likely', likely)).toBe('error');
    expect(level('all', person)).toBe('error');
    // a run again in another language: its findings fail no step
    expect(level(undefined, finding('k3f9'))).toBe('warning');
    // against a baseline, one the file holds is not counted
    expect(level('all', finding('k3f9', { baseline: 'known' }))).toBe('warning');
  });

  it('says a finding once, at the first audit step that found it, with the others beside and the highest level', () => {
    const r = only(
      resultsOf([
        audited('pay.flow', [
          audit(12, [finding('k3f9', { baseline: 'known' })], { screen: 'bbbb' }),
          audit(7, [finding('k3f9', { baseline: 'new' })], { screen: 'aaaa' }),
          audit(7, [finding('k3f9', { baseline: 'new' })], { screen: 'aaaa', after: 9 }),
        ]),
      ]),
    );
    expect(r.level).toBe('error');
    expect(r.baselineState).toBe('new');
    expect(r.locations[0]?.physicalLocation).toMatchObject({ region: { startLine: 7 } });
    expect(r.relatedLocations).toEqual([
      {
        id: 1,
        physicalLocation: {
          artifactLocation: { uri: 'flows/pay.flow', uriBaseId: '%SRCROOT%' },
          region: { startLine: 12 },
        },
        message: { text: 'found at this audit step too' },
      },
    ]);
    expect(r.properties.screens).toEqual(['bbbb', 'aaaa']);
  });

  it('names the element and the screen, and says what was measured, the criteria and how sure it is', () => {
    const r = only(resultsOf([audited('pay.flow', [audit(7, [finding('k3f9')])])]));
    expect(r.message.text).toBe(
      '1.673:1 #C8C8C8 on #FFFFFF "Pay" [id pay] (WCAG 1.4.3; certain; id k3f9)',
    );
    expect(r.locations[0]?.logicalLocations).toEqual([
      { name: 'Pay', kind: 'element', fullyQualifiedName: 'dev.app/screen c0ffee12/id:pay' },
      { name: 'screen c0ffee12', kind: 'resource', fullyQualifiedName: 'dev.app/screen c0ffee12' },
    ]);
    expect(r.properties).toMatchObject({
      outcome: 'failed',
      confidence: 'certain',
      class: 'wcag',
      criteria: ['1.4.3'],
      standard: 'wcag22-aa',
      platform: 'android',
      app: 'dev.app',
      key: { kind: 'id', value: 'pay' },
    });
  });

  it("adds the API to change where the finding has one, and leaves out a key that is the element's own words", () => {
    const line = (over: Partial<RunFinding>) =>
      only(resultsOf([audited('pay.flow', [audit(7, [finding('k3f9', over)])])])).message.text;
    expect(
      line({
        key: { kind: 'label', value: 'Pay' },
        fix: { api: 'contentDescription', framework: 'Android views' },
      }),
    ).toBe(
      '1.673:1 #C8C8C8 on #FFFFFF "Pay" (WCAG 1.4.3; certain; id k3f9) fix: Android views contentDescription',
    );
    expect(
      line({
        fix: { api: '.accessibilityLabel', framework: 'unknown', alt: 'accessibilityLabel' },
      }),
    ).toMatch(/ fix: \.accessibilityLabel, or accessibilityLabel$/);
  });

  it('says the setting a finding was found under, and tells it from the same finding with none', () => {
    const dark = finding('k3f9', { variant: { setting: 'dark', value: 'yes' } });
    const results = resultsOf([audited('pay.flow', [audit(7, [finding('k3f9'), dark])])]);
    expect(results.map((r) => r.partialFingerprints['appdyno/v1'])).toEqual([
      'text-contrast/k3f9',
      'text-contrast/k3f9/dark',
    ]);
    expect(results[1]?.message.text).toContain('under dark=yes');
  });

  it('says what the baseline file said: new, or unchanged for one it holds or waives, a waived one suppressed, and nothing where no file was read', () => {
    const of = (baseline?: RunFinding['baseline']) =>
      only(
        resultsOf([
          audited('a.flow', [audit(3, [finding('k3f9', { ...(baseline && { baseline }) })])]),
        ]),
      );
    expect(of('new')).toMatchObject({ baselineState: 'new' });
    expect(of('known')).toMatchObject({ baselineState: 'unchanged' });
    expect(of('known').suppressions).toBeUndefined();
    expect(of('waived')).toMatchObject({
      baselineState: 'unchanged',
      suppressions: [{ kind: 'external' }],
    });
    expect(of().baselineState).toBeUndefined();
  });

  it('keeps a fingerprint from run to run, whatever the line, the screen, the device or the values, and tells two findings of one line apart', () => {
    const print = (c: RunCase[]) =>
      resultsOf(c).map((r) => r.partialFingerprints.primaryLocationLineHash);
    const first = print([audited('pay.flow', [audit(7, [finding('k3f9'), finding('m2x1')])])]);
    expect(first).toHaveLength(2);
    expect(first[0]).toMatch(/^[0-9a-f]{16}:1$/);
    expect(first[0]).not.toBe(first[1]);
    const moved = print([
      audited(
        'pay.flow',
        [
          audit(31, [finding('k3f9', { message: '1.7:1 #C9C9C9 on #FFFFFF' }), finding('m2x1')], {
            screen: 'ffff',
          }),
        ],
        { device: 'emulator-5556' },
      ),
    ]);
    expect(moved).toEqual(first);

    // a failed step by its file, platform and words: its line and what the device said may differ
    const later = failed('login.flow');
    const f = later.attempts[0]?.failure;
    if (f) Object.assign(f, { line: 40, message: 'line 40, step 9: no element matches' });
    expect(print([later])).toEqual(print([failed('login.flow')]));
    const other = failed('login.flow');
    const g = other.attempts[0]?.failure;
    if (g) g.step = 'tap text=Cancel';
    expect(print([other])).not.toEqual(print([failed('login.flow')]));
  });

  it('lists a rule where a result is of it, with its WCAG criteria by number, name and level, and where the docs say what it judges', () => {
    const { rules } = runOf(mixed()).tool.driver;
    expect(rules.map((r) => r.id)).toEqual([
      FLOW_RULE,
      'text-contrast',
      'text-clipped',
      'duplicate-name',
    ]);
    expect(rules[1]).toMatchObject({
      shortDescription: {
        text: 'text-contrast: WCAG 1.4.3 Contrast (Minimum), 1.4.6 Contrast (Enhanced)',
      },
      helpUri: A11Y_HELP,
      properties: {
        tags: ['accessibility', 'wcag', 'wcag-1.4.3', 'wcag-1.4.6'],
        criteria: [
          { sc: '1.4.3', name: 'Contrast (Minimum)', level: 'AA' },
          { sc: '1.4.6', name: 'Contrast (Enhanced)', level: 'AAA' },
        ],
      },
    });
    expect(rules[2]).toMatchObject({
      shortDescription: {
        text: 'text-clipped: a best practice, which is no WCAG criterion',
      },
      properties: { tags: ['accessibility', 'bestPractice'], criteria: [] },
    });
    expect(rules[0]).toMatchObject({
      helpUri: FLOW_HELP,
      defaultConfiguration: { level: 'error' },
    });
  });

  it('describes every rule of the release within what code scanning takes, and one it does not know by its finding', () => {
    const issues = [
      ...A11Y_RULES.map((r, k) => finding(`a${String(k).padStart(3, '0')}`, { rule: r.id })),
      finding('zzzz', { rule: 'a-later-rule', criteria: ['2.4.6'] }),
      finding('yyyy', { rule: 'a-platform-rule', class: 'platform', criteria: [] }),
    ];
    const log = sarifOf(aRecord([audited('a.flow', [audit(3, issues)])]), asIs);
    expect(faults(log)).toEqual([]);
    const { rules } = read(log).tool.driver;
    expect(rules).toHaveLength(A11Y_RULES.length + 2);
    expect(rules.find((r) => r.id === 'a-later-rule')).toMatchObject({
      shortDescription: { text: 'a-later-rule: WCAG 2.4.6 Headings and Labels' },
    });
    expect(rules.find((r) => r.id === 'a-platform-rule')).toMatchObject({
      shortDescription: {
        text: "a-platform-rule: the platform's own guidance, which is no WCAG criterion",
      },
      properties: { tags: ['accessibility', 'platform'], criteria: [] },
    });
  });

  it('leads to headings the docs have', () => {
    const docs = join(import.meta.dirname, '../../../docs');
    expect(A11Y_HELP).toBe('https://appdyno.dev/docs/reference/tools/#accessibility-standards');
    expect(readFileSync(join(docs, 'reference/tools.md'), 'utf8')).toMatch(
      /^### Accessibility standards$/m,
    );
    expect(FLOW_HELP).toBe('https://appdyno.dev/docs/guides/flows/#a-runs-report');
    expect(readFileSync(join(docs, 'guides/flows.md'), 'utf8')).toMatch(/^## A run's report$/m);
  });

  it('names a file outside the repository by a file URI with no base, and writes a path as a URI', () => {
    const outside = only(resultsOf([failed('login.flow')], () => '/tmp/other place/login.flow'));
    expect(outside.locations[0]?.physicalLocation.artifactLocation).toEqual({
      uri: 'file:///tmp/other%20place/login.flow',
    });
    const spaced = only(resultsOf([failed('login.flow')], () => 'e2e flows/giriş#1.flow'));
    expect(spaced.locations[0]?.physicalLocation.artifactLocation).toEqual({
      uri: 'e2e%20flows/giri%C5%9F%231.flow',
      uriBaseId: '%SRCROOT%',
    });
  });
});
