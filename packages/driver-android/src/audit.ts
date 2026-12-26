import {
  DeviceError,
  type AuditIssue,
  type Observed,
  type AuditResult,
  type AuditType,
  type Hello,
  type Rendering,
  type ResultOf,
  type TextClip,
  type Tree,
} from '@appdyno/protocol';
import {
  boundText,
  coversOf,
  elementsOf,
  familyOf,
  issueOf,
  must,
  pictureOf,
  screenContrast,
  type Declared,
  type NotMeasured,
  type Picture,
  type UiElement,
} from '@appdyno/core';

/**
 * Android's accessibility checks, computed on the host from the agent's tree, a screenshot and the
 * characters each text node does not show (`a11y.read`). iOS has the platform's own audit (the runner's
 * `audit`); these checks are named after its types where they check the same thing.
 */

/** What is observed, for the host's rules to judge: a target under Android's own 48 dp. Contrast is core's reader's. */
const TARGET_DP = 48;
/** A window drawn above an element's own over more than this share of it covers it: a bar, the keyboard, a dialog. */
const COVERED = 0.1;
const ACCESSIBILITY_OVERLAY = 4;

const IMAGE = /(ImageView|ImageButton)$/;
type Rect = NonNullable<UiElement['rect']>;

/** The types these checks report: the rest of the audit's are the iOS platform's alone. */
const CHECKED = [
  'hitRegion',
  'sufficientElementDescription',
  'contrast',
  'imageContrast',
  'textClipped',
  'duplicateLabel',
] as const satisfies readonly AuditType[];
type Checked = (typeof CHECKED)[number];

/** `TypedValue.COMPLEX_UNIT_SP`: a size the text scale scales. */
const SP = 2;
const opaque = (c: number | undefined) => c !== undefined && c >>> 24 === 255;
/** The text scale a device reads at its default: `default` where never set. */
const atDefault = (v: string) => v === 'default' || Number(v) === 1;

/**
 * What the app declared of each element, by the agent's rendering info: its text's size in dp (an sp size only at the
 * default text scale, where sp is dp: Android 14 scales sp unevenly), and its colours where they are what is drawn,
 * its text and its own background opaque and every view from it to the window's root fully opaque. A background only
 * an ancestor gives is the picture's to read: one of more than one colour is given as none, so the nearest given may
 * not be what is under the text.
 */
export function declaredOf(
  els: readonly UiElement[],
  rendering: readonly Rendering[] | undefined,
  o: { scale: number; textScale?: string },
) {
  const byNode = new Map((rendering ?? []).map((r) => [r.n, r]));
  const row = (i: number) => byNode.get(Number(els[i]?.ref?.slice(1)));
  const shownWhole = (i: number) => {
    for (let at: number | undefined = i; at !== undefined; at = els[at]?.parent)
      if (row(at)?.alpha !== 1) return false;
    return true;
  };
  return (i: number): Declared | undefined => {
    const r = row(i);
    // a size of no unit may be scaled by anything: it is no size delivered
    const sized =
      r?.px !== undefined &&
      r.unit !== undefined &&
      (r.unit !== SP || (o.textScale !== undefined && atDefault(o.textScale)));
    const colours = !!r && opaque(r.text) && opaque(r.bg) && shownWhole(i);
    if (!r || (!sized && !colours)) return undefined;
    return {
      ...(sized && r.px !== undefined && { textPt: r.px / o.scale }),
      ...(colours && { text: r.text, bg: r.bg, colours: 'declared' as const }),
    };
  };
}

/** Contrast is asked for: of text or of icons, or every type. */
const contrastAsked = (types: readonly AuditType[] | undefined) =>
  !types || types.some((t) => t === 'contrast' || t === 'imageContrast');

/** A type asked for that nothing here checks is said, as iOS says its own: no issue of it found would read as none there. */
export function refuseUnchecked(types: readonly AuditType[] | undefined) {
  const lacking = types?.find((t) => !(CHECKED as readonly AuditType[]).includes(t));
  if (lacking)
    throw new DeviceError('UNSUPPORTED', `the Android accessibility checks have no ${lacking}`);
}

/**
 * The Android checks of one screen. `scale`: px per dp (density dpi / 160). `clips`: `a11y.read`'s
 * hidden characters per tree node. Elements cut by the window or by a scrolling container's edge are not
 * measured (a list item scrolled half away is not small, its text not clipped), nor is the contrast of one
 * covered by a window above or a view drawn over it: each is counted.
 */
export function auditAndroid(
  tree: Tree,
  pic: Picture | null,
  o: {
    scale: number;
    clips?: TextClip[];
    /** The agent's rendering info, and the text scale read where an sp size needs it. */
    rendering?: Rendering[];
    textScale?: string;
    types?: AuditType[];
    maxIssues?: number;
    startedAt?: number;
  },
): AuditResult {
  refuseUnchecked(o.types);
  const els = elementsOf(tree);
  const byRef = new Map(els.map((e, i) => [e.ref, i] as const));
  const { ancestors, descendants } = familyOf(els);
  const win = els.find((e) => e.parent === undefined && e.rect?.x === 0 && e.rect.y === 0)?.rect;
  const el = (i: number) => must(els[i], 'an element');
  const shown = (e: UiElement): e is UiElement & { rect: Rect } =>
    e.visible !== false && !!e.rect && e.rect.width > 0 && e.rect.height > 0;
  const own = (e: UiElement) => (e.label || e.text || '').trim();
  const spoken = (i: number) =>
    [own(el(i)), ...descendants(i).map((d) => own(el(d)))].filter(Boolean).join(' ');
  const touches = (r: Rect, a: Rect) =>
    Math.abs(r.x - a.x) <= 1 ||
    Math.abs(r.y - a.y) <= 1 ||
    Math.abs(r.x + r.width - a.x - a.width) <= 1 ||
    Math.abs(r.y + r.height - a.y - a.height) <= 1;
  /** At the window's edge or a scrolling container's: possibly cut there. */
  const cut = (i: number) => {
    const r = must(el(i).rect, 'a rect');
    return (
      (!!win && touches(r, win)) ||
      ancestors(i).some((a) => {
        const { scrollable, rect } = el(a);
        return scrollable && rect && touches(r, rect);
      })
    );
  };
  const dp = (px: number) => px / o.scale;
  /** Under a window drawn above its own over more than a tenth of it, by the tree's layers. */
  const underWindow = (i: number) => {
    const r = must(el(i).rect, 'a rect');
    const home = tree.windows[tree.nodes[Number(el(i).ref?.slice(1))]?.w ?? -1];
    const over = ([l, t, right, b]: number[]) =>
      Math.max(0, Math.min(r.x + r.width, right ?? 0) - Math.max(r.x, l ?? 0)) *
      Math.max(0, Math.min(r.y + r.height, b ?? 0) - Math.max(r.y, t ?? 0));
    return (
      !!home &&
      tree.windows.some(
        (w) =>
          w.layer > home.layer &&
          w.type !== ACCESSIBILITY_OVERLAY &&
          over(w.b) > COVERED * r.width * r.height,
      )
    );
  };

  const issues: AuditIssue[] = [];
  const add = (i: number, type: Checked, rule: string, message: string, measured?: Observed) =>
    issues.push(issueOf(el(i), type, rule, message, measured));

  const clickable = (e: UiElement) => !!e.clickable;
  els.forEach((e, i) => {
    if (!shown(e) || e.notImportant) return;
    const r = e.rect;
    const parent = e.parent !== undefined ? els[e.parent] : undefined;
    const twin =
      !!parent &&
      clickable(parent) &&
      parent.rect?.x === r.x &&
      parent.rect.y === r.y &&
      parent.rect.width === r.width &&
      parent.rect.height === r.height;
    const image = IMAGE.test(e.type);

    // touch target
    if (clickable(e) && !twin && Math.min(dp(r.width), dp(r.height)) < TARGET_DP && !cut(i))
      add(i, 'hitRegion', 'target-size', 'touch target', {
        kind: 'target',
        width: dp(r.width),
        height: dp(r.height),
        unit: 'dp',
        hit: 'view-bounds',
      });

    // a name a screen reader can say
    const actionable = clickable(e) || e.editable || (image && e.focusable);
    if (actionable && !twin && !spoken(i) && !(e.editable && e.placeholder))
      add(
        i,
        'sufficientElementDescription',
        e.editable ? 'field-label' : 'name',
        e.editable
          ? 'text field without a label or hint'
          : image
            ? 'image control without a content description'
            : 'clickable element without any text or content description',
      );
  });

  // each text's and icon's colours against what is around them
  let notMeasured: NotMeasured = [];
  if (pic && contrastAsked(o.types)) {
    const { sure } = coversOf(els, win);
    const seen = screenContrast(els, pic, {
      px: 1,
      scale: o.scale,
      icons: true,
      declared: declaredOf(els, o.rendering, o),
      skip: (i) => (cut(i) ? 'cut' : underWindow(i) || sure.has(i) ? 'covered' : undefined),
    });
    issues.push(...seen.issues);
    notMeasured = seen.notMeasured;
  }

  // text the screen does not show whole (cut by its frame or ellipsized)
  for (const c of o.clips ?? []) {
    const i = byRef.get(`n${c.n}`);
    if (i === undefined || c.hidden === 0 || !shown(el(i)) || cut(i)) continue;
    add(i, 'textClipped', 'text-clipped', `${c.hidden} of ${c.chars} characters are not shown`, {
      kind: 'clip',
      chars: c.chars,
      hidden: c.hidden,
    });
  }

  // controls a screen reader announces alike (the outermost of nested clickables)
  const groups = new Map<string, number[]>();
  els.forEach((e, i) => {
    if (!shown(e) || !clickable(e) || e.notImportant || ancestors(i).some((a) => clickable(el(a))))
      return;
    const name = spoken(i).toLocaleLowerCase();
    if (name) groups.set(name, [...(groups.get(name) ?? []), i]);
  });
  for (const [name, list] of groups)
    if (list.length > 1)
      add(
        must(list[0], 'a control'),
        'duplicateLabel',
        'duplicate-name',
        `${list.length} controls are read as "${name}"`,
      );

  const { types } = o;
  const asked = types ? issues.filter((i) => types.includes(i.type)) : issues;
  const max = o.maxIssues ?? 50;
  return {
    engine: 'rules',
    issues: asked.slice(0, max),
    truncated: asked.length > max,
    elapsedMs: o.startedAt === undefined ? 0 : Date.now() - o.startedAt,
    ...(notMeasured.length && { notMeasured }),
  };
}

/**
 * What an audit reads of the device, in this order: its hello, the agent's `a11y.read` and a PNG screenshot; the text
 * scale (`font_scale`, `default` where never set) only where a text's frame could bound its size.
 */
export type AuditReads = {
  open(): Promise<Hello>;
  read(): Promise<ResultOf<'a11y.read'>>;
  screenshot(): Promise<{ data: Buffer }>;
  textScale(): Promise<string>;
};

/**
 * The screen's accessibility issues (docs/reference/protocol.md "Accessibility audit"): the host's checks of a
 * tree read, a PNG screenshot and the characters each text does not show.
 */
export async function auditScreen(
  device: AuditReads,
  opts: { types?: AuditType[]; maxIssues?: number },
): Promise<AuditResult> {
  refuseUnchecked(opts.types);
  const startedAt = Date.now();
  const hello = await device.open();
  const { tree, clips, traversal, rendering } = await device.read();
  const shot = await device.screenshot();
  const pic = pictureOf(shot.data);
  // contrast is read from the picture: none to read is no contrast found
  if (!pic && contrastAsked(opts.types))
    throw new DeviceError(
      'INTERNAL',
      'the screenshot could not be decoded, so contrast could not be checked',
      'audit again, or name the types without contrast and imageContrast',
    );
  let scaleRead: Promise<string> | undefined;
  const textScale = () => (scaleRead ??= device.textScale());
  const sp = rendering?.some((x) => x.unit === SP && x.px !== undefined);
  const r = auditAndroid(tree, pic, {
    scale: hello.screen.density / 160,
    clips,
    ...(rendering && { rendering }),
    ...(sp && { textScale: await textScale() }),
    ...(opts.types && { types: opts.types }),
    ...(opts.maxIssues && { maxIssues: opts.maxIssues }),
    startedAt,
  });
  // text drawn under its delivered size: a frame bounds none
  await boundText(r.issues, async () => {
    const v = await textScale();
    return !atDefault(v) && Number(v) < 1;
  });
  return { ...r, read: { tree, traversal } };
}
