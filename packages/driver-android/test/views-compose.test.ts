import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  elementsOf,
  frameworkOfViews,
  must,
  originsLine,
  viewLines,
  type UiElement,
  type ViewTree,
} from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { androidViews } from '../src/view-placing.js';
import { FROM_ACCESSIBILITY } from '../src/views-compose.js';
import { focusOf, shipsRead, VIEWS_READ, viewsOf } from '../src/views.js';
import {
  agentTree,
  DIALOG,
  MIXED,
  MIXED_TREE,
  PKG,
  SCROLLED,
  SCROLLED_TREE,
  startTree,
} from './compose-screens.js';

/** fixtures/views/*.txt are recordings (views.test.ts says of what); compose-screens.ts stands in for those owed. */
const recorded = (name: string) =>
  readFileSync(join(import.meta.dirname, 'fixtures/views', `${name}.txt`), 'utf8');
const MARK = '\n@@ activity\n';

/** The views VIEWS_READ's `text` gives, with these elements of the screen read before them. */
function read(text: string, elements?: UiElement[]) {
  const [windows = '', dump = ''] = text.split(MARK);
  const focus = must(focusOf(windows), 'a focused activity');
  return must(viewsOf(dump, focus, undefined, elements), 'its block');
}
const plain = (s: string) => s;
const grafted = (t: ViewTree) => t.views.filter((v) => v.from === 'semantics');
const flagged = (elements: UiElement[]) => elements.filter((e) => e.compose).length;
const partsOf = (t: ViewTree, from: number, to: number) =>
  t.views.slice(from, to).map((v) => [v.class, v.origin, v.part]);
const IN_HOLDER =
  'a view in a Compose interop holder: the composable that holds it is not known in a release build';
const UNHELD = 'Compose content whose holding view this read did not find';

describe("Compose's nodes in the views of a release build", () => {
  it('are told by the flag the agent sets on each, read off the wire', () => {
    const els = elementsOf(MIXED_TREE);
    expect(els.flatMap((e, i) => (e.compose ? [i] : []))).toEqual([7, 8, 9, 10, 11]);
    // the AndroidView's holder and its TextView are views
    expect(els[12]).not.toHaveProperty('compose');
    expect(els[13]).not.toHaveProperty('compose');
  });

  it('hang under the view Compose draws in, its host found by id, the app views it holds kept where they are', () => {
    const els = elementsOf(MIXED_TREE);
    const t = read(MIXED, els);
    // as many as the tree flags, and nothing of the password field's
    expect(grafted(t)).toHaveLength(flagged(els));
    expect(JSON.stringify(t)).not.toContain('hunter2');
    expect(partsOf(t, 6, 12)).toEqual([
      ['androidx.compose.ui.platform.ComposeView', 'Compose', 'host'],
      ['p3', 'Compose', 'host'],
      ['android.view.View', 'Compose', 'made'],
      ['xr', 'Compose', 'made'],
      ['xs', 'Compose', 'host'],
      ['android.widget.TextView', 'Android views', 'view'],
    ]);
    expect(t.views[11]?.parent).toBe(10);
    expect(viewLines(t, plain)).toEqual([
      '[Android views] com.android.internal.policy.DecorView (dev.appdyno.fixture.MixedActivity) > android.widget.LinearLayout > android.widget.FrameLayout #content 0,0 1080x2400',
      ' android.widget.LinearLayout 0,0 1080x2400',
      '  android.widget.TextView #title 32,96 1016x63',
      '  [Compose] androidx.compose.ui.platform.ComposeView host #compose 0,159 1080x1200',
      '   p3 host 0,159 1080x1200',
      '    xs host > [Android views] android.widget.TextView #interop_text 0,659 1080x200',
      '    node 0,159 1080x1200',
      '     text "Hello" 32,191 1016x59',
      '     button "Save" 32,282 1016x126',
      '     textField 32,440 1016x120',
      '     node 0,659 1080x200',
      '  android.widget.Button #below 32,1359 1016x126 clickable',
      '1 view Compose draws with not listed: raw has them',
    ]);
    expect(originsLine(t)).toBe('origins: 8 Compose, 4 Android views, 3 system');
    expect(t.notes).toEqual([FROM_ACCESSIBILITY, IN_HOLDER]);
    // half the screen is Compose's: no more than that
    expect(frameworkOfViews(t, 'android')).toEqual({ name: 'Android views' });
  });

  it('are painted right after their host, before the views it holds and the views after it', () => {
    const t = read(MIXED, elementsOf(MIXED_TREE));
    const order = (i: number) => must(t.views[i]?.order, 'an order');
    const nodes = t.views.flatMap((v, i) => (v.from === 'semantics' ? [i] : []));
    expect(t.views.every((v) => v.order !== undefined)).toBe(true);
    expect(order(must(nodes[0], 'the root node'))).toBe(order(7) + 1);
    expect(Math.max(...nodes.map(order))).toBeLessThan(order(11));
    expect(order(11)).toBeLessThan(order(12));
  });

  it("find a host a shrinker renamed by its place, whether or not Compose's root node is flagged", () => {
    for (const root of [true, false]) {
      const els = elementsOf(startTree(root));
      const t = read(recorded('minified-compose-36'), els);
      expect(grafted(t)).toHaveLength(flagged(els));
      expect(partsOf(t, 4, 7)).toEqual([
        ['pi', 'Compose', 'host'],
        ['p3', 'Compose', 'host'],
        ['android.view.View', 'Compose', 'made'],
      ]);
      expect(grafted(t).every((v) => v.parent === 5 || t.views[v.parent ?? -1]?.from)).toBe(true);
      // the renamed views are Compose's by the tree, so no name is wanted and nothing is said of the shrinker
      expect(frameworkOfViews(t, 'android')).toEqual({ name: 'Compose' });
      expect(t.notes).toEqual([FROM_ACCESSIBILITY]);
    }
    expect(
      viewLines(read(recorded('minified-compose-36'), elementsOf(startTree())), plain),
    ).toEqual([
      '[Android views] com.android.internal.policy.DecorView (dev.appdyno.fixture.ComposeStartActivity) > android.widget.LinearLayout > android.widget.FrameLayout #content 0,0 1080x2400',
      ' [Compose] pi host > p3 host > node 0,0 1080x2400',
      '  text "Compose start" 32,200 1016x80',
      '  button "Open" 32,312 1016x126',
    ]);
  });

  it('find the host of a debug build by the names Compose kept', () => {
    const t = read(recorded('compose-36'), elementsOf(startTree()));
    expect(partsOf(t, 4, 7)).toEqual([
      ['androidx.compose.ui.platform.ComposeView', 'Compose', 'host'],
      ['androidx.compose.ui.platform.AndroidComposeView', 'Compose', 'host'],
      ['android.view.View', 'Compose', 'made'],
    ]);
    expect(viewLines(t, plain)[1]).toBe(
      ' [Compose] androidx.compose.ui.platform.ComposeView host > androidx.compose.ui.platform.AndroidComposeView host > node 0,0 1080x2400',
    );
    expect(frameworkOfViews(t, 'android')).toEqual({ name: 'Compose' });
  });

  it('are listed apart under a view that scrolls, never matched by its layout place', () => {
    const t = read(SCROLLED, elementsOf(SCROLLED_TREE));
    // the banner stands in the dump where the ComposeView is on the screen, and is no host of it
    expect(t.views.filter((v) => v.origin === 'Compose' && !v.from)).toEqual([]);
    const [root, text] = grafted(t);
    expect(root?.parent).toBeUndefined();
    expect(text?.parent).toBe(t.views.findIndex((v) => v === root));
    expect(t.notes).toEqual([
      "under android.widget.ScrollView at 0,0 1080x2400, places are its layout's: its scroll moves them on the screen",
      FROM_ACCESSIBILITY,
      UNHELD,
    ]);
    expect(viewLines(t, plain).at(-1)).toBe(
      '[Compose] node > text "Below the fold" 32,1650 1016x60',
    );
  });

  it("are listed apart in a Compose dialog's window, though it is as big as the activity's", () => {
    const dialogWindow = [
      `  Window #0 Window{5bb4ebd u0 ${PKG}/${PKG}.ComposeStartActivity}:`,
      '    mDisplayId=0 taskId=24 mSession=Session{b83d078 2724:u0a10213} mClient=android.os.BinderProxy@d3a3614',
      '    mAttrs={(0,0)(fillxfill) sim={adjust=pan forwardNavigation} ty=APPLICATION fmt=TRANSLUCENT wanim=0x103030f',
      '    Frames: parent=[0,0][1080,2400] display=[0,0][1080,2400] frame=[0,0][1080,2400] last=[0,0][1080,2400] insetsChanged=false',
      '',
    ].join('\n');
    const text = recorded('minified-compose-36').replace(
      '  Window #0',
      `${dialogWindow}  Window #1`,
    );
    const els = elementsOf(startTree(true, [DIALOG]));
    const t = read(text, els);
    expect(grafted(t)).toHaveLength(flagged(els));
    const under = (p: number | undefined) =>
      grafted(t).flatMap((v) => (v.parent === p ? [v.label ?? v.text ?? v.class] : []));
    // the activity's root node under its own p3; the dialog's, whose DialogLayout is no view of this dump, a root
    expect(under(5)).toEqual(['node']);
    expect(under(undefined)).toEqual(['node']);
    const apart = t.views.findIndex((v) => v.from === 'semantics' && v.parent === undefined);
    expect(under(apart)).toEqual(['Delete?', 'OK']);
    expect(t.notes).toEqual([
      'a window over the activity, as a dialog or a menu, is not in these views: the elements on the screen have it',
      FROM_ACCESSIBILITY,
      UNHELD,
    ]);
  });

  it("leave a screen as before where the tree flags none of the app's", () => {
    const unflagged = elementsOf(startTree()).map(({ compose: _, ...e }) => e);
    expect(read(recorded('minified-compose-36'), unflagged)).toEqual(
      read(recorded('minified-compose-36')),
    );
    // a window of another app's that Compose draws, as a permission dialog of the system's
    const other = elementsOf(agentTree([DIALOG], 'com.google.android.permissioncontroller'));
    expect(read(recorded('form-36'), other)).toEqual(read(recorded('form-36')));
  });

  it('ask nothing of what the app ships where the tree tells Compose, and as before where it does not', async () => {
    const asked: string[] = [];
    const sh = (command: string) => {
      asked.push(command);
      return Promise.resolve(command === VIEWS_READ ? recorded('minified-compose-36') : '');
    };
    const noDebugger = () => Promise.reject(new Error('no debugger here'));
    const t = await androidViews(sh, noDebugger, undefined, elementsOf(startTree()));
    expect(asked).toEqual([VIEWS_READ]);
    expect(frameworkOfViews(t, 'android')).toEqual({ name: 'Compose' });
    asked.length = 0;
    const unflagged = elementsOf(startTree()).map(({ compose: _, ...e }) => e);
    await androidViews(sh, noDebugger, undefined, unflagged);
    expect(asked).toEqual([VIEWS_READ, shipsRead(PKG)]);
  });
});
