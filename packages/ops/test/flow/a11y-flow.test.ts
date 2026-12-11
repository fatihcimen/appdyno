import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { must, type LaunchOptions, type SettingName } from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flowFiles } from '../../src/index.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { ANYWHERE, callerOf, CERTAIN_CONTRAST, flowHelpers, flowsFor } from './harness.js';

describe("a flow's accessibility audits", () => {
  let dir: string;
  let device: FakeDevice;
  let audits: number;
  const { context, refusal } = flowHelpers(
    () => device,
    () => dir,
  );
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-flow-'));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    device = new FakeDevice();
    audits = 0;
    device.audit = () => {
      audits++;
      return Promise.resolve({
        engine: 'rules',
        issues: device.screen === 'form' ? [CERTAIN_CONTRAST] : [],
        truncated: false,
        elapsedMs: 1,
      });
    };
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  const write = (...lines: string[]) => {
    const file = join(dir, 'flows', 'a.flow');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `app dev.app\n${lines.join('\n')}\n`);
    return file;
  };
  const runWith = (ctx: ReturnType<typeof context>, ...lines: string[]) =>
    callerOf(ctx)('run_flow', { action: 'run', file: write(...lines) });
  const run = (...lines: string[]) => runWith(context(), ...lines);
  const writing = () => context([], { updateBaselines: true });
  // the flow's project is its own folder: nothing above it has .appdyno or .git
  const BASELINE = 'baseline=.appdyno/a11y.json';
  const darkReads = () => {
    const now: Partial<Record<SettingName, string>> = { dark_mode: 'no' };
    device.settings = {
      get: (name) => Promise.resolve(now[name] ?? 'none'),
      set: (name, value) => Promise.resolve(void (now[name] = value)),
    };
    return now;
  };

  it('under audit each, audits every new screen once, as the audit line would, and gives the verdict', async () => {
    const out = await run(
      'launch',
      'audit each max=5',
      'tap text="Form"',
      // home again: audited already
      'launch',
    );
    expect(audits).toBe(2);
    expect(out.text).toContain(
      'accessibility: 1 failed (1 certain), 0 for a person, over 2 screens; WCAG 2.2 AA; not a conformance result',
    );
  });

  it("fails the step whose new screen fails audit each's gate, naming the audit line", async () => {
    const e = await refusal(run('launch', 'audit each', 'tap text="Form"'));
    expect(e.code).toBe('CHECK_FAILED');
    expect(e.message).toContain('audit each (line 3) on the screen this step led to:');
  });

  it('refuses a setting no audit takes, before the flow starts', async () => {
    const e = await refusal(run('launch', 'audit settings=dark,colour'));
    expect(e.code).toBe('INVALID_ARGUMENT');
    expect(e.message).toContain('not colour');
    expect(device.calls.filter((c) => c.name === 'launch')).toEqual([]);
  });

  it("checks under the device's settings, and starts the flow again right to left, the app's language put back", async () => {
    const now = darkReads();
    const launched: LaunchOptions[] = [];
    Object.assign(device.apps, {
      languageStays: false,
      launchWith: (_app: string, o: LaunchOptions) => {
        launched.push(o);
        device.screen = 'home';
        return Promise.resolve();
      },
    });
    const out = await run('launch', 'audit settings=dark,rtl');
    // the screen, under dark, and again in the right-to-left run
    expect(audits).toBe(3);
    expect(now.dark_mode).toBe('no');
    expect(launched).toEqual([expect.objectContaining({ language: 'ar-XB' })]);
    expect(out.text).toContain('over 1 screen; rtl ar-XB run again; WCAG 2.2 AA');
  });

  it('says a language the flow could not run again in, and why, failing nothing', async () => {
    // the fake's apps launch in no language: the run in ar-XB ends at its launch
    const out = await run('launch', 'audit settings=rtl');
    expect(out.text).toContain('passed: 2 steps');
    expect(out.text).toMatch(/; rtl ar-XB not run again \(the flow in ar-XB: .+\); WCAG 2\.2 AA;/);
  });

  it('writes every audit of a test run, each finding once with its screens, to a11y.json beside the report', async () => {
    write('launch', 'audit each max=5', 'tap text="Form"', 'launch', 'tap text="Form"');
    const artifacts = join(dir, 'artifacts');
    const r = await flowsFor(context()).test({
      files: flowFiles(ANYWHERE, [join(dir, 'flows')]),
      devices: [],
      artifacts,
      junit: join(artifacts, 'j.xml'),
      log: () => undefined,
    });
    expect(r.passed).toBe(true);
    const kept = JSON.parse(readFileSync(join(artifacts, 'a11y.json'), 'utf8')) as {
      verdict: string;
      screens: number;
      findings: { rule: string; screens: number; at: string[] }[];
      audits: { line: number; after?: number; file: string }[];
    };
    expect(kept.screens).toBe(2);
    expect(kept.findings).toEqual([
      expect.objectContaining({
        rule: 'text-contrast',
        screens: 1,
        at: [expect.stringMatching(/a\.flow:3$/)],
      }),
    ]);
    expect(kept.audits.map((a) => [a.line, a.after])).toEqual([
      [3, undefined],
      [3, 4],
    ]);
    expect(kept.audits[0]?.file).toContain('a.flow');
    expect(kept.verdict).toMatch(/^accessibility: 1 failed \(1 certain\)/);
  });

  it("writes a test run's SARIF log where one is asked for: the step that failed and the finding its gate counted, at the audit step's line", async () => {
    const file = write('launch', 'tap text="Form"', 'audit');
    const artifacts = join(dir, 'artifacts');
    const sarif = join(dir, 'out', 'appdyno.sarif');
    const r = await flowsFor(context()).test({
      files: flowFiles(ANYWHERE, [join(dir, 'flows')]),
      devices: [],
      artifacts,
      junit: join(artifacts, 'j.xml'),
      sarif,
      // asked for by name: written where a part of a run leaves no report
      report: false,
      log: () => undefined,
    });
    expect(r.passed).toBe(false);
    expect(existsSync(join(artifacts, 'a11y.json'))).toBe(false);
    const log = JSON.parse(readFileSync(sarif, 'utf8')) as {
      version: string;
      runs: {
        tool: { driver: { name: string; rules: { id: string }[] } };
        results: {
          ruleId: string;
          level: string;
          message: { text: string };
          locations: {
            physicalLocation: {
              artifactLocation: { uri: string; uriBaseId?: string };
              region: { startLine: number };
            };
          }[];
        }[];
      }[];
    };
    expect(log.version).toBe('2.1.0');
    const run = must(log.runs[0], 'the run');
    expect(run.tool.driver.rules.map((x) => x.id)).toEqual(['flow-failed', 'text-contrast']);
    expect(run.results.map((x) => [x.ruleId, x.level])).toEqual([
      ['flow-failed', 'error'],
      ['text-contrast', 'error'],
    ]);
    expect(run.results[0]?.message.text).toMatch(
      // with no gate= the step counts every finding, as 1.4 did
      /^a\.flow on .+: line 4, step 3: 1 findings, and this step allows 0/,
    );
    // the flow is in no repository, nor under the folder the run was started in: by its whole path
    for (const x of run.results)
      expect(x.locations[0]?.physicalLocation).toEqual({
        artifactLocation: { uri: pathToFileURL(realpathSync(file)).href },
        region: { startLine: 4 },
      });
  });

  it('keeps the gate each audit step held its audit to, and none for an audit that fails no step', async () => {
    Object.assign(device.apps, {
      languageStays: false,
      launchWith: () => {
        device.screen = 'home';
        return Promise.resolve();
      },
    });
    write('launch', 'audit gate=likely settings=rtl', 'audit max=3');
    const artifacts = join(dir, 'artifacts');
    await flowsFor(context()).test({
      files: flowFiles(ANYWHERE, [join(dir, 'flows')]),
      devices: [],
      artifacts,
      junit: join(artifacts, 'j.xml'),
      log: () => undefined,
    });
    const kept = JSON.parse(readFileSync(join(artifacts, 'a11y.json'), 'utf8')) as {
      audits: { line: number; gate?: string; sweep?: { ran: { setting: string }[] } }[];
    };
    expect(kept.audits.map((a) => [a.line, a.gate, a.sweep?.ran[0]?.setting])).toEqual([
      [3, 'likely', undefined],
      [4, 'certain', undefined],
      // the run again right to left: compared after, and held to no gate
      [3, undefined, 'rtl'],
      [4, undefined, 'rtl'],
    ]);
  });

  it("matches a setting's finding with a baseline by its setting: new where the file knows it at the default alone", async () => {
    const now = darkReads();
    let onlyDark = false;
    device.audit = () =>
      Promise.resolve({
        engine: 'rules',
        issues: !onlyDark || now.dark_mode !== 'no' ? [CERTAIN_CONTRAST] : [],
        truncated: false,
        elapsedMs: 1,
      });
    await runWith(writing(), 'launch', `audit ${BASELINE}`);
    onlyDark = true;
    const flow = ['launch', `audit settings=dark ${BASELINE}`];
    const failed = await refusal(run(...flow));
    expect(failed.code).toBe('CHECK_FAILED');
    expect(failed.message).toContain('1 new findings, and this step allows 0');
    expect(failed.message).toMatch(/; against \S+a11y\.json: new 1; known 0; waived 0/);
    expect(now.dark_mode).toBe('no');
    // written under the setting, the file holds it with the setting, and the step passes on it
    await runWith(writing(), ...flow);
    const file = JSON.parse(readFileSync(join(dir, 'flows', '.appdyno', 'a11y.json'), 'utf8')) as {
      findings: { variant?: string }[];
    };
    expect(file.findings).toContainEqual(expect.objectContaining({ variant: 'dark=on' }));
    expect((await run(...flow)).text).toMatch(
      /2\. audit settings=dark baseline=\S+: [^\n]*; against \S+a11y\.json: new 0; known 1; waived 0/,
    );
  });

  it('under audit each, counts only the findings new against its baseline, says at each step what the file held, and a11y.json keeps each state', async () => {
    const flow = ['launch', `audit each ${BASELINE}`, 'tap text="Form"'];
    await runWith(writing(), ...flow);
    // the form's finding is known: the default max=0 lets it through
    expect((await run(...flow)).text).toMatch(
      /3\. tap text="Form": [^\n]*; audit each \(line 3\): against \S+a11y\.json: new 0; known 1; waived 0\n/,
    );
    const artifacts = join(dir, 'artifacts');
    const r = await flowsFor(context()).test({
      files: flowFiles(ANYWHERE, [join(dir, 'flows')]),
      devices: [],
      artifacts,
      junit: join(artifacts, 'j.xml'),
      log: () => undefined,
    });
    expect(r.passed).toBe(true);
    const kept = JSON.parse(readFileSync(join(artifacts, 'a11y.json'), 'utf8')) as {
      verdict: string;
      findings: { rule: string; baseline?: string }[];
      baseline: { files: string[] };
      audits: { baseline?: { known: number } }[];
    };
    expect(kept.findings).toEqual([
      expect.objectContaining({ rule: 'text-contrast', baseline: 'known' }),
    ]);
    expect(kept.baseline).toEqual({
      files: [expect.stringMatching(/a11y\.json$/)],
      new: 0,
      known: 1,
      waived: 0,
      fixed: [],
      expired: [],
    });
    expect(kept.audits.map((a) => a.baseline?.known)).toEqual([0, 1]);
    expect(kept.verdict).toMatch(
      /; against \S+a11y\.json: new 0, known 1, waived 0; WCAG 2\.2 AA;/,
    );
  });
});
