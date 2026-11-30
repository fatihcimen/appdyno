import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { LaunchOptions, SettingName } from '@appdyno/core';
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
  const run = (...lines: string[]) =>
    callerOf(context())('run_flow', { action: 'run', file: write(...lines) });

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
    const now: Partial<Record<SettingName, string>> = { dark_mode: 'no' };
    device.settings = {
      get: (name) => Promise.resolve(now[name] ?? 'none'),
      set: (name, value) => Promise.resolve(void (now[name] = value)),
    };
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
});
