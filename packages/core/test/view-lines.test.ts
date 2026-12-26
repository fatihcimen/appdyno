import { describe, expect, it } from 'vitest';
import {
  must,
  selectorOfView,
  selectViews,
  viewAt,
  viewLine,
  viewLines,
  type NativeView,
} from '../src/index.js';

const view = (cls: string, parent?: number, more: Partial<NativeView> = {}): NativeView => ({
  class: cls,
  rect: { x: 0, y: 0, width: 390, height: 844 },
  ...(parent !== undefined && { parent }),
  ...more,
});
const plain = (s: string) => s;

describe('the native views as lines', () => {
  it('joins a run of wrappers with no words to the view they hold, and sets each child a space in', () => {
    const views = [
      view('UIWindow'),
      view('UITransitionView', 0),
      view('UIView', 1, { controller: 'HomeController' }),
      view('UILabel', 2, {
        id: 'title',
        text: 'Orders',
        rect: { x: 16, y: 100.4, width: 200, height: 21 },
      }),
      view('UIButton', 2, {
        label: 'Pay',
        text: 'Pay now',
        rect: { x: 16, y: 700, width: 358, height: 44 },
      }),
    ];
    expect(viewLines({ views, truncated: false }, plain)).toEqual([
      'UIWindow > UITransitionView > UIView (HomeController) 0,0 390x844',
      ' UILabel #title "Orders" 16,100 200x21',
      ' UIButton "Pay" text "Pay now" 16,700 358x44',
    ]);
  });

  it('leaves out what is not drawn, with all it holds, and says how clear a faint view is', () => {
    const views = [
      view('UIWindow', undefined, { label: 'root' }),
      view('UIView', 0, { hidden: true }),
      view('UILabel', 1, { text: 'under a hidden view' }),
      view('UIView', 0, { alpha: 0 }),
      view('UIView', 0, { rect: { x: 0, y: 0, width: 0, height: 10 } }),
      view('UILabel', 0, { text: 'faint', alpha: 0.4 }),
    ];
    expect(viewLines({ views, truncated: false }, plain)).toEqual([
      'UIWindow "root" 0,0 390x844',
      ' UILabel "faint" 0,0 390x844 alpha 0.40',
    ]);
  });

  it("names a controller only where it changes, and shortens a generic's arguments", () => {
    const hosting =
      'SwiftUI._UIHostingView<SwiftUI.ModifiedContent<SwiftUI.AnyView, SwiftUI.RootModifier>>';
    const views = [
      view('UIWindow', undefined, { id: 'w' }),
      view(hosting, 0, { controller: 'SwiftUI.UIHostingController<SwiftUI.AnyView>', id: 'h' }),
      view('UIView', 1, { controller: 'SwiftUI.UIHostingController<SwiftUI.AnyView>', id: 'x' }),
    ];
    expect(viewLines({ views, truncated: false }, plain)).toEqual([
      'UIWindow #w 0,0 390x844',
      ' SwiftUI._UIHostingView<…> (SwiftUI.UIHostingController<…>) #h 0,0 390x844',
      '  UIView #x 0,0 390x844',
    ]);
  });

  it('names a type private to its file by its own name, without the hash Swift adds', () => {
    // as UIKit's back button is named on iOS 27.2, and a SwiftUI Label of an app's own module
    const views = [
      view(
        'UIKit.ButtonBarButtonVisualProvider.(Button in _A98CD29F4F6ECA17AFECE41BBB264E59)',
        undefined,
        {
          label: 'Back',
        },
      ),
      view('SwiftUI.ModifiedContent<(Label in _0F1E2D3C4B5A69788796A5B4C3D2E1F0), Style>', 0),
    ];
    // an extension's module is no file's hash, and stays
    const lens =
      '(extension in UIKit):__C._UILiquidLensView.(ClearGlassView in _0123456789ABCDEF0123456789ABCDEF)';
    expect(viewLine(view(lens), plain)).toBe(
      '(extension in UIKit):__C._UILiquidLensView.ClearGlassView 0,0 390x844',
    );
    expect(viewLines({ views, truncated: false }, plain)).toEqual([
      'UIKit.ButtonBarButtonVisualProvider.Button "Back" 0,0 390x844',
      ' SwiftUI.ModifiedContent<…> 0,0 390x844',
    ]);
  });

  it('cleans the words first, then cuts what runs long', () => {
    const views = [view('UILabel', undefined, { text: `token=abc ${'a'.repeat(100)}` })];
    const [line] = viewLines({ views, truncated: false }, (s) => s.replace('abc', '***'));
    expect(line).toBe(`UILabel "token=*** ${'a'.repeat(69)}…" 0,0 390x844`);
  });

  it('counts the views past its lines, and says the device cut the tree short', () => {
    const views = [
      view('UIWindow', undefined, { id: 'w' }),
      // each its own id: rows of one shape would fold into a line
      ...Array.from({ length: 5 }, (_, i) => view('UILabel', 0, { id: `r${i}`, text: 'row' })),
    ];
    expect(viewLines({ views, truncated: true }, plain, 3)).toEqual([
      'UIWindow #w 0,0 390x844',
      ' UILabel #r0 "row" 0,0 390x844',
      ' UILabel #r1 "row" 0,0 390x844',
      '… 3 more views past these 3 lines',
      'the device cut the tree short: views past its limit are not here',
    ]);
  });

  it('says the rows of a list after the first as one line with their places, the first whole', () => {
    const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
    // a row, its picture and its title, whose height differs from row to row
    const row = (head: number, y: number, height: number) => [
      view('ConstraintLayout', 1, {
        id: 'app:id/row',
        flags: ['clickable'],
        rect: box(0, y, 1080, 240),
      }),
      view('ImageView', head, { id: 'app:id/thumb', rect: box(24, y + 24, 300, 180) }),
      view('TextView', head, { id: 'app:id/title', rect: box(340, y + 30, 700, height) }),
    ];
    const views = [
      view('FrameLayout'),
      view('RecyclerView', 0, { id: 'app:id/list' }),
      ...row(2, 200, 80),
      ...row(5, 440, 48),
      ...row(8, 680, 80),
      ...row(11, 920, 48),
      view('TextView', 1, { id: 'app:id/footer', rect: box(0, 2100, 1080, 40) }),
    ];
    expect(viewLines({ views, truncated: false }, plain)).toEqual([
      'FrameLayout > RecyclerView #list 0,0 390x844',
      ' ConstraintLayout #row 0,200 1080x240 clickable',
      '  ImageView #thumb 24,224 300x180',
      '  TextView #title 340,230 700x80',
      ' ConstraintLayout ×3 more as the one above, at 0,440 0,680 0,920',
      ' TextView #footer 0,2100 1080x40',
    ]);
  });

  it("says an Android id by its name, as a screen's lines do, and the flags after the place", () => {
    const at = (x: number, y: number) => ({ x, y, width: 1016, height: 126 });
    const views = [
      view('android.widget.FrameLayout', undefined, { id: 'android:id/content' }),
      view('android.widget.Button', 0, {
        id: 'dev.app:id/submit',
        rect: at(32, 922),
        flags: ['clickable', 'focused'],
      }),
      view('android.widget.Button', 0, { rect: at(32, 1048), flags: ['clickable', 'disabled'] }),
    ];
    expect(viewLines({ views, truncated: false }, plain)).toEqual([
      'android.widget.FrameLayout #content 0,0 390x844',
      ' android.widget.Button #submit 32,922 1016x126 clickable focused',
      ' android.widget.Button 32,1048 1016x126 clickable disabled',
    ]);
  });
});

describe('one view of the tree', () => {
  const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
  const views: NativeView[] = [
    view('UIWindow'),
    view('UIView', 0, { rect: box(0, 100, 390, 300) }),
    view('UILabel', 1, { rect: box(16, 120, 200, 20), text: 'Total', id: 'total' }),
    // drawn over the label, as it comes after it
    view('UIView', 0, { rect: box(100, 110, 100, 40), id: 'badge' }),
    view('UIView', 0, { rect: box(0, 500, 390, 100), hidden: true }),
    view('UILabel', 4, { rect: box(0, 500, 390, 100), text: 'Hidden with its parent' }),
    view('android.widget.TextView', 0, { rect: box(0, 700, 390, 40), id: 'dev.app:id/sum' }),
  ];
  const tree = { views, truncated: false };

  it('is the last shown that holds a point, as views are drawn in the order of the walk', () => {
    expect(viewAt(tree, { x: 20, y: 125 })).toBe(2);
    expect(viewAt(tree, { x: 150, y: 125 })).toBe(3);
    expect(viewAt(tree, { x: 300, y: 300 })).toBe(1);
    // a view hidden, and all in it, is drawn nowhere
    expect(viewAt(tree, { x: 10, y: 550 })).toBe(0);
    expect(viewAt(tree, { x: 10, y: 900 })).toBeUndefined();
  });

  it('is named by a selector as an element is: its id, its words, its class whole or by its own name', () => {
    expect(selectViews(tree, { id: 'total' })).toEqual([2]);
    expect(selectViews(tree, { id: 'sum' })).toEqual([6]);
    expect(selectViews(tree, { text: 'total' })).toEqual([2]);
    expect(selectViews(tree, { role: 'UIView' })).toEqual([1, 3]);
    expect(selectViews(tree, { role: 'TextView' })).toEqual([6]);
    expect(selectViews(tree, { role: 'android.widget.TextView' })).toEqual([6]);
    expect(selectViews(tree, { text: 'Hidden with its parent' })).toEqual([]);
  });

  it('is named alone by its class and its place among those shown of it, where it is shown', () => {
    expect(selectorOfView(tree, 3)).toEqual({ role: 'UIView', index: 1 });
    expect(selectorOfView(tree, 6)).toEqual({ role: 'android.widget.TextView', index: 0 });
    expect(selectorOfView(tree, 5)).toBeUndefined();
    for (const at of [0, 1, 2, 3, 6]) {
      const sel = selectorOfView(tree, at);
      expect(sel && selectViews(tree, sel)[sel.index ?? 0]).toBe(at);
    }
  });

  it('has its line as the lines write the last of a run', () => {
    expect(viewLine(must(views[2], 'the label'), plain)).toBe(
      'UILabel #total "Total" 16,120 200x20',
    );
  });
});
