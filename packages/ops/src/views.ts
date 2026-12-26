import {
  frameworkOfViews,
  must,
  NoViewProbe,
  originsLine,
  placedBy,
  selectViews,
  shownViews,
  viewLine,
  viewLines,
  type FrameworkLabel,
  type NativeView,
  type Selector,
  type UiElement,
  type ViewTree,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { flutterViews } from './flutter-views.js';
import { systemAsks } from './noticed.js';
import type { Session } from './session.js';
import { reply, ToolError } from './tool.js';

/** A framework as an answer names it: `UIKit inside SwiftUI`. */
export const frameworkSaid = (l: FrameworkLabel) =>
  l.inside ? `${l.name} inside ${l.inside}` : l.name;

/** A view as data, its id, words and constraints cleaned as the lines' are. */
const rawView = (
  { label, text, id, constraints, ...v }: NativeView,
  clean: (t: string) => string,
) => ({
  ...v,
  ...(id !== undefined && { id: clean(id) }),
  ...(label !== undefined && { label: clean(label) }),
  ...(text !== undefined && { text: clean(text) }),
  ...(constraints && { constraints: constraints.map(clean) }),
});

/** The same view in two reads: a probe's tenths of a point, and nothing else, may differ. */
const same = (a: NativeView | undefined, b: NativeView | undefined) =>
  !!a &&
  !!b &&
  a.class === b.class &&
  a.id === b.id &&
  (['x', 'y', 'width', 'height'] as const).every((k) => Math.abs(a.rect[k] - b.rect[k]) < 0.5);

/**
 * The view at `at` read again with its constraints, which the probe gives only for the view a read names; where the
 * screen moved between the two reads, the selector names it in the new one, once more.
 */
async function placed(
  s: Session,
  tree: ViewTree,
  at: number,
  sel: Selector,
  elements: UiElement[] | undefined,
) {
  let was = tree.views[at];
  for (let tries = 0, now = at; tries < 2; tries++) {
    const again = await s.device.views?.(now, elements);
    const view = again?.views[now];
    if (view && same(view, was)) {
      // a device that reads them gives at least a line of what places the view: a probe of before them, none
      if (!view.constraints)
        throw new ToolError(
          "the view probe in this app is an earlier version's, which reads no constraints",
          'UNSUPPORTED',
          'launch_app restart:true probe:true puts this one in',
        );
      return view;
    }
    const hits = again ? selectViews(again, sel) : [];
    const next = hits[sel.index ?? 0];
    if (next === undefined || (sel.index === undefined && hits.length > 1)) break;
    now = next;
    was = again?.views[next];
  }
  throw new ToolError(
    'the screen changed as its views were read',
    'STALE',
    'read_screen views, then ask again',
  );
}

/**
 * `read_screen views selector`: the view a selector names, as its line, and the constraints that place it, a line each;
 * where several match, each with the index that names it.
 */
async function oneView(
  s: Session,
  tree: ViewTree,
  sel: Selector,
  clean: (t: string) => string,
  notes: string[],
  elements: UiElement[] | undefined,
) {
  const { index, ...named } = sel;
  const hits = selectViews(tree, named);
  const picked = index === undefined ? hits : hits.slice(index, index + 1);
  const at = (i: number) => must(tree.views[i], 'a view of the tree');
  if (picked.length !== 1) {
    const head =
      picked.length === 0
        ? `not found (${String(shownViews(tree).filter(Boolean).length)} views)`
        : `${String(picked.length)} views match: selector index names one, with its constraints`;
    const lines = picked.map((i, k) => `${String(k)}: ${viewLine(at(i), clean)}`);
    return reply([head, ...lines, ...notes].join('\n'), {
      elements: picked.length,
      warnings: notes,
      views: picked.map((i) => rawView(at(i), clean)),
    });
  }
  const one = must(picked[0], 'the view named');
  // a view read from a framework's own data is placed by that framework: no read of its placing is made
  const by = placedBy(at(one));
  const view = by ? { ...at(one), constraints: [by] } : await placed(s, tree, one, sel, elements);
  const modifiers = by && view.modifiers?.length ? [`modifiers: ${view.modifiers.join(', ')}`] : [];
  const lines = [...modifiers, ...(view.constraints ?? [])].map((c) => `  ${clean(c)}`);
  return reply([viewLine(view, clean), ...lines, ...notes].join('\n'), {
    elements: 1,
    warnings: notes,
    views: [rawView(view, clean)],
  });
}

/**
 * `read_screen views`: the app's native views, folded into lines under the framework that draws most of them, and what the
 * device says of how to read them after; `raw` gives each view as data too, its id and words cleaned as the lines' are.
 * With a selector, the one view it names and its constraints (`oneView`).
 */
export async function readViews(
  s: Session,
  clean: (t: string) => string,
  raw: boolean,
  selector?: Selector,
) {
  if (!s.device.views)
    throw new ToolError(
      'this device gives no native view hierarchy',
      'UNSUPPORTED',
      'read_screen without views reads its accessibility tree',
    );
  // the screen first, as its read wakes a dark one and opens a lock that asks for nothing: under a lock an activity
  // draws no view, which read as "no view is drawn". A lock behind a credential is said; the views need no other read
  const look = await s.read().catch((e: unknown) => {
    if (e instanceof DeviceError && e.code === 'DEVICE_LOCKED') throw e;
    return undefined;
  });
  const app = s.appId ?? look?.foreground;
  const flutter = () => flutterViews(s, app, look?.list ?? [], clean);
  const tree = await s.device.views(undefined, look?.elements).catch(async (e: unknown) => {
    if (!(e instanceof NoViewProbe)) throw e;
    // a Flutter app's own widgets need no probe: its Dart VM service gives them
    const widgets = !selector && e.framework === 'Flutter' ? await flutter() : undefined;
    if (widgets?.widgets) return widgets;
    throw new ToolError(
      [e.message, ...(widgets?.lines ?? [])].join('; '),
      e.code,
      'launch_app restart:true probe:true puts it in',
    );
  });
  if ('lines' in tree)
    return reply(
      ['framework: Flutter', ...tree.lines, 'native views: the view probe reads them'].join('\n'),
      { elements: 0, warnings: [], framework: 'Flutter', ...(raw && { widgets: tree.widgets }) },
    );
  // the views are the app's own: an alert the system shows over them is in none, and the read of the screen has it
  const asks = look && s.device.platformScreen.systemAlert(look.tree, look.elements);
  const notes = [
    ...(tree.notes ?? []).map(clean),
    ...(asks
      ? [`a system alert is in front of these views, which are the app's: ${systemAsks(asks)}`]
      : []),
  ];
  if (selector) return oneView(s, tree, selector, clean, notes, look?.elements);
  const framework = frameworkOfViews(tree, s.device.platform);
  const said = framework && frameworkSaid(framework);
  const origins = originsLine(tree);
  const lines = viewLines(tree, clean);
  const widgets = framework?.name === 'Flutter' ? await flutter() : undefined;
  return reply(
    [
      said ? `framework: ${said}` : 'no view is drawn',
      ...(origins ? [origins] : []),
      ...lines,
      ...notes,
      ...(widgets?.lines ?? []),
    ].join('\n'),
    {
      elements: tree.views.length,
      warnings: notes,
      ...(said && { framework: said }),
      ...(raw && { views: tree.views.map((v) => rawView(v, clean)) }),
      ...(raw && widgets?.widgets && { widgets: widgets.widgets }),
    },
  );
}
