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
/** At most this many characters of the widgets' lines: the last built, the page on top, are kept. */
const MAX_WIDGET_CHARS = 8_000;
const HEAD =
  'Flutter widgets the app made, as built, a covered page\'s too (type file:line, :line in the file before it, "text" @ref of the element that shows it):';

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
  // a widget round a text with its words, as an Expanded round a Text, leaves them to the text
  widgets.forEach((w, i) => {
    if (w.parent !== undefined && words[i] && words[w.parent] === words[i])
      words[w.parent] = undefined;
  });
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
 * by `>`, one of the same file as the widget before it giving its line alone, and the last of a run says its words and
 * the element that shows them; like lines with nothing in them, as a grid's tiles, are one with their count. Past `max`
 * lines or `chars` characters, the last lines, which are the page on top, and the lines they are in; `hidden`: how many
 * widgets the lines left out hold.
 */
export function widgetLines(
  widgets: ShownWidget[],
  clean: (s: string) => string,
  max = MAX_VIEW_LINES,
  chars = MAX_WIDGET_CHARS,
) {
  const kids = new Map<number | undefined, number[]>();
  widgets.forEach((w, i) => kids.set(w.parent, [...(kids.get(w.parent) ?? []), i]));
  const at = (i: number) => must(widgets[i], 'a widget');
  const fileOf = (w: ShownWidget) => w.source?.replace(/:\d+$/, '');
  const rows: { text: string; parent?: number; widgets: number; leaf: boolean; alike: number }[] =
    [];
  const walk = (start: number, depth: number, parent?: number) => {
    const run = [start];
    const joins = (next: number[]) =>
      next.length === 1 &&
      [undefined, at(must(next[0], 'the one child')).text].includes(at(start).text);
    for (let next = kids.get(start) ?? []; joins(next);) {
      start = must(next[0], 'the one child');
      run.push(start);
      next = kids.get(start) ?? [];
    }
    const named = run.map((i, k) => {
      const w = at(i);
      const before = k > 0 ? fileOf(at(must(run[k - 1], 'the widget before'))) : undefined;
      const source = w.source && before === fileOf(w) ? w.source.slice(before?.length) : w.source;
      return source ? `${w.type} ${source}` : w.type;
    });
    const last = at(start);
    const text =
      `${' '.repeat(depth)}${named.join(' > ')}` +
      (last.text ? ` ${quoted(cutAt(clean(last.text), MAX_WORDS))}` : '') +
      (last.ref ? ` ${last.ref}` : '');
    const leaf = !kids.get(start)?.length;
    const before = rows.at(-1);
    if (leaf && before?.leaf && before.parent === parent && before.text === text) {
      before.alike++;
      before.widgets += run.length;
      return;
    }
    rows.push({
      text,
      ...(parent !== undefined && { parent }),
      widgets: run.length,
      leaf,
      alike: 1,
    });
    const row = rows.length - 1;
    for (const k of kids.get(start) ?? []) walk(k, depth + 1, row);
  };
  for (const top of kids.get(undefined) ?? []) walk(top, 0);
  const texts = rows.map((row) => (row.alike > 1 ? `${row.text} ×${String(row.alike)}` : row.text));
  // from the last row back, each with the rows it is in, while they fit
  const kept = new Set<number>();
  let used = 0;
  for (let r = rows.length - 1; r >= 0; r--) {
    const add: number[] = [];
    for (let a: number | undefined = r; a !== undefined && !kept.has(a); a = rows[a]?.parent)
      add.push(a);
    const cost = add.reduce((n, a) => n + (texts[a]?.length ?? 0) + 1, 0);
    if (used + cost > chars || kept.size + add.length > max) break;
    for (const a of add) kept.add(a);
    used += cost;
  }
  return {
    lines: texts.filter((_, r) => kept.has(r)),
    hidden: rows.reduce((n, row, r) => (kept.has(r) ? n : n + row.widgets), 0),
  };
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
    const { widgets, left } = await reach(app, flutterWidgets);
    const shown = placedWidgets(widgets, list);
    const { lines, hidden } = widgetLines(shown, clean);
    const out = left + hidden;
    return {
      lines: [
        HEAD,
        ...(out > 0
          ? [
              `… ${String(out)} widgets built before these left out, to fit: a page on top is built after those under it`,
            ]
          : []),
        ...lines,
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
