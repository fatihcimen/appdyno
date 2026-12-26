import { DeviceError } from '@appdyno/protocol';
import { JdwpError } from './jdwp.js';
import type { FieldReader } from './jdwp-fields.js';
import type { Value } from './jdwp-wire.js';

/** One view on the way to the one read, as the dump has it: its class, which child of its parent, its box there. */
export type Step = {
  class: string;
  child: number;
  left: number;
  top: number;
  width: number;
  height: number;
};

/** What places a view, as its app holds it: plain data, read once, which `placementLines` says. */
export type Placement = {
  /** The parent's classes, its own first, then what it extends; none for a window's root. */
  parent: string[];
  /** What of the parent places its children: a LinearLayout's orientation, gravity and weight sum. */
  layout: Record<string, number>;
  /** The classes of the view's layout parameters, their own first. */
  params: string[];
  /** Their fields by name: numbers, a ratio's text, a RelativeLayout's rules. */
  values: Record<string, number | string | number[]>;
  /** Left, top, right, bottom, in pixels. */
  padding: number[];
  density: number;
  /** The other children of a ConstraintLayout, where the view is anchored to one: each one's id and anchors. */
  siblings?: { id: number; values: Record<string, number> }[];
  id: number;
};

const VIEW = 'android.view.View';
const GROUP = 'android.view.ViewGroup';
const LINEAR = 'android.widget.LinearLayout';
export const CONSTRAINT = 'androidx.constraintlayout.widget.ConstraintLayout$LayoutParams';

/** A ConstraintLayout's anchors: the view's side, then the target's. */
export const ANCHORS = [
  ['startToStart', 'start', 'start'],
  ['startToEnd', 'start', 'end'],
  ['endToStart', 'end', 'start'],
  ['endToEnd', 'end', 'end'],
  ['leftToLeft', 'left', 'left'],
  ['leftToRight', 'left', 'right'],
  ['rightToLeft', 'right', 'left'],
  ['rightToRight', 'right', 'right'],
  ['topToTop', 'top', 'top'],
  ['topToBottom', 'top', 'bottom'],
  ['bottomToTop', 'bottom', 'top'],
  ['bottomToBottom', 'bottom', 'bottom'],
  ['baselineToBaseline', 'baseline', 'baseline'],
  ['baselineToTop', 'baseline', 'top'],
  ['baselineToBottom', 'baseline', 'bottom'],
] as const;
/** What a chain is told by: the anchors to a sibling's other side, its style and weight. */
const CHAINS = ['horizontalChainStyle', 'verticalChainStyle', 'horizontalWeight', 'verticalWeight'];

/** The fields each class of layout parameters declares that place a view, by the class. */
const PARAMS: Record<string, readonly string[]> = {
  'android.view.ViewGroup$LayoutParams': ['width', 'height'],
  'android.view.ViewGroup$MarginLayoutParams': [
    ...['leftMargin', 'topMargin', 'rightMargin', 'bottomMargin', 'startMargin', 'endMargin'],
    'mMarginFlags',
  ],
  'android.widget.LinearLayout$LayoutParams': ['weight', 'gravity'],
  'android.widget.FrameLayout$LayoutParams': ['gravity'],
  'android.widget.RelativeLayout$LayoutParams': ['mInitialRules', 'mRules'],
  [CONSTRAINT]: [
    ...ANCHORS.map((a) => a[0]),
    ...CHAINS,
    ...['horizontalBias', 'verticalBias', 'dimensionRatio'],
    ...['matchConstraintDefaultWidth', 'matchConstraintDefaultHeight'],
    ...['matchConstraintPercentWidth', 'matchConstraintPercentHeight'],
  ],
};

/** The platform's classes a read goes through on its way to a view and its density. */
const PLATFORM = [
  'android.view.WindowManagerGlobal',
  'java.util.ArrayList',
  'android.view.ViewRootImpl',
  'android.view.WindowManager$LayoutParams',
  'android.content.res.Resources',
  'android.content.res.ResourcesImpl',
  'android.util.DisplayMetrics',
];

export const stale = () =>
  new DeviceError(
    'STALE',
    'the views changed as their layout parameters were read',
    'read the views again, then ask again',
  );

const num = (v: Value) => (typeof v === 'number' ? v : 0);
const ref = (v: Value) => (typeof v === 'bigint' ? v : 0n);

/** The root views of the app's windows whose title is `title`, as an activity's window is titled by its component. */
async function rootsOf(f: FieldReader, title: string) {
  const { sDefaultWindowManager: global } = await f.read(
    undefined,
    'android.view.WindowManagerGlobal',
    ['sDefaultWindowManager'],
  );
  const { mRoots } = await f.read(ref(global), 'android.view.WindowManagerGlobal', ['mRoots']);
  const list = await f.read(ref(mRoots), 'java.util.ArrayList', ['elementData', 'size']);
  const roots = await f.elements(ref(list.elementData), 0, num(list.size));
  const titled = await Promise.all(
    roots.map(async (r) => {
      const v = await f.read(ref(r), 'android.view.ViewRootImpl', [
        ...['mView', 'mWindowAttributes', 'mAppVisible', 'mStopped'],
      ]);
      const a = await f.read(ref(v.mWindowAttributes), 'android.view.WindowManager$LayoutParams', [
        'mTitle',
      ]);
      // a title that is no plain string is no activity's
      const shown = v.mAppVisible !== 0 && v.mStopped !== 1;
      return { view: ref(v.mView), shown, title: await f.text(a.mTitle).catch(() => undefined) };
    }),
  );
  // an activity started again over itself keeps its earlier windows, stopped behind it
  const mine = titled.filter((r) => r.view && r.title === title);
  return [...mine.filter((r) => r.shown), ...mine.filter((r) => !r.shown)].map((r) => r.view);
}

/** The view `path` names under `root`, and its parent, where each step is as the dump said; none where one is not. */
async function follow(f: FieldReader, root: bigint, path: Step[]) {
  let view = root;
  let parent = 0n;
  // each view is checked before the walk reads below it: a group's fields are asked of a group alone
  for (const [i, step] of path.entries()) {
    if (i > 0) {
      const g = await f.read(view, GROUP, ['mChildren', 'mChildrenCount']);
      if (step.child >= num(g.mChildrenCount)) return undefined;
      const [kid] = await f.elements(ref(g.mChildren), step.child, 1);
      parent = view;
      view = ref(kid);
    }
    if (!(await isAsDumped(f, view, step, i === 0))) return undefined;
  }
  return { view, parent };
}

/** Whether a view is of the class and box the dump gave it; a window's root by its size alone. */
async function isAsDumped(f: FieldReader, view: bigint, step: Step, root: boolean) {
  const [own, box] = await Promise.all([
    f.classOf(view),
    f.read(view, VIEW, ['mLeft', 'mTop', 'mRight', 'mBottom']),
  ]);
  const [l, t, r, b] = [num(box.mLeft), num(box.mTop), num(box.mRight), num(box.mBottom)];
  const placed = root || (l === step.left && t === step.top);
  return own === step.class && placed && r - l === step.width && b - t === step.height;
}

/** The density the app's resources give its views, which a dp is so many pixels of. */
async function densityOf(f: FieldReader, resources: Value) {
  const { mResourcesImpl } = await f.read(ref(resources), 'android.content.res.Resources', [
    'mResourcesImpl',
  ]);
  const { mMetrics } = await f.read(ref(mResourcesImpl), 'android.content.res.ResourcesImpl', [
    'mMetrics',
  ]);
  const { density } = await f.read(ref(mMetrics), 'android.util.DisplayMetrics', ['density']);
  if (!num(density))
    throw new DeviceError(
      'UNSUPPORTED',
      "this Android keeps its views' density where this read does not look",
    );
  return num(density);
}

/** The fields of a view's layout parameters `params` names, by each class of theirs that declares some. */
async function valuesOf(f: FieldReader, lp: bigint, params: string[]) {
  const values: Placement['values'] = {};
  const read = await Promise.all(
    params.map((c): Promise<Partial<Record<string, Value>>> =>
      PARAMS[c] ? f.read(lp, c, PARAMS[c]) : Promise.resolve({}),
    ),
  );
  for (const [name, v] of read.flatMap((r) => Object.entries(r))) {
    if (typeof v === 'number') values[name] = v;
    else if (name === 'dimensionRatio') {
      const text = await f.text(v);
      if (text) values[name] = text;
    } else if (name === 'mInitialRules' || name === 'mRules')
      values[name] = (await f.elements(ref(v), 0, 22)).map(num);
  }
  return values;
}

/** Whether a view is anchored to a sibling's other side, which is how a chain of them is made. */
export const toSibling = (v: Placement['values']) =>
  ['startToEnd', 'endToStart', 'leftToRight', 'rightToLeft', 'topToBottom', 'bottomToTop'].some(
    (k) => num(v[k] as Value) > 0,
  );

/** Each child of a ConstraintLayout, by its id, with what tells a chain. */
async function siblingsOf(f: FieldReader, parent: bigint) {
  const g = await f.read(parent, GROUP, ['mChildren', 'mChildrenCount']);
  const kids = await f.elements(ref(g.mChildren), 0, num(g.mChildrenCount));
  return Promise.all(
    kids.map(async (k) => {
      const v = await f.read(ref(k), VIEW, ['mID', 'mLayoutParams']);
      const lp = ref(v.mLayoutParams);
      const linked = (await f.classes(lp)).includes(CONSTRAINT)
        ? await f.read(lp, CONSTRAINT, [...ANCHORS.map((a) => a[0]), ...CHAINS])
        : {};
      const values = Object.fromEntries(Object.entries(linked).map(([n, x]) => [n, num(x)]));
      return { id: num(v.mID), values };
    }),
  );
}

/** What places the view found, read field by field. */
async function placementOf(f: FieldReader, view: bigint, parent: bigint): Promise<Placement> {
  const own = await f.read(view, VIEW, [
    ...['mLayoutParams', 'mID', 'mResources'],
    ...['mPaddingLeft', 'mPaddingTop', 'mPaddingRight', 'mPaddingBottom'],
  ]);
  const lp = ref(own.mLayoutParams);
  const [params, parents, density] = await Promise.all([
    f.classes(lp),
    f.classes(parent),
    densityOf(f, own.mResources),
  ]);
  const values = await valuesOf(f, lp, params);
  const linear = parents.includes(LINEAR)
    ? await f.read(parent, LINEAR, ['mOrientation', 'mGravity', 'mWeightSum'])
    : {};
  const chained = params.includes(CONSTRAINT) && toSibling(values);
  return {
    parent: parents,
    layout: Object.fromEntries(Object.entries(linear).map(([n, v]) => [n, num(v)])),
    params,
    values,
    padding: [own.mPaddingLeft, own.mPaddingTop, own.mPaddingRight, own.mPaddingBottom].map(num),
    density,
    ...(chained && { siblings: await siblingsOf(f, parent) }),
    id: num(own.mID),
  };
}

/**
 * What places the view `path` names in the window titled `title`, read from inside the app by its fields alone. A view
 * that is not as the dump had it, or one gone while it was read, is `STALE`.
 */
export async function readPlacement(f: FieldReader, title: string, path: Step[]) {
  // what every read asks of the platform's classes, asked at once
  f.warm([GROUP, VIEW, ...PLATFORM]);
  try {
    for (const root of await rootsOf(f, title)) {
      const found = await follow(f, root, path);
      if (found) return await placementOf(f, found.view, found.parent);
    }
  } catch (e) {
    // an object the collector took between two reads
    if (e instanceof JdwpError && e.code === 20) throw stale();
    throw e;
  }
  throw stale();
}
