import {
  cutAt,
  flutterWidgets,
  fold,
  must,
  quoted,
  MAX_VIEW_LINES,
  type FlutterWidget,
  type Rect,
  type ScreenElement,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import type { Session } from './session.js';

const MAX_WORDS = 80;
const HEAD =
  'Flutter widgets the app made, as built, a covered page\'s too (type file:line "text" @ref of the element that shows it):';

/** What a session was told once of each app: why its widgets are not read, said again by no later read. */
const told = new WeakMap<Session, Set<string>>();

/** A widget as data, with the element that shows its words, and that element's place. */
export type ShownWidget = FlutterWidget & { ref?: string; rect?: Rect };

/**
 * Each widget with the element that shows its words, where one widget alone has those words and one element alone shows
 * them: first an element whose words are those, then one they are in. Words that two widgets have, as a page under
 * another has, or a list of like rows, name no element.
 */
export function placedWidgets(widgets: FlutterWidget[], list: ScreenElement[]): ShownWidget[] {
  const words = widgets.map((w) => (w.text?.trim() ? fold(w.text.trim()) : undefined));
  const of = (e: ScreenElement) => fold(e.whole ?? e.label);
  const taken = new Set<string>();
  const shown = new Map<number, ScreenElement>();
  for (const exact of [true, false])
    words.forEach((w, i) => {
      if (!w || shown.has(i) || words.indexOf(w) !== words.lastIndexOf(w)) return;
      const hits = list.filter(
        (e) => !taken.has(e.ref) && (exact ? of(e) === w : of(e).includes(w)),
      );
      const [e] = hits;
      if (!e || hits.length > 1) return;
      taken.add(e.ref);
      shown.set(i, e);
    });
  return widgets.map((w, i) => {
    const e = shown.get(i);
    return e ? { ...w, ref: e.ref, rect: e.rect } : w;
  });
}

/**
 * The widgets as lines, each a space further in than its parent's: a widget with one child and no words is joined to it
 * by `>`, and the last of a run says its words and the element that shows them.
 */
export function widgetLines(
  widgets: ShownWidget[],
  clean: (s: string) => string,
  max = MAX_VIEW_LINES,
) {
  const kids = new Map<number | undefined, number[]>();
  widgets.forEach((w, i) => kids.set(w.parent, [...(kids.get(w.parent) ?? []), i]));
  const at = (i: number) => must(widgets[i], 'a widget');
  const named = (w: ShownWidget) => `${w.type}${w.source ? ` ${w.source}` : ''}`;
  const lines: string[] = [];
  let left = 0;
  const walk = (start: number, depth: number) => {
    const run = [start];
    for (let next = kids.get(start) ?? []; next.length === 1 && !at(start).text;) {
      start = must(next[0], 'the one child');
      run.push(start);
      next = kids.get(start) ?? [];
    }
    const last = at(start);
    if (lines.length < max)
      lines.push(
        `${' '.repeat(depth)}${run.map((i) => named(at(i))).join(' > ')}` +
          (last.text ? ` ${quoted(cutAt(clean(last.text), MAX_WORDS))}` : '') +
          (last.ref ? ` ${last.ref}` : ''),
      );
    else left += run.length;
    for (const k of kids.get(start) ?? []) walk(k, depth + 1);
  };
  for (const top of kids.get(undefined) ?? []) walk(top, 0);
  if (left > 0) lines.push(`… ${String(left)} more widgets past these ${String(max)} lines`);
  return lines;
}

/**
 * A Flutter app's own widgets, for `read_screen views`, read from its Dart VM service: the lines, and each as data. A
 * build that has none to give, a release build first of all, is said once a session, and its views stand as they are.
 */
export async function flutterViews(
  s: Session,
  app: string | undefined,
  list: ScreenElement[],
  clean: (s: string) => string,
): Promise<{ lines: string[]; widgets?: ShownWidget[] }> {
  const reach = s.device.web?.dartVm;
  if (!reach || !app) return { lines: [] };
  try {
    const { widgets, cut } = await reach(app, flutterWidgets);
    const shown = placedWidgets(widgets, list);
    return {
      lines: [
        HEAD,
        ...widgetLines(shown, clean),
        ...(cut ? [`the app has more widgets than the ${String(widgets.length)} read`] : []),
      ],
      widgets: shown.map((w) => (w.text === undefined ? w : { ...w, text: clean(w.text) })),
    };
  } catch (e) {
    // what the app's service gave cannot take the native views down with it
    const why = e instanceof Error ? e.message : String(e);
    const hint = e instanceof DeviceError && e.hint ? `; ${e.hint}` : '';
    const said = told.get(s) ?? new Set<string>();
    told.set(s, said);
    const key = `${app} ${why}`;
    if (said.has(key)) return { lines: [] };
    said.add(key);
    return { lines: [`Flutter widgets not read: ${why}${hint}`] };
  }
}
