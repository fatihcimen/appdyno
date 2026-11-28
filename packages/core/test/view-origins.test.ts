import { describe, expect, it } from 'vitest';
import {
  must,
  nodeFor,
  originAt,
  originsLine,
  placedBy,
  selectViews,
  viewLine,
  viewLines,
  type NativeView,
  type ViewTree,
} from '../src/index.js';
import { labelled, recorded } from './view-fixtures.js';

const plain = (s: string) => s;
const SCREEN = { x: 0, y: 0, width: 390, height: 844 };
const at = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const tree = (views: NativeView[]): ViewTree => ({ views, truncated: false });

describe('the origins in the lines of the views', () => {
  it('leave the lines of a read with no origin as they were: no tag, no line of counts', () => {
    const old = tree(recorded());
    const lines = viewLines(old, plain);
    expect(originsLine(old)).toBeUndefined();
    expect(lines.some((l) => /\[|made by| host |not listed/.test(l))).toBe(false);
    // what 1.4 answered for this screen, to hold the growth of 1.5's tags against
    expect([lines.length, lines.join('\n').length]).toEqual([20, 1540]);
  });

  it('tag a line where its origin differs from the line above, on the recorded UIKit screen', () => {
    const now = labelled();
    const lines = viewLines(now, plain);
    expect(originsLine(now)).toBe('origins: 90 UIKit, 19 SwiftUI, 3 system');
    expect(lines).toHaveLength(20);
    expect(lines[0]).toMatch(
      /^\[UIKit\] UIWindow > UITransitionView > UIDropShadowView > \[SwiftUI\] SwiftUI\._UIHostingView<…> host \(SwiftUI\.UIHostingController<…>\) > SwiftUI\.UIKitPlatformViewHost<…> host > UILayoutContainerView \(made by SwiftUI\) \(SwiftUI\.UIKitNavigationController\) /,
    );
    expect(lines[1]).toMatch(
      / > UIKitScreen \(UIViewControllerRepresentable\) > \[UIKit\] UIView \(Fixture\.UIKitScreen\.TableController\) /,
    );
    expect(lines.slice(2, 5)).toEqual([
      '  UIStackView 16,116 370x724',
      '   UILabel #uikit_label "UIKit label" 16,116 370x20',
      '   UITableView #uikit_table 16,144 370x696',
    ]);
    // SwiftUI's own bar is under the view SwiftUI made, as the app's UIKit is: its line needs no tag
    expect(lines.filter((l) => l.includes('['))).toHaveLength(2);
    expect(lines[12]).toMatch(/^ SwiftUI\.UIKitNavigationBar /);
    const before = viewLines(tree(recorded()), plain).join('\n').length;
    const after = [originsLine(now), ...lines].join('\n').length;
    expect(after / before).toBeLessThan(1.1);
  });

  it('leave out modifiers, wrappers and layers, with what they hold in their place, and count them', () => {
    const views: NativeView[] = [
      { class: 'SwiftUI._UIHostingView<App.Root>', rect: SCREEN, origin: 'SwiftUI', part: 'host' },
      {
        class: 'SwiftUI._PaddingLayout',
        rect: SCREEN,
        parent: 0,
        origin: 'SwiftUI',
        part: 'modifier',
        from: 'swiftui',
      },
      {
        class: 'SwiftUI.TupleView<(SwiftUI.Text, App.Badge)>',
        rect: at(0, 0, 0, 0),
        parent: 1,
        origin: 'SwiftUI',
        part: 'view',
        from: 'swiftui',
      },
      {
        class: 'SwiftUI.Text',
        rect: at(16, 100, 200, 20),
        parent: 2,
        origin: 'SwiftUI',
        part: 'view',
        from: 'swiftui',
        modifiers: ['padding'],
      },
      {
        class: 'SwiftUI._ShapeView<SwiftUI.Circle>',
        rect: at(16, 130, 20, 20),
        parent: 2,
        origin: 'SwiftUI',
        from: 'swiftui',
      },
      {
        class: 'App.Badge',
        rect: at(16, 160, 40, 20),
        parent: 4,
        origin: 'SwiftUI',
        part: 'view',
        from: 'swiftui',
      },
      {
        class: 'CGDrawingLayer',
        rect: at(16, 100, 200, 20),
        parent: 0,
        origin: 'SwiftUI',
        part: 'layer',
        drawn: 3,
      },
      { class: 'UISwitch', rect: at(300, 200, 51, 31), parent: 0, origin: 'SwiftUI', part: 'made' },
      {
        class: 'UIView',
        rect: at(300, 200, 51, 31),
        parent: 7,
        origin: 'SwiftUI',
        part: 'made',
        id: 'knob',
      },
    ];
    expect(viewLines(tree(views), plain)).toEqual([
      '[SwiftUI] SwiftUI._UIHostingView<…> host 0,0 390x844',
      ' SwiftUI.Text 16,100 200x20',
      ' App.Badge 16,160 40x20',
      ' UISwitch (made by SwiftUI) > UIView #knob 300,200 51x31',
      "1 drawing layer, 1 modifier and 2 wrappers of SwiftUI's own not listed: raw has them",
    ]);
    expect(originsLine(tree(views))).toBe('origins: 5 SwiftUI');
    expect(selectViews(tree(views), { role: 'CGDrawingLayer' })).toEqual([]);
    expect(selectViews(tree(views), { role: 'Text' })).toEqual([3]);
  });

  it('name a representable by its own type, and say a Compose node by its role', () => {
    const host: NativeView = {
      class: 'SwiftUI.UIKitPlatformViewHost<SwiftUI.PlatformViewRepresentableAdaptor<App.MapView>>',
      rect: SCREEN,
      origin: 'SwiftUI',
      part: 'host',
      representable: 'App.MapView',
    };
    const map: NativeView = {
      class: 'MKMapView',
      rect: SCREEN,
      parent: 0,
      origin: 'UIKit',
      part: 'view',
      id: 'map',
    };
    expect(viewLines(tree([host, map]), plain)).toEqual([
      '[SwiftUI] MapView (UIViewRepresentable) > [UIKit] MKMapView #map 0,0 390x844',
    ]);
    const controller = { ...host, class: host.class.replace('ViewRep', 'ViewControllerRep') };
    expect(viewLine(controller, plain)).toBe(
      '[SwiftUI] MapView (UIViewControllerRepresentable) 0,0 390x844',
    );
    const save: NativeView = {
      class: 'button',
      rect: at(40, 320, 200, 48),
      label: 'Save',
      origin: 'Compose',
      part: 'view',
      from: 'semantics',
    };
    expect(viewLine(save, plain)).toBe('[Compose] button "Save" 40,320 200x48');
    expect(placedBy(save)).toBe('placed by Compose: no layout parameters');
    expect(placedBy({ ...save, from: 'swiftui' })).toBe('placed by SwiftUI: no constraints');
    expect(placedBy(map)).toBeUndefined();
  });

  it('leave out the views Compose draws with, and count the system apart', () => {
    const views: NativeView[] = [
      {
        class: 'com.android.internal.policy.DecorView',
        rect: SCREEN,
        origin: 'Android views',
        part: 'system',
        id: 'd',
      },
      {
        class: 'androidx.compose.ui.platform.ComposeView',
        rect: SCREEN,
        parent: 0,
        origin: 'Compose',
        part: 'host',
        id: 'c',
      },
      { class: 'android.view.View', rect: SCREEN, parent: 1, origin: 'Compose', part: 'made' },
      {
        class: 'text',
        rect: at(0, 0, 100, 20),
        parent: 1,
        origin: 'Compose',
        part: 'view',
        from: 'semantics',
        label: 'Hi',
      },
    ];
    expect(viewLines(tree(views), plain)).toEqual([
      '[Android views] DecorView #d 0,0 390x844'.replace(
        'DecorView',
        'com.android.internal.policy.DecorView',
      ),
      ' [Compose] androidx.compose.ui.platform.ComposeView host #c 0,0 390x844',
      '  text "Hi" 0,0 100x20',
      '1 view Compose draws with not listed: raw has them',
    ]);
    expect(originsLine(tree(views))).toBe('origins: 2 Compose, 1 system');
  });
});

describe('the view an element is, and whose API changes it', () => {
  const now = labelled();
  const first = (cls: string, part: string) =>
    now.views.findIndex((v) => v.class.startsWith(cls) && v.part === part);

  it('finds the origin of what the app wrote, what SwiftUI made and the system chrome on the recorded screen', () => {
    const label = first('UILabel', 'view');
    const place = (i: number) => must(now.views[i], 'a view').rect;
    expect(nodeFor(now, place(label))).toBe(label);
    expect(originAt(now, place(label))).toBe('UIKit');
    const bar = first('_UINavigationBarHostedViewContainer', 'made');
    expect(bar).toBeGreaterThan(0);
    expect(originAt(now, place(bar))).toBe('SwiftUI');
    expect(originAt(tree(recorded()), place(label))).toBeUndefined();
    expect(nodeFor(now, at(5000, 5000, 10, 10))).toBeUndefined();
  });

  it("takes the view whose place is the element's over a deeper one inside it, else the deepest that holds its centre", () => {
    const views: NativeView[] = [
      { class: 'UIView', rect: SCREEN, origin: 'UIKit', part: 'view' },
      { class: 'UISwitch', rect: at(300, 200, 51, 31), parent: 0, origin: 'SwiftUI', part: 'made' },
      { class: 'UIView', rect: at(320, 205, 20, 20), parent: 1, origin: 'SwiftUI', part: 'made' },
      { class: 'CALayer', rect: at(320, 205, 20, 20), parent: 2, origin: 'SwiftUI', part: 'layer' },
    ];
    expect(nodeFor(tree(views), at(300, 200, 51, 31))).toBe(1);
    expect(nodeFor(tree(views), at(290, 190, 80, 50))).toBe(2);
    expect(originAt(tree(views), at(10, 10, 20, 20))).toBe('UIKit');
  });

  it('holds a view to what its clipping leaves of it', () => {
    const views: NativeView[] = [
      { class: 'UIScrollView', rect: at(0, 0, 390, 400), origin: 'UIKit', part: 'view' },
      {
        class: 'UILabel',
        rect: at(0, 380, 390, 60),
        clip: at(0, 380, 390, 20),
        parent: 0,
        origin: 'SwiftUI',
        part: 'made',
      },
      {
        class: 'UILabel',
        rect: at(0, 500, 390, 60),
        clip: at(0, 500, 0, 0),
        parent: 0,
        origin: 'SwiftUI',
        part: 'made',
      },
    ];
    expect(nodeFor(tree(views), at(100, 385, 10, 10))).toBe(1);
    expect(nodeFor(tree(views), at(100, 420, 10, 10))).toBeUndefined();
    expect(nodeFor(tree(views), at(100, 520, 10, 10))).toBeUndefined();
  });
});
