import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  anchorsOf,
  attributesOf,
  criterionRow,
  elementsOf,
  evaluate,
  keyWords,
  scanSummary,
  sizeUnitOf,
  writeScanFiles,
  type Device,
  type DeviceHardware,
  type LastScan,
  type Screen,
  type ScreenElement,
  type SizeUnit,
  type UiElement,
  type ViewerSaid,
  type ViewerOrder,
  type WindowControl,
} from '@appdyno/core';
import { elementUnder, type FlowStep, selectorLine, stepLine } from '@appdyno/flows';
import {
  STANDARDS,
  type A11yFinding,
  type A11yScan,
  type AuditResult,
  type Standard,
} from '@appdyno/protocol';
import { type Aim, aimAt, named, type Size, stepOf } from '@appdyno/ops';
import { fileName, stamp } from './controls.js';

/** What the inspector needs of its window. */
export type InspectPort = {
  device: Pick<
    Device,
    'audit' | 'platformScreen' | 'serial' | 'platform' | 'virtual' | 'hello' | 'screenshot'
  >;
  /** What names the device in a file's name. */
  hardware: DeviceHardware | undefined;
  latest(): Screen | undefined;
  sizeOf(screen: Screen): Size | undefined;
  tell(message: ViewerOrder): void;
  say(note: string): void;
  /** Takes an assertion into the running recording; false: none runs. */
  assert(step: FlowStep, aim: Aim): boolean;
  /**
   * A recording runs. An audit holds the device's queue for seconds, and a read behind it comes after the click that
   * was to be named by it: the click would be named on the screen it made.
   */
  recording(): boolean;
  /** Whether an audit may start now: not with the stream down, nor over a measure's numbers. */
  may(): boolean;
  /** What may show of a message: a test account's secret is not. */
  clean(text: string): string;
};

/** What a device is asked for, as `check_screen` asks: observations the rules may pass, more than the findings. */
const OBSERVED_MAX = 200;
/** An app's scans kept to compare with, newest first: a screen left and come back to, as after a rebuild, is among them. */
const KEPT_SCANS = 8;
/** An audit waits for the pointer to rest: one for each screen passed over would be seconds of nothing. */
const REST_MS = 300;
/** How long a screen stays the same before the Accessibility pane audits it: one still moving is audited for nothing. */
const SETTLED_MS = 1_000;
const NOT_WHILE_RECORDING = 'Not read while recording';

/**
 * One audit of one screen: of all kinds for the Accessibility pane, else of contrast alone, for the pointer. `scan`: its
 * observations as the rules judge them; `was`: what the scan it was compared with found that this one does not.
 */
type Audit = {
  screen: Screen;
  all: boolean;
  r?: AuditResult;
  elements?: UiElement[];
  scan?: A11yScan;
  was?: A11yFinding[];
  why?: string;
  /** Which audit of the device it is: judged again under another standard, it is never compared with itself. */
  n?: number;
};

/** A finding is of the element that holds its middle: an audit names a label inside a button. */
const isOf = (f: A11yFinding, e: ScreenElement) => {
  if (!f.rect) return false;
  const [x, y] = [f.rect.x + f.rect.width / 2, f.rect.y + f.rect.height / 2];
  const { rect } = e;
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
};

/** A finding as the Accessibility pane lists it, with where it stands on the picture: its words are cleaned already. */
function findingShown(f: A11yFinding, unit: SizeUnit, size: Size | undefined) {
  return {
    id: f.id,
    type: f.type,
    rule: f.rule,
    message: f.message,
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
const namesOf = (scs: Iterable<string>) =>
  Object.fromEntries(
    [...new Set(scs)].flatMap((sc) => {
      const name = criterionRow(sc)?.name;
      return name ? [[sc, name]] : [];
    }),
  );

/** The point on the newest screen under a place on the picture, and the element there. */
function under(o: InspectPort, at: { x: number; y: number }) {
  const screen = o.latest();
  const size = screen && o.sizeOf(screen);
  if (!screen || !size) return undefined;
  const p = { x: Math.round(at.x * size.w), y: Math.round(at.y * size.h) };
  return { screen, size, p, e: elementUnder(screen.list, p) };
}

/** A check of an element, as a click that asserts writes it. */
function assertion(screen: Screen, e: ScreenElement): { step: FlowStep; aim: Aim } {
  const aim: Aim = { element: e, ...named(screen, e) };
  const at = attributesOf(screen.elements, e);
  // what it says is the check, unless its words are already what names it
  const says = e.role === 'textField' ? at.value : at.text;
  const check = aim.selector?.text === undefined && says ? { check: 'text', equals: says } : {};
  return { step: stepOf('assert', aim, check), aim };
}

/**
 * A window's own scans of each app, to compare with: never the device's last scan, which an agent's `check_screen`
 * compares with, as a screen audited here by itself would take an agent's fixed findings from it.
 */
function windowScans(o: InspectPort) {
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
      clean: (text) => o.clean(text),
    });
    const c = scan.compared;
    const gone = new Set(c && !('otherScreen' in c) ? [...c.fixed, ...c.gone] : []);
    a.r = r;
    a.elements = elements;
    a.scan = scan;
    a.was = last?.scan.issues.filter((f) => !f.variant && gone.has(f.id)) ?? [];
    const others = (kept.get(keep ?? '') ?? []).filter(
      (k) => k.n !== n || k.record.standard !== standard,
    );
    if (keep) kept.set(keep, [{ record, scan, n }, ...others].slice(0, KEPT_SCANS));
  };
}

/** The Accessibility pane's message: where its audit stands under `standard`, and what it found once done. */
function auditMessage(
  o: InspectPort,
  state: string,
  standard: Standard,
  a: Audit | undefined,
): Extract<ViewerOrder, { op: 'audit' }> {
  const { unit } = sizeUnitOf(o.device);
  const size = a && o.sizeOf(a.screen);
  const scan = a?.scan;
  const c = scan?.compared;
  const fixed = new Set(c && !('otherScreen' in c) ? c.fixed : []);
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
      // the head of the tool's own answer, so that the pane and an agent say the same words
      summary: scanSummary(scan, { unit })[0] ?? '',
      untested: scan.untested,
      names: namesOf([
        ...scan.issues.flatMap((f) => [...f.criteria, ...(f.advisory ?? [])]),
        ...scan.untested,
        ...was.flatMap((f) => f.criteria),
      ]),
      was,
    }),
    ...(scan?.truncated && { truncated: true }),
    ...(a?.why && { why: a.why }),
  };
}

/**
 * The scan the pane shows, whole, as `check_screen` with `dir` writes it, in `folder`: with its picture and crops only
 * while the screen is still the one checked, as those of another would mark the wrong places.
 */
async function saveScan(o: InspectPort, a: Audit | undefined, folder: string) {
  if (!a?.scan) {
    o.say('Nothing checked yet to save');
    return;
  }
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
  o.say('Saved to the Desktop');
}

/** The element under a person's pointer, by what a tool reads and what a tap there would write. No read of its own. */
export function windowInspector(o: InspectPort) {
  let audit: Audit | undefined;
  let last: { x: number; y: number } | undefined;
  let resting: NodeJS.Timeout | undefined;
  let auditing = false;
  let watching: NodeJS.Timeout | undefined;
  let settled: { hash: string; at: number } | undefined;
  let stated: string | undefined;
  let standard: Standard = STANDARDS[0];

  const contrastTypes = (): readonly string[] => o.device.platformScreen.contrastAudits;
  const reading = () => !!audit && !audit.scan && !audit.why;
  const judge = windowScans(o);

  /** What the Accessibility pane lists, each finding with where it stands on the picture; a state said once. */
  const tellAudit = (state: string, a?: Audit) => {
    if (!a && state === stated) return;
    stated = state;
    o.tell(auditMessage(o, state, standard, a));
  };

  /** One audit at a time, as it holds the device's queue: the pane's of every kind serves the pointer too. */
  const read = async (screen: Screen, all: boolean) => {
    const run: Audit = { screen, all };
    audit = run;
    if (all) tellAudit('reading');
    try {
      const types = all ? undefined : o.device.platformScreen.contrastAudits;
      const r = await o.device.audit({
        ...(types && { types: [...types] }),
        maxIssues: OBSERVED_MAX,
      });
      // the read the checks ran on, where the device gives it, else the screen as it settled
      judge(run, r, r.read ? elementsOf(r.read.tree, r.read.traversal) : screen.elements, standard);
    } catch (e) {
      run.why = (e as Error).message;
    }
    if (audit !== run) return;
    if (last) hover(last);
    if (auditing && all) tellAudit(run.why ? 'failed' : 'done', run);
  };

  const rested = () => {
    const screen = o.latest();
    if (screen && screen.hash !== audit?.screen.hash && !reading() && !o.recording())
      void read(screen, auditing);
  };

  /** An audit of the screen shown, where one may run: never during a recording, whose clicks a read would come after. */
  const check = (screen: Screen) => {
    if (o.recording()) tellAudit('recording');
    else if (!o.may()) tellAudit('held');
    else void read(screen, true);
  };

  /** A new screen is audited once it has stayed the same a while. */
  const look = () => {
    const screen = o.latest();
    if (!screen) return;
    if (screen.hash !== settled?.hash) {
      settled = { hash: screen.hash, at: Date.now() };
      return;
    }
    if (Date.now() - settled.at < SETTLED_MS || reading()) return;
    if (audit?.all && audit.screen.hash === screen.hash) return;
    check(screen);
  };

  const words = (screen: Screen, e: ScreenElement) => {
    if (o.recording()) return { contrast: [], contrastNote: NOT_WHILE_RECORDING };
    const read = audit?.screen.hash === screen.hash ? audit : undefined;
    // the findings, not what the device measured: a text the rules pass is no issue here either
    return {
      contrast:
        read?.scan?.issues
          .filter((f) => contrastTypes().includes(f.type) && isOf(f, e))
          .map((f) => f.message) ?? [],
      ...(!read?.scan && { contrastNote: read?.why ?? 'Reading contrast' }),
    };
  };

  function hover(at: { x: number; y: number }) {
    last = at;
    clearTimeout(resting);
    resting = setTimeout(rested, REST_MS);
    resting.unref();
    const u = under(o, at);
    if (!u) return;
    const { screen, size, p, e } = u;
    const tap = stepLine(stepOf('tap', aimAt(screen, p, size)));
    if (!e) {
      o.tell({ op: 'element', tap });
      return;
    }
    const { selector } = named(screen, e);
    o.tell({
      op: 'element',
      role: e.role,
      label: e.label,
      ref: e.ref,
      ...(e.id && { id: e.id }),
      selector: selectorLine(selector),
      tap,
      rect: {
        x: e.rect.x / size.w,
        y: e.rect.y / size.h,
        w: e.rect.width / size.w,
        h: e.rect.height / size.h,
      },
      ...words(screen, e),
    });
  }

  return {
    /** The pointer moved over the picture. */
    hover,

    /** The Accessibility pane shows, or not: while it does, each screen that settles is audited. */
    audits(on: boolean) {
      auditing = on;
      clearInterval(watching);
      watching = undefined;
      stated = undefined;
      if (!on) return;
      watching = setInterval(look, REST_MS);
      watching.unref();
      const shown = audit?.all && !reading() && audit.screen.hash === o.latest()?.hash;
      if (shown) tellAudit(audit?.why ? 'failed' : 'done', audit);
      else tellAudit(reading() && audit?.all ? 'reading' : 'waiting');
    },

    /** The Accessibility pane's own controls, Check Again, a standard and Export; false: another's. */
    control(m: WindowControl): boolean {
      if (m.op !== 'control') return false;
      const a = audit;
      if (m.name === 'auditAgain') {
        const screen = o.latest();
        if (screen && !reading()) check(screen);
      } else if (m.name === 'auditStandard') {
        // what the pane shows is judged again under it, with no new audit of the device
        if (!(STANDARDS as readonly string[]).includes(m.standard)) return true;
        standard = m.standard as Standard;
        if (!a?.all || !a.r || !a.elements) return true;
        judge(a, a.r, a.elements, standard);
        if (auditing) tellAudit('done', a);
      } else if (m.name === 'auditExport') {
        const folder = join(
          homedir(),
          'Desktop',
          `${fileName(o.device, o.hardware)} ${stamp()} accessibility`,
        );
        void saveScan(o, a?.all ? a : undefined, folder).catch((e: unknown) =>
          o.say(e instanceof Error ? e.message : String(e)),
        );
      } else return false;
      return true;
    },

    /** The window closed. */
    end: () => {
      clearTimeout(resting);
      clearInterval(watching);
    },

    /** A click that is no touch: it copies what names an element, or checks it. */
    pick(m: ViewerSaid<'pick'>) {
      const u = under(o, { x: m.x, y: m.y });
      if (!u?.e) {
        o.say('Nothing is named there');
        return;
      }
      if (m.as === 'copy') {
        const text = selectorLine(named(u.screen, u.e).selector);
        o.tell({ op: 'copyText', text });
        o.say(`Copied ${text}`);
        return;
      }
      const { step, aim } = assertion(u.screen, u.e);
      o.say(o.assert(step, aim) ? `Added ${stepLine(step)}` : 'Start a recording first');
    },
  };
}
