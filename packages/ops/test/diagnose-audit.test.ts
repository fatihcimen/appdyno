import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { AuditIssue } from '@appdyno/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { tree } from '@appdyno/testing/fake-screens.js';
import { connect } from './truth-client.js';

// a deadline is the code's: the clock is faked, and runs on under a call
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
describe('audit', () => {
  // each test's own last scans, so that none compares with another's
  beforeEach(() => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-audit-')));
  });
  afterEach(() => vi.unstubAllEnvs());

  const contrast: AuditIssue = {
    type: 'contrast',
    rule: 'text-contrast',
    message: 'text contrast',
    b: [0, 100, 1080, 200] as [number, number, number, number],
    element: { c: 'android.widget.TextView', t: 'Ana sayfa' },
    source: 'appdyno' as const,
    measured: { kind: 'contrast', ratio: 2.1, fg: '#999999', bg: '#FFFFFF', colours: 'pixels' },
  };
  const observed =
    (issues: AuditIssue[], engine: 'platform' | 'rules' = 'rules') =>
    () =>
      Promise.resolve({ engine, truncated: false, elapsedMs: 3, issues });

  it('gives the findings in words and in structure, with what was not tested and no verdict on the app', async () => {
    const device = new FakeDevice();
    device.audit = observed([
      contrast,
      // a field filled is named by its label, as a read names it, not by what it holds
      {
        type: 'hitRegion',
        rule: 'target-size',
        message: 'touch target',
        element: { c: 'android.widget.EditText', d: 'Find a stop', t: 'Harbour Road' },
        source: 'appdyno',
        measured: { kind: 'target', width: 40, height: 40, unit: 'dp', hit: 'view-bounds' },
      },
    ]);
    const { call } = await connect(device);
    const r = await call('check_screen', { check: 'accessibility' });
    const lines = r.text.split('\n');
    expect(lines[0]).toBe(
      'WCAG 2.2 AA, this screen: 1 failed, 0 for a person; 8 of 55 criteria tested, 47 not. Not a conformance result.',
    );
    expect(lines[1]).toMatch(
      /^F [0-9a-z]{4} 1\.4\.3 likely 2\.1:1 #999999 on #FFFFFF "Ana sayfa"$/,
    );
    // what to change, a line a rule: a views app's, as Compose flagged none of its nodes and it ships no engine
    expect(lines[2]).toBe('fix text-contrast: Android views android:textColor or the theme colour');
    expect(lines[3]).toBe('also: platform 1 (under 48 dp: "Find a stop")');
    expect(lines.at(-1)).toBe(
      'not tested: 1.2.* 1.3.2-5 1.4.1-2,4-5,10,12-13 2.1.* 2.2.* 2.3.1 2.4.1-5,7,11 2.5.1-4,7 3.1.* 3.2.* 3.3.1,3-4,7-8 4.1.3',
    );
    expect(r.structuredContent).toMatchObject({
      engine: 'rules',
      truncated: false,
      standard: 'wcag22-aa',
      failed: 1,
      cantTell: 0,
      tested: ['1.1.1', '1.3.1', '1.4.3', '1.4.11', '2.4.6', '2.5.8', '3.3.2', '4.1.2'],
      issues: [
        {
          rule: 'text-contrast',
          outcome: 'failed',
          confidence: 'likely',
          class: 'wcag',
          criteria: ['1.4.3'],
          advisory: ['1.4.6'],
          label: 'Ana sayfa',
          x: 540,
          y: 150,
          key: { kind: 'label', value: 'Ana sayfa' },
          origin: { framework: 'Android views', by: 'class' },
          fix: { api: 'android:textColor or the theme colour', framework: 'Android views' },
        },
        { rule: 'target-size', class: 'platform', criteria: [], label: 'Find a stop' },
      ],
    });
  });

  it('says whose API to change by the engine the app ships, asked once a finding is there', async () => {
    const asked: string[] = [];
    const device = Object.assign(new FakeDevice(), {
      appFramework: (app: string) => {
        asked.push(app);
        return Promise.resolve('React Native' as const);
      },
    });
    device.audit = observed([]);
    const { call } = await connect(device);
    await call('check_screen', { check: 'accessibility' });
    expect(asked).toEqual([]);
    device.audit = observed([contrast]);
    const r = await call('check_screen', { check: 'accessibility' });
    expect(r.text.split('\n')).toContain(
      "fix text-contrast: React Native color in the Text's style",
    );
    expect((r.structuredContent as { issues: unknown[] }).issues[0]).toMatchObject({
      key: { kind: 'label', value: 'Ana sayfa' },
      origin: { framework: 'React Native', by: 'app' },
      fix: { api: "color in the Text's style", framework: 'React Native' },
    });
    expect(asked).toEqual(['dev.app']);
  });

  it('folds more than three of one rule into a line, and the same place once with how many', async () => {
    const device = new FakeDevice();
    const nameless = {
      type: 'sufficientElementDescription' as const,
      rule: 'name',
      message: 'clickable element without any text or content description',
      b: [0, 400, 1080, 600] as [number, number, number, number],
      source: 'appdyno' as const,
    };
    device.audit = observed([
      ...Array.from({ length: 12 }, () => nameless),
      { ...nameless, b: [0, 0, 10, 10] },
    ]);
    const { call } = await connect(device);
    const r = await call('check_screen', { check: 'accessibility' });
    expect(r.text.split('\n')[1]).toBe('F 13 name (4.1.2): at 540,500 ×12 at 5,5');
    const { issues } = r.structuredContent as { issues: { id: string }[] };
    expect(issues).toHaveLength(13);
    expect(new Set(issues.map((f) => f.id)).size).toBe(13);
  });

  it('says the same finding at one place once with how many, where its rule has too few to fold', async () => {
    const device = new FakeDevice();
    const nameless = {
      type: 'sufficientElementDescription' as const,
      rule: 'name',
      message: 'clickable element without any text or content description',
      b: [0, 400, 1080, 600] as [number, number, number, number],
      source: 'appdyno' as const,
    };
    device.audit = observed([nameless, nameless, { ...nameless, b: [0, 0, 10, 10] }]);
    const { call } = await connect(device);
    const r = await call('check_screen', { check: 'accessibility' });
    const lines = r.text.split('\n').filter((l) => l.startsWith('F '));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/ at 540,500 ×2$/);
    expect(lines[1]).toMatch(/ at 5,5$/);
    expect((r.structuredContent as { issues: unknown[] }).issues).toHaveLength(3);
  });

  it('counts against the standard asked for, and says what changed since the last scan of the app', async () => {
    const device = new FakeDevice();
    device.audit = observed([contrast]);
    const { call } = await connect(device);
    const first = await call('check_screen', { check: 'accessibility', standard: 'wcag20-aa' });
    expect(first.text.split('\n')[0]).toMatch(
      /^WCAG 2\.0 AA, this screen: 1 failed, 0 for a person; 6 of 38 criteria/,
    );
    const [id] = (first.structuredContent as { issues: { id: string }[] }).issues.map((f) => f.id);
    // one the device cut short is missing what it dropped: not compared, nor kept to compare the next with
    device.audit = () =>
      Promise.resolve({ engine: 'rules', truncated: true, elapsedMs: 3, issues: [] });
    const cut = await call('check_screen', { check: 'accessibility', standard: 'wcag20-aa' });
    expect(cut.text).not.toContain('since the last scan');
    expect(cut.structuredContent).toMatchObject({ truncated: true });
    device.audit = observed([]);
    const again = await call('check_screen', { check: 'accessibility', standard: 'wcag20-aa' });
    expect(again.text).toContain(`: fixed ${String(id)}; still failing none; new none; gone none`);
  });

  it('says a setting the device did not take was not set, and audits the screen once', async () => {
    const device = new FakeDevice();
    let asked = 0;
    device.audit = () => {
      asked++;
      return observed([])();
    };
    const { call } = await connect(device);
    const r = await call('check_screen', { check: 'accessibility', settings: ['dark'] });
    expect(r.text).toContain(
      'settings: dark on not set (the device reads it as before); all put back',
    );
    expect(asked).toBe(1);
    expect(r.structuredContent).toMatchObject({
      sweep: { ran: [{ setting: 'dark', value: 'on', outcome: 'not-set' }], notRestored: [] },
    });
  });

  it("keeps a scan's whole detail in dir, and says where", async () => {
    const out = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-scan-')));
    const device = new FakeDevice();
    device.audit = observed([contrast]);
    const { call } = await connect(device, { writeDirs: [out] });
    const r = await call('check_screen', { check: 'accessibility', dir: out });
    const files = (r.structuredContent as { files: { scan: string } }).files;
    expect(r.text).toContain(`\nfull detail: ${dirname(files.scan)}/scan.json`);
    const kept = JSON.parse(readFileSync(files.scan, 'utf8')) as {
      statement: string;
      criteria: { sc: string; en301549?: unknown }[];
    };
    expect(kept.statement).toContain('These are automated checks of what was on the screen.');
    expect(kept.criteria.find((c) => c.sc === '1.4.3')?.en301549).toBeDefined();
  });

  it('compares with a baseline file, and writes one with accessibility_baseline alone, inside the folders it writes in', async () => {
    const out = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-baseline-')));
    const file = join(out, '.appdyno', 'a11y-baseline.json');
    const target: AuditIssue = {
      type: 'hitRegion',
      rule: 'target-size',
      message: 'touch target',
      element: { c: 'android.widget.EditText', d: 'Find a stop', t: 'Harbour Road' },
      source: 'appdyno',
      measured: { kind: 'target', width: 40, height: 40, unit: 'dp', hit: 'view-bounds' },
    };
    let asked = 0;
    const device = new FakeDevice();
    const audits = (issues: AuditIssue[]) =>
      (device.audit = () => {
        asked++;
        return observed(issues)();
      });
    audits([contrast]);
    const { call } = await connect(device, { writeDirs: [out] });
    expect((await call('check_screen', { check: 'accessibility', baseline: file })).text).toMatch(
      /^NOT_FOUND: no accessibility baseline .*\nhint: check_screen with check accessibility_baseline and baseline writes it/,
    );
    const elsewhere = join(realpathSync(tmpdir()), 'appdyno-not-a-write-folder.json');
    const refused = await call('check_screen', {
      check: 'accessibility_baseline',
      baseline: elsewhere,
    });
    expect(refused.text).toMatch(/^POLICY_DENIED: /);
    // a file there that is no baseline is not written over
    const other = join(out, 'package.json');
    writeFileSync(other, '{"name": "shop"}\n');
    const notOne = await call('check_screen', { check: 'accessibility_baseline', baseline: other });
    expect(notOne.text).toMatch(/^INVALID_ARGUMENT: .*package\.json: /);
    expect(readFileSync(other, 'utf8')).toBe('{"name": "shop"}\n');
    expect(asked).toBe(0);

    const wrote = await call('check_screen', { check: 'accessibility_baseline', baseline: file });
    expect(wrote.text.split('\n')[1]).toBe(
      `${file} written: 1 put in, 0 taken out; known 1; waived 0`,
    );
    const text = readFileSync(file, 'utf8');
    expect(JSON.parse(text)).toMatchObject({
      version: 1,
      findings: [
        { platform: 'android', app: 'dev.app', rule: 'text-contrast', criteria: ['1.4.3'] },
      ],
      waivers: [],
    });
    expect(text).not.toContain('Ana sayfa');
    expect(text).not.toContain(device.serial);

    // a finding beside the known one is new, listed first and alone, and the known one counted
    audits([contrast, target]);
    const again = await call('check_screen', { check: 'accessibility', baseline: file });
    expect(again.text).toContain(`\nagainst ${file}: new 1; known 1; waived 0\n`);
    expect(again.text).toContain('also: platform 1 (under 48 dp: "Find a stop")');
    expect(again.text).not.toMatch(/\nF \w+ 1\.4\.3/);
    expect(again.structuredContent).toMatchObject({
      failed: 1,
      issues: [
        { rule: 'target-size', baseline: 'new' },
        { rule: 'text-contrast', baseline: 'known' },
      ],
      baseline: { file, new: [expect.any(String)], known: 1, waived: 0, fixed: [], expired: [] },
    });
    expect(readFileSync(file, 'utf8')).toBe(text);

    // gone from the screen it was on, the known one is fixed, and the file stays until a write takes it out
    const [{ id }] = (JSON.parse(text) as { findings: [{ id: string }] }).findings;
    audits([]);
    const fixed = await call('check_screen', { check: 'accessibility', baseline: file });
    expect(fixed.text).toContain(
      `\nagainst ${file}: new 0; known 0; waived 0; fixed ${id}, in it and gone now: accessibility_baseline takes them out`,
    );
    expect(readFileSync(file, 'utf8')).toBe(text);
    const shrunk = await call('check_screen', { check: 'accessibility_baseline', baseline: file });
    expect(shrunk.text).toContain(`\n${file} written: 0 put in, 1 taken out; known 0; waived 0`);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ findings: [], waivers: [] });
  });

  it('hides an e-mail address and a token an identifier holds from the baseline git keeps, though no secret of the run', async () => {
    const out = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-baseline-')));
    const file = join(out, 'a11y-baseline.json');
    const email = 'ayse.yilmaz@example.com';
    const jwt =
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';
    const ids = [`row_${email}`, `session_${jwt}`, 'price_note'];
    const at = (k: number): [number, number, number, number] => [
      0,
      100 + 200 * k,
      1080,
      200 + 200 * k,
    ];
    const device = new FakeDevice();
    device.fixture = tree(
      ids.map((id, k) => ({ t: 'Ana sayfa', id: `dev.app:id/${id}`, b: at(k) })),
    );
    device.audit = observed(ids.map((_, k) => ({ ...contrast, b: at(k) })));
    const { call } = await connect(device, { writeDirs: [out] });
    const shown = await call('check_screen', { check: 'accessibility_baseline', baseline: file });
    expect(shown.text).toContain(`${file} written: 3 put in, 0 taken out; known 3; waived 0`);
    const text = readFileSync(file, 'utf8');
    expect(text).not.toContain(email);
    expect(text).not.toContain('eyJ');
    const anchors = (JSON.parse(text) as { findings: { anchor: string }[] }).findings.map(
      (f) => f.anchor,
    );
    expect(anchors.sort()).toEqual(['#price_note', '#session_•••', '#•••']);
    // matched so hidden: the same screen is known, and written again changes no byte
    const again = await call('check_screen', { check: 'accessibility', baseline: file });
    expect(again.text).toContain(`against ${file}: new 0; known 3; waived 0`);
    await call('check_screen', { check: 'accessibility_baseline', baseline: file });
    expect(readFileSync(file, 'utf8')).toBe(text);
  });
});
