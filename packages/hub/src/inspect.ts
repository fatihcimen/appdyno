import {
  attributesOf,
  elementsOf,
  type Device,
  type Screen,
  type ScreenElement,
  type ViewerSaid,
  type ViewerOrder,
  type WindowControl,
} from '@appdyno/core';
import { elementUnder, type FlowStep, selectorLine, stepLine } from '@appdyno/flows';
import { STANDARDS, type A11yFinding, type Standard } from '@appdyno/protocol';
import { type Aim, aimAt, named, type Policy, type Size, stepOf } from '@appdyno/ops';
import { toastOf } from './controls.js';
import {
  auditMessage,
  baselinePreview,
  type Audit,
  namesOf,
  saveScan,
  windowScans,
} from './inspect-audit.js';
import { baselineFor, chooseBaseline } from './window-baseline.js';

/** What the inspector needs of its window. */
export type InspectPort = {
  device: Pick<
    Device,
    'audit' | 'platformScreen' | 'serial' | 'platform' | 'virtual' | 'hello' | 'screenshot'
  >;
  /** How the window's files are named: the device, then the time. */
  fileName(): string;
  latest(): Screen | undefined;
  /** When the read `latest` is from began. */
  latestAt(): number;
  /** An audit may have moved the screen, so the newest read is asked for: `latest` may be from before it. */
  moved(): void;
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
  /** What may show of a message, as a test account's secret may not, and what a baseline file is read through. */
  policy: Policy;
};

/** What a device is asked for, as `check_screen` asks: observations the rules may pass, more than the findings. */
const OBSERVED_MAX = 200;
/** An audit waits for the pointer to rest: one for each screen passed over would be seconds of nothing. */
const REST_MS = 300;
/** How long a screen stays the same before the Accessibility pane audits it: one still moving is audited for nothing. */
const SETTLED_MS = 1_000;
/** How long a screen may keep changing before the pane says so: a clock or a film on it, and it is never still. */
const MOVING_MS = 5_000;
const NOT_WHILE_RECORDING = 'Not read while recording';

/** A finding is of the element that holds its middle: an audit names a label inside a button. */
const isOf = (f: A11yFinding, e: ScreenElement) => {
  if (!f.rect) return false;
  const [x, y] = [f.rect.x + f.rect.width / 2, f.rect.y + f.rect.height / 2];
  const { rect } = e;
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
};

/**
 * A finding as the pointer says it: what the Accessibility pane titles its row, the criteria in WCAG's words, then the
 * measure, as the measure alone does not say what it falls short of. Joined by ` · `, which the Mac app's Turkish says
 * a part at a time.
 */
function pointerWords(f: A11yFinding) {
  const names = namesOf(f.criteria);
  const title = f.criteria.length
    ? f.criteria.map((sc) => (names[sc] ? `${sc} ${names[sc]}` : sc))
    : [f.guidance ?? f.rule];
  return [...title, f.message].join(' · ');
}

/** The point on the newest screen under a place on the picture, and the element there. */
function under(o: InspectPort, at: { x: number; y: number }) {
  const screen = o.latest();
  const size = screen && o.sizeOf(screen);
  if (!screen || !size) return undefined;
  const p = { x: Math.round(at.x * size.w), y: Math.round(at.y * size.h) };
  return { screen, size, p, e: elementUnder(screen.list, p) };
}
type Under = NonNullable<ReturnType<typeof under>>;

/** A check of an element, as a click that asserts writes it. */
function assertion(screen: Screen, e: ScreenElement): { step: FlowStep; aim: Aim } {
  const aim: Aim = { element: e, ...named(screen, e) };
  const at = attributesOf(screen.elements, e);
  // what it says is the check, unless its words are already what names it
  const says = e.role === 'textField' ? at.value : at.text;
  const check = aim.selector?.text === undefined && says ? { check: 'text', equals: says } : {};
  return { step: stepOf('assert', aim, check), aim };
}

/** What the last audit found of an element's contrast, where it was of this screen. */
function contrastOf(o: InspectPort, audit: Audit | undefined, screen: Screen, e: ScreenElement) {
  if (o.recording()) return { contrast: [], contrastNote: NOT_WHILE_RECORDING };
  const read = audit?.screen.hash === screen.hash ? audit : undefined;
  const types: readonly string[] = o.device.platformScreen.contrastAudits;
  // the findings, not what the device measured: a text the rules pass is no issue here either
  const found = read?.scan?.issues.filter((f) => types.includes(f.type) && isOf(f, e)) ?? [];
  return {
    contrast: found.map(pointerWords),
    ...(!read?.scan && { contrastNote: read?.why ?? 'Reading contrast' }),
  };
}

/** What the window is told of a point: the step a tap there writes, and the element it is on, where there is one. */
function elementOrder(o: InspectPort, audit: Audit | undefined, u: Under): ViewerOrder {
  const { screen, size, p, e } = u;
  const tap = stepLine(stepOf('tap', aimAt(screen, p, size)));
  if (!e) return { op: 'element', tap };
  return {
    op: 'element',
    role: e.role,
    label: e.label,
    ref: e.ref,
    ...(e.id && { id: e.id }),
    selector: selectorLine(named(screen, e).selector),
    tap,
    rect: {
      x: e.rect.x / size.w,
      y: e.rect.y / size.h,
      w: e.rect.width / size.w,
      h: e.rect.height / size.h,
    },
    ...contrastOf(o, audit, screen, e),
  };
}

/** The element under a person's pointer, by what a tool reads and what a tap there would write. No read of its own. */
export function windowInspector(o: InspectPort) {
  let audit: Audit | undefined;
  let last: { x: number; y: number } | undefined;
  /** The screen what is under the pointer was last told of. */
  let toldOf: string | undefined;
  let resting: NodeJS.Timeout | undefined;
  let auditing = false;
  let watching: NodeJS.Timeout | undefined;
  let settled: { hash: string; at: number } | undefined;
  /** Since when no screen has stayed the same long enough to be audited. */
  let moving: number | undefined;
  let stated: string | undefined;
  let standard: Standard = STANDARDS[0];
  let held = false;

  const reading = () => !!audit && !audit.scan && !audit.why;
  const judge = windowScans(o);
  const clicks = windowPicks(o);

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
    moving = undefined;
    if (all) tellAudit('reading');
    try {
      const types = all ? undefined : o.device.platformScreen.contrastAudits;
      const r = await o.device.audit({
        ...(types && { types: [...types] }),
        maxIssues: OBSERVED_MAX,
      });
      // the screen the checks ran on: Apple's audit moves some apps' layout, a change it must not audit again
      if (r.read) run.screen = { ...screen, hash: r.read.tree.hash };
      judge(run, r, r.read ? elementsOf(r.read.tree, r.read.traversal) : screen.elements, standard);
    } catch (e) {
      run.why = (e as Error).message;
    }
    run.at = Date.now();
    // and that newest read must stand a while of its own before it counts as a new screen to audit
    settled = undefined;
    o.moved();
    if (audit !== run) return;
    if (last) hover(last);
    if (auditing && all) tellAudit(run.why ? 'failed' : 'done', run);
  };

  const rested = () => {
    const screen = o.latest();
    if (screen && screen.hash !== audit?.screen.hash && !reading() && !o.recording() && !held)
      void read(screen, auditing);
  };

  /** An audit of the screen shown, where one may run: never during a recording, whose clicks a read would come after. */
  const check = (screen: Screen) => {
    if (held) return;
    if (o.recording()) tellAudit('recording');
    else if (!o.may()) tellAudit('held');
    else void read(screen, true);
  };

  /** A new screen is audited once it has stayed the same a while. */
  const look = () => {
    const screen = o.latest();
    if (!screen) return;
    const now = Date.now();
    if (screen.hash !== settled?.hash) {
      settled = { hash: screen.hash, at: now };
      moving ??= now;
      if (now - moving >= MOVING_MS && !reading() && !o.recording() && !held) tellAudit('moving');
      return;
    }
    if (now - settled.at < SETTLED_MS || reading()) return;
    moving = undefined;
    if (audit?.all && audit.screen.hash === screen.hash) {
      // it came back to the screen checked: what was found there is of the screen shown again
      if (stated === 'moving') tellAudit(audit.why ? 'failed' : 'done', audit);
      return;
    }
    check(screen);
  };

  function hover(at: { x: number; y: number }) {
    last = at;
    clearTimeout(resting);
    resting = setTimeout(rested, REST_MS);
    resting.unref();
    const u = under(o, at);
    if (!u) return;
    toldOf = u.screen.hash;
    o.tell(elementOrder(o, audit, u));
  }

  return {
    /** The pointer moved over the picture. */
    hover,

    /** The window shows what is under the pointer, or no longer: a pointer it hid is told of no more. */
    pointing(on: boolean) {
      clicks.asking();
      if (!on) last = toldOf = undefined;
    },

    /**
     * The screen was read: what is under the pointer is told anew where the screen changed under it, as a click does;
     * `whatever`: as a recording starts or stops, which changes what may be read of it.
     */
    again(whatever = false) {
      const screen = o.latest();
      clicks.read();
      if (last && screen && (whatever || screen.hash !== toldOf)) hover(last);
    },

    /** The Accessibility pane shows, or not: while it does, each screen that settles is audited. */
    audits(on: boolean) {
      auditing = on;
      clearInterval(watching);
      watching = undefined;
      stated = moving = undefined;
      if (!on) return;
      watching = setInterval(look, REST_MS);
      watching.unref();
      const shown = audit?.all && !reading() && audit.screen.hash === o.latest()?.hash;
      if (shown) tellAudit(audit?.why ? 'failed' : 'done', audit);
      else tellAudit(reading() && audit?.all ? 'reading' : 'waiting');
    },

    /** The Accessibility pane's own controls, Check Again, a standard, a baseline file and Export; false: another's. */
    control(m: WindowControl): boolean {
      if (m.op !== 'control') return false;
      const a = audit;
      // what the pane shows is judged again, with no new audit of the device
      const again = () => {
        if (!a?.all || !a.r || !a.elements) return;
        judge(a, a.r, a.elements, standard);
        if (auditing) tellAudit('done', a);
      };
      if (m.name === 'auditAgain') {
        const screen = o.latest();
        if (screen && !reading()) check(screen);
      } else if (m.name === 'auditStandard') {
        if (!(STANDARDS as readonly string[]).includes(m.standard)) return true;
        standard = m.standard as Standard;
        again();
      } else if (m.name === 'auditBaseline') {
        // the app of the check shown: the pane offers the choice only once there is one
        const app = a?.screen.foreground;
        if (!app || !m.file.endsWith('.json')) return true;
        chooseBaseline(app, m.file);
        again();
      } else if (m.name === 'auditBaselinePreview') {
        o.tell({ op: 'answer', name: 'accessibility', baselinePreview: baselinePreview(o, a) });
      } else if (m.name === 'auditExport') {
        void saveScan(o, a?.all ? a : undefined);
      } else return false;
      return true;
    },

    /** A check with settings runs, or no longer: the screens it makes are its own, audited by it. */
    hold: (on: boolean) => {
      held = on;
    },

    /** The baseline file chosen for the app of the check shown, as the pane names it. */
    baselineShown: () => baselineFor((audit?.screen ?? o.latest())?.foreground),

    /** The window closed. */
    end: () => {
      clearTimeout(resting);
      clearInterval(watching);
    },

    /** A click that is no touch: it copies what names an element, or checks it. */
    pick: (m: ViewerSaid<'pick'>) => clicks.pick(m),
  };
}

/**
 * The clicks that are no touch, each answered from the screen a person sees: one that comes before a screen was read
 * since they asked what is under the pointer waits for it, as the screen kept from before is not the one clicked.
 */
function windowPicks(o: InspectPort) {
  let since = 0;
  let waiting: ViewerSaid<'pick'> | undefined;
  return {
    /** A person asks what is under the pointer, or no longer: a click not answered yet is let go. */
    asking() {
      since = Date.now();
      waiting = undefined;
    },
    /** The screen was read. */
    read() {
      const m = waiting;
      waiting = undefined;
      if (m) pick(o, m);
    },
    pick(m: ViewerSaid<'pick'>) {
      if (o.latest() && o.latestAt() >= since) {
        pick(o, m);
        return;
      }
      waiting = m;
      o.moved();
    },
  };
}

/**
 * A click that is no touch: it copies what names an element, or checks it. What it came to is a toast; a click that
 * asks for a recording first is told so as a refusal is, in the capsule.
 */
function pick(o: InspectPort, m: ViewerSaid<'pick'>) {
  const u = under(o, { x: m.x, y: m.y });
  if (!u?.e) {
    o.tell(toastOf('Nothing is named there'));
    return;
  }
  if (m.as === 'copy') {
    const text = selectorLine(named(u.screen, u.e).selector);
    o.tell({ op: 'copyText', text, picked: true });
    o.tell(toastOf(`Copied ${text}`));
    return;
  }
  const { step, aim } = assertion(u.screen, u.e);
  if (o.assert(step, aim)) o.tell(toastOf(`Added ${stepLine(step)}`));
  else o.say('Start a recording first');
}
