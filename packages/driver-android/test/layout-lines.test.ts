import { describe, expect, it } from 'vitest';
import { gravityOf, placementLines } from '../src/layout-lines.js';
import { CONSTRAINT, type Placement } from '../src/layout-read.js';

const CL = 'androidx.constraintlayout.widget.ConstraintLayout';
const MARGINS = [
  'android.view.ViewGroup$MarginLayoutParams',
  'android.view.ViewGroup$LayoutParams',
];
const UNSET = -2147483648;

/** A view's placement as the read gives it, at 3x, with what a case sets over it. */
const placement = (over: Partial<Placement>): Placement => ({
  parent: [CL, 'android.view.ViewGroup', 'android.view.View', 'java.lang.Object'],
  layout: {},
  params: [CONSTRAINT, ...MARGINS],
  values: { width: -2, height: -2, startMargin: UNSET, endMargin: UNSET },
  padding: [0, 0, 0, 0],
  density: 3,
  id: 1,
  ...over,
});
const names = (id: number) => `@id/v${String(id)}`;

describe('the lines that place a view', () => {
  it('says start and end by the margins a right-to-left layout resolved them to', () => {
    const rtl = placement({
      values: {
        width: -1,
        height: 30,
        startToStart: 0,
        endToEnd: 0,
        // resolved for right to left: the start is the right side
        ...{ startMargin: 48, endMargin: UNSET, rightMargin: 48, leftMargin: 30, mMarginFlags: 1 },
      },
    });
    expect(placementLines(rtl, names)).toEqual([
      'in ConstraintLayout',
      'width = match_parent',
      'height = 10dp',
      'start = parent.start + 16dp',
      'end = parent.end - 10dp',
    ]);
  });

  it('gives a margin no anchor takes by the name it was written with, and a negative one toward the outside', () => {
    const p = placement({
      parent: ['com.example.MyRow', 'android.widget.LinearLayout', 'android.view.ViewGroup'],
      layout: { mOrientation: 1, mGravity: 0x00800033, mWeightSum: -1 },
      params: ['android.widget.LinearLayout$LayoutParams', ...MARGINS],
      values: { width: 0, height: -2, weight: 0, gravity: -1, leftMargin: 30, topMargin: -6 },
    });
    expect(placementLines(p, names)).toEqual([
      'in MyRow, a LinearLayout, vertical',
      'width = 0dp',
      'height = wrap_content',
      'marginLeft = 10dp',
      'marginTop = -2dp',
    ]);
  });

  it('names a packed chain by its head, its weight, a ratio and a share of the parent', () => {
    const p = placement({
      id: 2,
      values: {
        width: 0,
        height: 0,
        matchConstraintDefaultWidth: 2,
        matchConstraintPercentWidth: 0.5,
        matchConstraintDefaultHeight: 1,
        dimensionRatio: '16:9',
        topToBottom: 1,
        bottomToTop: 3,
        verticalWeight: 2,
        verticalBias: 0.5,
        horizontalBias: 0.5,
      },
      siblings: [
        { id: 1, values: { bottomToTop: 2, verticalChainStyle: 2 } },
        { id: 2, values: { topToBottom: 1, bottomToTop: 3, verticalChainStyle: 0 } },
        { id: 3, values: { topToBottom: 2 } },
      ],
    });
    expect(placementLines(p, names)).toEqual([
      'in ConstraintLayout',
      'width = 0dp (match_constraint, 50% of parent)',
      'height = 0dp (match_constraint, wrap)',
      'top = @id/v1.bottom',
      'bottom = @id/v3.top',
      'vertical chain = @id/v1, @id/v2, @id/v3: packed',
      'vertical weight = 2',
      'ratio = 16:9',
    ]);
  });

  it("says a view is in no chain where its neighbour's anchor does not name it back", () => {
    const p = placement({
      values: { width: -2, height: -2, startToEnd: 5 },
      siblings: [{ id: 5, values: { endToEnd: 0 } }],
    });
    expect(placementLines(p, names).filter((l) => l.includes('chain'))).toEqual([]);
  });

  it("says a window's root, and a kind of layout whose own rules it does not read", () => {
    const root = placement({ parent: [], params: ['android.view.WindowManager$LayoutParams'] });
    expect(placementLines(root, names)[0]).toBe('in its window');
    const other = placement({
      parent: ['androidx.coordinatorlayout.widget.CoordinatorLayout', 'android.view.ViewGroup'],
      params: ['androidx.coordinatorlayout.widget.CoordinatorLayout$LayoutParams', ...MARGINS],
      values: {
        width: -1,
        height: -1,
        leftMargin: 3,
        topMargin: 3,
        rightMargin: 3,
        bottomMargin: 3,
      },
      padding: [6, 6, 6, 6],
    });
    expect(placementLines(other, names)).toEqual([
      'in CoordinatorLayout',
      'width = match_parent',
      'height = match_parent',
      'margin = 1dp',
      'padding = 2dp',
      'CoordinatorLayout.LayoutParams: its own fields are not read',
    ]);
    // a class nested twice, named as its source writes it
    const nested = placement({
      parent: ['com.example.Outer$Inner', 'android.view.ViewGroup'],
      params: ['com.example.Outer$Inner$LayoutParams'],
    });
    expect(placementLines(nested, names).at(-1)).toBe(
      'Outer.Inner.LayoutParams: its own fields are not read',
    );
  });

  it('gives back the dp a value was written in, through the pixels it was rounded to', () => {
    // 10dp at 2.625x is 26.25 px, which a layout takes as 26; 0.5dp is 1.3125, taken as 1
    const at = (px: number) =>
      placementLines(placement({ density: 2.625, values: { width: px, height: 1 } }), names)[1];
    expect([26, 27, 1, 263].map(at)).toEqual([
      'width = 10dp',
      'width = 10.5dp',
      'width = 0.5dp',
      'width = 100dp',
    ]);
  });

  it("writes Gravity's bits as XML names them", () => {
    expect([0x11, 0x77, 0x00800053, 0x05, 0x10, 0x88 | 0x11, 0].map((g) => gravityOf(g))).toEqual([
      'center',
      'fill',
      'start|bottom',
      'right',
      'center_vertical',
      'center|clip_horizontal|clip_vertical',
      'no_gravity',
    ]);
  });
});
