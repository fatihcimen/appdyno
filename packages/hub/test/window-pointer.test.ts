import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { must } from '@appdyno/core';
import { type AuditIssue, type AuditResult } from '@appdyno/protocol';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shownSize } from '@appdyno/ops';
import { serialsFrom, setup, FORM_BUTTON } from './window-setup.js';

const home = mkdtempSync(join(tmpdir(), 'appdyno-window-flow-'));

vi.mock('node:os', async (real) => ({
  ...(await real<typeof import('node:os')>()),
  homedir: () => home,
}));

afterAll(() => rmSync(home, { recursive: true, force: true }));

serialsFrom(6500);

/** A text's contrast as the Android checks observe it, on the home screen's element at `b`: the rules judge it. */
const contrast = (
  b: [number, number, number, number],
  ratio: number,
  element: AuditIssue['element'],
): AuditIssue => ({
  type: 'contrast',
  rule: 'text-contrast',
  source: 'appdyno',
  message: 'text contrast',
  b,
  ...(element && { element }),
  measured: { kind: 'contrast', ratio, fg: '#999999', bg: '#FFFFFF', colours: 'pixels' },
});
const FORM_TEXT = { c: 'android.widget.Button', t: 'Form' };
const HOME_TITLE = { c: 'android.widget.TextView', t: 'Ana sayfa' };

describe('the size a click is measured on', () => {
  const PHONE = { w: 1080, h: 2400 };

  it("is the device's own: an app's window may leave out a bar", () => {
    expect(shownSize(PHONE, { w: 1080, h: 2274 })).toEqual(PHONE);
  });

  it('turns with the screen, as a device says only how it started', () => {
    expect(shownSize(PHONE, { w: 2400, h: 1080 })).toEqual({ w: 2400, h: 1080 });
  });

  it('has what there is', () => {
    expect(shownSize(PHONE, undefined)).toEqual(PHONE);
    expect(shownSize(undefined, PHONE)).toEqual(PHONE);
    expect(shownSize(undefined, undefined)).toBeUndefined();
  });
});

describe('the element under the pointer', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  // the Form button's text under 3:1, and the title at 5.2:1, which the rules pass under WCAG 2.2 AA
  const issue = (b: [number, number, number, number]): AuditResult => ({
    engine: 'rules',
    truncated: false,
    elapsedMs: 3,
    issues: [contrast(b, 2.1, FORM_TEXT), contrast([0, 100, 1080, 200], 5.2, HOME_TITLE)],
  });

  const opened = async () => {
    const t = setup();
    t.device.audit = () => Promise.resolve(issue([100, 310, 200, 340]));
    t.flow.onWindow({ op: 'inspect', on: true });
    await t.settle();
    return t;
  };
  const element = (t: ReturnType<typeof setup>) => t.told.filter((m) => m.op === 'element').at(-1);

  it('is read of no screen a covered or minimised window shows, unless a flow is recorded', async () => {
    const t = await opened();
    t.flow.onWindow({ op: 'paneWatch', pane: 'views', on: true });
    const reads = async (ms: number) => {
      const before = t.device.calls.filter((c) => c.name === 'tree').length;
      await vi.advanceTimersByTimeAsync(ms);
      return t.device.calls.filter((c) => c.name === 'tree').length - before;
    };
    expect(await reads(5_000)).toBeGreaterThanOrEqual(4);
    expect(t.flow.onWindow({ op: 'sight', on: false })).toBe(false);
    await t.settle();
    expect(await reads(60_000)).toBe(0);
    await t.toggle();
    expect(await reads(5_000)).toBeGreaterThanOrEqual(20);
    await t.toggle();
    await t.settle();
    expect(await reads(60_000)).toBe(0);
    t.flow.onWindow({ op: 'sight', on: true });
    expect(await reads(2_000)).toBeGreaterThanOrEqual(1);
  });

  it('asks of an audit only what the platform has', async () => {
    const t = setup();
    const audit = vi.fn(() => Promise.resolve(issue([100, 310, 200, 340])));
    t.device.audit = audit;
    const screen = { ...t.device.platformScreen, contrastAudits: ['contrast'] };
    Object.assign(t.device, { platformScreen: screen });
    t.flow.onWindow({ op: 'inspect', on: true });
    await t.settle();
    t.flow.onWindow({ op: 'hover', x: 0.5, y: 350 / 2400 });
    await t.settle();
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ types: ['contrast'] }));
  });

  it('says what it is, what a click there writes and where to draw it', async () => {
    const t = await opened();
    t.flow.onWindow({ op: 'hover', x: 0.5, y: 350 / 2400 });
    await t.settle();
    expect(element(t)).toMatchObject({
      role: 'button',
      label: 'Form',
      selector: 'role=button text="Form"',
      tap: 'tap role=button text="Form"',
      rect: { x: 0, y: 300 / 2400, w: 1, h: 100 / 2400 },
      contrast: ['1.4.3 Contrast (Minimum) · 2.1:1 #999999 on #FFFFFF'],
    });
    expect((element(t) as { ref: string }).ref).toMatch(/^@/);
  });

  // it said what was under the pointer before a click, until the pointer moved: the button gone, its mark still drawn
  it('tells anew what is under the pointer once a click changed the screen under it', async () => {
    const t = await opened();
    t.flow.onWindow({ op: 'hover', x: 0.5, y: 350 / 2400 });
    await t.settle();
    expect(element(t)).toMatchObject({ label: 'Form' });
    const told = t.told.length;
    await t.click(FORM_BUTTON.x, FORM_BUTTON.y);
    await t.settle();
    const after = t.told.slice(told).filter((m) => m.op === 'element');
    expect(after.length).toBeGreaterThan(0);
    expect(element(t)).not.toMatchObject({ label: 'Form' });
  });

  it('tells nothing of the pointer once the Flow pane hides', async () => {
    const t = await opened();
    t.flow.onWindow({ op: 'hover', x: 0.5, y: 350 / 2400 });
    await t.settle();
    t.flow.onWindow({ op: 'inspect', on: false });
    const told = t.told.length;
    await t.click(FORM_BUTTON.x, FORM_BUTTON.y);
    await t.settle();
    expect(t.told.slice(told).filter((m) => m.op === 'element')).toEqual([]);
  });

  it('names no contrast the rules pass: a text the device measured under 7:1 is no issue', async () => {
    const t = await opened();
    t.flow.onWindow({ op: 'hover', x: 0.5, y: 150 / 2400 });
    await t.settle();
    expect(element(t)).toMatchObject({ label: 'Ana sayfa', contrast: [] });
    expect(element(t)).not.toHaveProperty('contrastNote');
  });

  it('asks a device nothing for a hover', async () => {
    const t = await opened();
    t.flow.onWindow({ op: 'inspect', on: false });
    await t.settle();
    const reads = t.device.calls.length;
    for (let i = 0; i < 20; i++) t.flow.onWindow({ op: 'hover', x: 0.5, y: 0.14 });
    await t.settle();
    expect(t.device.calls.length).toBe(reads);
  });

  it('audits nothing while a recording runs: a read behind an audit would name a click on the screen it made', async () => {
    const t = await opened();
    let audits = 0;
    t.device.audit = () => {
      audits++;
      return Promise.resolve(issue([100, 310, 200, 340]));
    };
    await t.toggle();
    t.flow.onWindow({ op: 'hover', x: 0.5, y: 0.14 });
    await t.settle();
    t.device.screen = 'form';
    await t.settle();
    t.flow.onWindow({ op: 'hover', x: 0.5, y: 0.14 });
    await t.settle();
    expect(audits).toBe(0);
    expect(element(t)).toMatchObject({ contrast: [], contrastNote: 'Not read while recording' });
    await t.toggle();
    t.flow.onWindow({ op: 'hover', x: 0.5, y: 0.14 });
    await t.settle();
    expect(audits).toBe(1);
  });

  it('waits for the pointer to rest before it audits', async () => {
    const t = await opened();
    let audits = 0;
    t.device.audit = () => {
      audits++;
      return Promise.resolve(issue([100, 310, 200, 340]));
    };
    for (let i = 0; i < 6; i++) {
      t.flow.onWindow({ op: 'hover', x: 0.5, y: 0.14 });
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(audits).toBe(0);
    await t.settle();
    expect(audits).toBe(1);
  });

  it('says a click is named by the screen it landed on, with the pointer resting on it first', async () => {
    const t = await opened();
    // an audit as a device has it: reads wait behind it, in one queue
    let done: () => void = () => undefined;
    let auditing = false;
    t.device.audit = async () => {
      auditing = true;
      await new Promise<void>((r) => (done = r));
      auditing = false;
      return issue([100, 310, 200, 340]);
    };
    const tree = t.device.tree.bind(t.device);
    t.device.tree = async () => {
      while (auditing) await new Promise((r) => setTimeout(r, 20));
      return tree();
    };
    await t.toggle();
    t.flow.onWindow({ op: 'hover', x: 0.5, y: 350 / 2400 });
    await t.settle();
    expect(auditing).toBe(false);
    await t.click(FORM_BUTTON.x, FORM_BUTTON.y);
    expect(t.lines().at(-1)).toBe('tap role=button text="Form"');
    done();
  });

  it('reads contrast once per screen, and says when it could not', async () => {
    const t = await opened();
    let audits = 0;
    t.device.audit = () => {
      audits++;
      return Promise.reject(new Error('this device has no audit'));
    };
    t.flow.onWindow({ op: 'hover', x: 0.5, y: 0.14 });
    t.flow.onWindow({ op: 'hover', x: 0.5, y: 0.15 });
    await t.settle();
    expect(audits).toBe(1);
    expect(element(t)).toMatchObject({ contrastNote: 'this device has no audit' });
  });

  it('copies what names it, and leaves the device alone', async () => {
    const t = await opened();
    const acts = t.device.calls.filter((c) => c.name === 'act').length;
    t.flow.onWindow({ op: 'pick', x: 0.5, y: 350 / 2400, as: 'copy' });
    expect(t.told.at(-2)).toEqual({
      op: 'copyText',
      text: 'role=button text="Form"',
      picked: true,
    });
    expect(t.told.at(-1)).toEqual({ op: 'toast', text: 'Copied role=button text="Form"' });
    expect(t.device.calls.filter((c) => c.name === 'act')).toHaveLength(acts);
  });

  it('copies from the screen a person sees, though it was not read yet or was read before they asked', async () => {
    const t = setup();
    const copied = () => t.told.filter((m) => m.op === 'copyText').map((m) => m.text);
    // Select Element and a click at once: the first read is still to come
    t.flow.onWindow({ op: 'inspect', on: true });
    t.flow.onWindow({ op: 'pick', x: 0.5, y: 350 / 2400, as: 'copy' });
    expect(t.toasts()).toEqual([]);
    await t.settle();
    expect(copied()).toEqual(['role=button text="Form"']);
    // ended, and the app moved on with no one reading it: the screen kept from then is not what is clicked
    t.flow.onWindow({ op: 'inspect', on: false });
    await t.settle();
    t.device.screen = 'form';
    await vi.advanceTimersByTimeAsync(5_000);
    t.flow.onWindow({ op: 'inspect', on: true });
    t.flow.onWindow({ op: 'pick', x: 0.5, y: 550 / 2400, as: 'copy' });
    await t.settle();
    expect(copied()).toHaveLength(2);
    expect(copied()[1]).toContain('Gönder');
  });

  it('forgets a click it could not answer once no one asks any more', async () => {
    const t = setup();
    t.flow.onWindow({ op: 'inspect', on: true });
    t.flow.onWindow({ op: 'pick', x: 0.5, y: 350 / 2400, as: 'copy' });
    t.flow.onWindow({ op: 'inspect', on: false });
    await t.settle();
    t.flow.onWindow({ op: 'inspect', on: true });
    await t.settle();
    expect(t.told.filter((m) => m.op === 'copyText')).toEqual([]);
  });

  it('adds an assertion to a recording, by what the element says where its words do not name it', async () => {
    const t = await opened();
    t.device.screen = 'sent';
    await t.settle();
    await t.toggle();
    t.flow.onWindow({ op: 'pick', x: 0.5, y: 750 / 2400, as: 'assert' });
    await t.settle();
    expect(t.lines().at(-1)).toBe('assert id=result check=text equals="Gönderildi"');
    expect(t.toasts().at(-1)?.text).toBe('Added assert id=result check=text equals="Gönderildi"');
    t.flow.onWindow({ op: 'pick', x: 0.5, y: 150 / 2400, as: 'assert' });
    await t.settle();
    expect(t.lines().at(-1)).toBe('assert text="Bilgiler"');
  });

  it('asks for a recording before an assertion', async () => {
    const t = await opened();
    t.flow.onWindow({ op: 'pick', x: 0.5, y: 0.14, as: 'assert' });
    expect(t.notes().at(-1)).toBe('Start a recording first');
  });

  it('says so of a place with nothing named', async () => {
    const t = await opened();
    t.flow.onWindow({ op: 'pick', x: 0.5, y: 0.9, as: 'copy' });
    expect(t.toasts().at(-1)).toEqual({ op: 'toast', text: 'Nothing is named there' });
  });
});

describe('the Accessibility pane', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const NAMELESS: AuditIssue = {
    type: 'sufficientElementDescription',
    rule: 'name',
    source: 'appdyno',
    message: 'clickable element without any text or content description',
    b: [0, 500, 1080, 600],
    element: { c: 'android.widget.Button', t: 'İzin' },
  };
  const CUT: AuditIssue = {
    type: 'textClipped',
    rule: 'text-clipped',
    source: 'appdyno',
    message: '3 of 9 characters are not shown',
    b: [0, 100, 1080, 200],
    element: HOME_TITLE,
    measured: { kind: 'clip', chars: 9, hidden: 3 },
  };
  const observed = (...issues: AuditIssue[]): AuditResult => ({
    engine: 'rules',
    truncated: false,
    elapsedMs: 3,
    issues,
  });
  const found = observed(
    contrast([0, 300, 1080, 400], 2.1, FORM_TEXT),
    contrast([0, 100, 1080, 200], 5.2, HOME_TITLE),
    NAMELESS,
    CUT,
  );
  const shown = () => {
    const t = setup();
    const audit = vi.fn((_o?: { types?: string[] }) => Promise.resolve(found));
    t.device.audit = audit;
    t.flow.onWindow({ op: 'paneWatch', pane: 'accessibility', on: true });
    type Told = {
      state: string;
      standard: string;
      summary?: string;
      issues: Record<string, unknown>[];
    } & Record<string, unknown>;
    return { ...t, audit, audits: () => t.told.filter((m) => m.op === 'audit') as Told[] };
  };

  it('audits the screen shown once it has settled, of every kind, and lists the findings the rules make of it', async () => {
    const t = shown();
    await vi.advanceTimersByTimeAsync(200);
    expect(t.audit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(t.audit).toHaveBeenCalledTimes(1);
    expect(t.audit.mock.calls[0]?.[0]?.types).toBeUndefined();
    expect(t.audits().map((m) => m.state)).toEqual(['waiting', 'reading', 'done']);
    const done = t.audits().at(-1);
    expect(Date.now() - Number(done?.at)).toBeLessThan(2_000);
    // WCAG's failures first, certain before likely, then good practice; the title at 5.2:1 is no finding
    expect(done?.issues).toHaveLength(3);
    expect(done).toMatchObject({
      standard: 'wcag22-aa',
      issues: [
        {
          rule: 'name',
          message: 'control, no name',
          label: 'İzin',
          outcome: 'failed',
          confidence: 'certain',
          class: 'wcag',
          criteria: ['4.1.2'],
          id: expect.stringMatching(/^[0-9a-z]{4}$/) as unknown,
        },
        {
          rule: 'text-contrast',
          message: '2.1:1 #999999 on #FFFFFF',
          label: 'Form',
          outcome: 'failed',
          confidence: 'likely',
          class: 'wcag',
          criteria: ['1.4.3'],
          rect: { x: 0, y: 300 / 2400, w: 1, h: 100 / 2400 },
        },
        { rule: 'text-clipped', class: 'bestPractice', guidance: 'cut at the default size' },
      ],
      names: { '1.4.3': 'Contrast (Minimum)', '4.1.2': 'Name, Role, Value' },
      was: [],
    });
    // the head of check_screen's own answer, and every criterion not tested, by number
    expect(done?.summary).toMatch(
      /^WCAG 2\.2 AA, this screen: 2 failed, 0 for a person; \d+ of 55 criteria tested, \d+ not\. Not a conformance result\.$/,
    );
    // and its numbers, which the pane's head says in a person's words
    expect(done?.counts).toEqual({
      failed: 2,
      person: 0,
      tested: 55 - (must(done, 'the audit').untested as string[]).length,
      criteria: 55,
    });
    expect(done?.untested).toContain('1.2.1');
    // the same screen is not audited again
    await vi.advanceTimersByTimeAsync(3_000);
    expect(t.audit).toHaveBeenCalledTimes(1);
  });

  /** The device's screen reads as another each time, as with a clock on it, until `still`. */
  const restless = (t: ReturnType<typeof shown>) => {
    const tree = t.device.tree.bind(t.device);
    const at = { still: false, reads: 0 };
    t.device.tree = async () => {
      const r = await tree();
      return at.still ? r : { ...r, hash: `${r.hash}-${++at.reads}` };
    };
    return at;
  };

  it('says that a screen keeps changing, once, and audits it when asked or once it stays the same', async () => {
    const t = shown();
    const screen = restless(t);
    await vi.advanceTimersByTimeAsync(12_000);
    expect(t.audit).not.toHaveBeenCalled();
    expect(t.audits().map((m) => m.state)).toEqual(['waiting', 'moving']);
    // asked for, it is audited as it is
    t.flow.onWindow({ op: 'control', name: 'auditAgain' });
    await vi.advanceTimersByTimeAsync(100);
    expect(t.audit).toHaveBeenCalledTimes(1);
    expect(t.audits().map((m) => m.state)).toEqual(['waiting', 'moving', 'reading', 'done']);
    // the result stands for a while before it is said to be of a screen that has moved on
    await vi.advanceTimersByTimeAsync(2_000);
    expect(t.audits().at(-1)?.state).toBe('done');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.audits().at(-1)?.state).toBe('moving');
    screen.still = true;
    await vi.advanceTimersByTimeAsync(3_000);
    expect(t.audit).toHaveBeenCalledTimes(2);
    expect(t.audits().at(-1)?.state).toBe('done');
  });

  it('says the check of a screen that moved on and came back as it was', async () => {
    const t = shown();
    await vi.advanceTimersByTimeAsync(2_500);
    expect(t.audits().at(-1)?.state).toBe('done');
    const screen = restless(t);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.audits().at(-1)?.state).toBe('moving');
    screen.still = true;
    await vi.advanceTimersByTimeAsync(3_000);
    expect(t.audit).toHaveBeenCalledTimes(1);
    expect(t.audits().at(-1)).toMatchObject({ state: 'done', issues: [{}, {}, {}] });
  });

  it('lists findings that say the same at one place once, with how many', async () => {
    const t = shown();
    const form = contrast([0, 300, 1080, 400], 2.1, FORM_TEXT);
    t.audit.mockResolvedValue(observed(form, { ...form }, { ...form }, NAMELESS));
    await vi.advanceTimersByTimeAsync(2_500);
    const { issues } = t.audits().at(-1) ?? { issues: [] };
    expect(issues.map((f) => [f.rule, f.count])).toEqual([
      ['name', undefined],
      ['text-contrast', 3],
    ]);
  });

  it('judges what it shows again under another standard, with no new audit', async () => {
    const t = shown();
    await vi.advanceTimersByTimeAsync(2_500);
    t.flow.onWindow({ op: 'control', name: 'auditStandard', standard: 'wcag20-aa' });
    expect(t.audit).toHaveBeenCalledTimes(1);
    expect(t.audits().at(-1)).toMatchObject({ state: 'done', standard: 'wcag20-aa' });
    expect(t.audits().at(-1)?.summary).toMatch(/^WCAG 2\.0 AA, this screen: .* of 38 criteria/);
    // judged again under the first, it is not compared with itself
    t.flow.onWindow({ op: 'control', name: 'auditStandard', standard: 'wcag22-aa' });
    expect(
      t
        .audits()
        .at(-1)
        ?.issues.map((f) => f.verdict),
    ).toEqual([undefined, undefined, undefined]);
    expect(t.audits().at(-1)?.was).toEqual([]);
    const told = t.audits().length;
    t.flow.onWindow({ op: 'control', name: 'auditStandard', standard: 'section508' });
    expect(t.audits()).toHaveLength(told);
  });

  it('says of the screen checked again what is still failing, and what the last check found and this one does not', async () => {
    const t = shown();
    await vi.advanceTimersByTimeAsync(2_500);
    const first = t.audits().at(-1)?.issues ?? [];
    // the unnamed control was given its name
    t.audit.mockResolvedValue(observed(contrast([0, 300, 1080, 400], 2.1, FORM_TEXT), CUT));
    t.flow.onWindow({ op: 'control', name: 'auditAgain' });
    await vi.advanceTimersByTimeAsync(100);
    const again = t.audits().at(-1);
    expect(again?.issues.map((f) => [f.rule, f.verdict])).toEqual([
      ['text-contrast', 'stillFailing'],
      ['text-clipped', 'stillFailing'],
    ]);
    expect(again?.was).toEqual([
      {
        id: first[0]?.id,
        verdict: 'fixed',
        message: 'control, no name',
        label: 'İzin',
        class: 'wcag',
        criteria: ['4.1.2'],
      },
    ]);
  });

  it('writes the check shown to a folder on the Desktop, as check_screen with dir does', async () => {
    const t = shown();
    t.flow.onWindow({ op: 'control', name: 'auditExport' });
    await vi.advanceTimersByTimeAsync(100);
    expect(t.notes().at(-1)).toBe('Nothing checked yet to save');
    await vi.advanceTimersByTimeAsync(2_500);
    t.flow.onWindow({ op: 'control', name: 'auditExport' });
    await vi.advanceTimersByTimeAsync(100);
    const folder = readdirSync(join(home, 'Desktop')).find((f) => f.endsWith(' accessibility'));
    // said in the pane with where it went, where a note goes in seconds
    expect(t.told.filter((m) => m.op === 'answer').at(-1)).toEqual({
      op: 'answer',
      name: 'accessibility',
      exported: join(home, 'Desktop', folder ?? ''),
      ok: true,
      text: 'Saved to the Desktop',
    });
    const scan = JSON.parse(
      readFileSync(join(home, 'Desktop', folder ?? '', 'scan.json'), 'utf8'),
    ) as { statement: string; standard: string; issues: unknown[] };
    expect(scan).toMatchObject({ standard: 'wcag22-aa', issues: [{}, {}, {}] });
    expect(scan.statement).toMatch(/^These are automated checks/);
  });

  it("judges the check shown against the app's baseline file, picked once where it is, and says why one cannot be read", async () => {
    const state = mkdtempSync(join(tmpdir(), 'appdyno-window-baseline-'));
    // a project's folder, which the hub was given no way to read in: the person's pick reads it
    const project = mkdtempSync(join(tmpdir(), 'appdyno-project-'));
    vi.stubEnv('APPDYNO_STATE_DIR', state);
    try {
      const t = shown();
      await vi.advanceTimersByTimeAsync(2_500);
      expect(t.audits().at(-1)).not.toHaveProperty('baselineFile');
      const file = join(project, '.appdyno', 'a11y-baseline.json');
      mkdirSync(dirname(file), { recursive: true });
      const waiver = { rule: 'name', reason: 'named by its icon' };
      writeFileSync(file, JSON.stringify({ version: 1, waivers: [waiver] }));
      t.flow.onWindow({ op: 'control', name: 'auditBaseline', file });
      // judged again as it is, with no new audit
      expect(t.audit).toHaveBeenCalledTimes(1);
      const judged = t.audits().at(-1);
      expect(judged).toMatchObject({
        state: 'done',
        baselineFile: file,
        counts: { fresh: 2 },
      });
      // nothing in the file is fixed or ran out, so nothing more is said of it
      expect(judged).not.toHaveProperty('baselineNote');
      // what is new first, as the tool lists it
      expect(judged?.issues.map((f) => [f.rule, f.baseline])).toEqual([
        ['text-contrast', 'new'],
        ['text-clipped', 'new'],
        ['name', 'waived'],
      ]);
      // Update Baseline asks first: it would put in the two new ones, by the ids the pane lists, and take out none
      t.flow.onWindow({ op: 'control', name: 'auditBaselinePreview' });
      const asked = t.told.filter((m) => m.op === 'answer').at(-1);
      expect(asked?.baselinePreview).toEqual({
        ok: true,
        file,
        added: judged?.issues.slice(0, 2).map((f) => f.id),
        removed: [],
      });
      // the app's next check is judged against it too, with no choice made again
      t.flow.onWindow({ op: 'control', name: 'auditAgain' });
      await vi.advanceTimersByTimeAsync(100);
      expect(t.audit).toHaveBeenCalledTimes(2);
      expect(t.audits().at(-1)).toMatchObject({ baselineFile: file, counts: judged?.counts });
      // none in appdyno's own state folder, nor one not there: the pane says why, and shows no line of it
      const own = join(state, 'appdyno-test', 'a11y-baseline.json');
      mkdirSync(dirname(own), { recursive: true });
      writeFileSync(own, JSON.stringify({ version: 1 }));
      t.flow.onWindow({ op: 'control', name: 'auditBaseline', file: own });
      expect(t.audits().at(-1)).toMatchObject({
        baselineFile: own,
        baselineWhy: expect.stringContaining("is in appdyno's own state folder") as unknown,
      });
      expect(t.audits().at(-1)?.counts).not.toHaveProperty('fresh');
      const gone = join(project, 'gone.json');
      t.flow.onWindow({ op: 'control', name: 'auditBaseline', file: gone });
      expect(t.audits().at(-1)?.baselineWhy).toMatch(/^no accessibility baseline /);
    } finally {
      vi.unstubAllEnvs();
      rmSync(state, { recursive: true, force: true });
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("takes the screen an audit left as the one audited, where Apple's audit lays the app out anew as it goes", async () => {
    const t = shown();
    // the screen moves back and forth with each audit, and the findings are of the screen it leaves
    t.audit.mockImplementation(async () => {
      t.device.screen = t.device.screen === 'home' ? 'form' : 'home';
      return { ...found, read: { tree: await t.device.tree(), traversal: [] } };
    });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.audit).toHaveBeenCalledTimes(1);
    expect(t.audits().at(-1)?.state).toBe('done');
  });

  it('audits a new screen, and the one shown again when a person asks', async () => {
    const t = shown();
    await vi.advanceTimersByTimeAsync(2_000);
    t.device.screen = 'form';
    await vi.advanceTimersByTimeAsync(2_000);
    expect(t.audit).toHaveBeenCalledTimes(2);
    t.flow.onWindow({ op: 'control', name: 'auditAgain' });
    await vi.advanceTimersByTimeAsync(100);
    expect(t.audit).toHaveBeenCalledTimes(3);
  });

  it('audits nothing while a recording runs, and says so', async () => {
    const t = shown();
    await t.toggle();
    await vi.advanceTimersByTimeAsync(3_000);
    t.flow.onWindow({ op: 'control', name: 'auditAgain' });
    await vi.advanceTimersByTimeAsync(100);
    expect(t.audit).not.toHaveBeenCalled();
    expect(t.audits().at(-1)).toMatchObject({ state: 'recording', issues: [] });
    await t.toggle();
  });

  it('audits none of the screens a check with settings makes, and goes on once it ends', async () => {
    const t = shown();
    await vi.advanceTimersByTimeAsync(2_000);
    t.flow.holdAudits(true);
    t.device.screen = 'form';
    await vi.advanceTimersByTimeAsync(3_000);
    t.flow.onWindow({ op: 'control', name: 'auditAgain' });
    await vi.advanceTimersByTimeAsync(100);
    expect(t.audit).toHaveBeenCalledTimes(1);
    t.flow.holdAudits(false);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(t.audit).toHaveBeenCalledTimes(2);
  });

  it('reads nothing once it hides', async () => {
    const t = shown();
    await vi.advanceTimersByTimeAsync(2_000);
    t.flow.onWindow({ op: 'paneWatch', pane: 'accessibility', on: false });
    await vi.advanceTimersByTimeAsync(500);
    const calls = t.device.calls.length;
    t.device.screen = 'form';
    await vi.advanceTimersByTimeAsync(5_000);
    expect(t.device.calls.length).toBe(calls);
    expect(t.audit).toHaveBeenCalledTimes(1);
  });
});
