import { DeviceError } from '@appdyno/protocol';
import { type DesignFrame, type DesignNode, lacksOf, MOST_NODES, SYSTEM_PART } from './frame.js';

const space = (c: string) => c === ' ' || c === '\n' || c === '\t' || c === '\r';

/** Each tag's text between `<` and `>`, read in one pass: a quoted `>` is held to its quote's end, a comment passed over. */
export function tagsOf(xml: string): string[] {
  const tags: string[] = [];
  let i = 0;
  for (;;) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) return tags;
    if (xml.startsWith('<!--', lt)) {
      const end = xml.indexOf('-->', lt + 4);
      if (end < 0) return tags;
      i = end + 3;
      continue;
    }
    let j = lt + 1;
    let quote = '';
    for (; j < xml.length; j++) {
      const c = xml.charAt(j);
      if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '>') break;
    }
    // a tag never closed ends the text
    if (j >= xml.length) return tags;
    tags.push(xml.slice(lt + 1, j));
    i = j + 1;
  }
}

const ENTITY: Partial<Record<string, string>> = {
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  amp: '&',
};
const unescape = (s: string) =>
  s.includes('&')
    ? s.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,4});/gi, (whole, e: string) => {
        const code = /^#x/i.test(e)
          ? parseInt(e.slice(2), 16)
          : e.startsWith('#')
            ? Number(e.slice(1))
            : NaN;
        if (Number.isNaN(code)) return ENTITY[e.toLowerCase()] ?? whole;
        return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
      })
    : s;

/** A tag's attributes after its name, quoted or not, in one pass; one named twice keeps its last value. */
export function attributesOf(tag: string, from: number): Map<string, string> {
  const out = new Map<string, string>();
  const n = tag.length;
  let i = from;
  while (i < n) {
    while (i < n && space(tag.charAt(i))) i++;
    const start = i;
    while (i < n && !space(tag.charAt(i)) && !'=/>'.includes(tag.charAt(i))) i++;
    const key = tag.slice(start, i);
    while (i < n && space(tag.charAt(i))) i++;
    if (tag.charAt(i) !== '=') {
      if (key) out.set(key, '');
      // a stray `/` or `>` is stepped over, so that each turn moves on
      if (i === start) i++;
      continue;
    }
    i++;
    while (i < n && space(tag.charAt(i))) i++;
    const quote = tag.charAt(i);
    let value: string;
    if (quote === '"' || quote === "'") {
      const end = tag.indexOf(quote, i + 1);
      const stop = end < 0 ? n : end;
      value = tag.slice(i + 1, stop);
      i = stop + 1;
    } else {
      const begin = i;
      while (i < n && !space(tag.charAt(i))) i++;
      value = tag.slice(begin, i);
    }
    if (key) out.set(key, unescape(value));
  }
  return out;
}

/** The attributes read; any other is named in the frame's `unread`. */
const KNOWN = new Set(['id', 'name', 'x', 'y', 'width', 'height', 'type', 'visible', 'hidden']);
/** Elements around a frame, never one. */
const WRAPPERS = new Set(['DOCUMENT', 'CANVAS', 'PAGE']);
/** Figma places a group's children from the frame around the group, not from the group. */
const NO_ORIGIN = new Set(['GROUP', 'BOOLEAN_OPERATION']);

type Raw = { type: string; attrs: Map<string, string>; parent: number; hidden: boolean };
const numOf = (r: Raw | undefined, key: string) => {
  const v = r?.attrs.get(key);
  const n = v === undefined || v === '' ? NaN : Number(v);
  return Number.isFinite(n) ? n : undefined;
};
const refused = (why: string) =>
  new DeviceError('INVALID_ARGUMENT', `the XML of Figma's get_metadata: ${why}`);

/** Each element in the order written, with its parent's place in that order. */
function rawsOf(xml: string): Raw[] {
  const raws: Raw[] = [];
  const open: number[] = [];
  for (const body of tagsOf(xml)) {
    const first = body.charAt(0);
    if (first === '?' || first === '!') continue;
    if (first === '/') {
      open.pop();
      continue;
    }
    const closes = body.endsWith('/');
    const inner = closes ? body.slice(0, -1) : body;
    let end = 0;
    while (end < inner.length && !space(inner.charAt(end))) end++;
    const attrs = attributesOf(inner, end);
    const parent = open.at(-1) ?? -1;
    const hidden =
      (raws[parent]?.hidden ?? false) ||
      attrs.get('visible') === 'false' ||
      attrs.get('hidden') === 'true' ||
      SYSTEM_PART.test(attrs.get('name') ?? '');
    const type = (attrs.get('type') ?? inner.slice(0, end)).toUpperCase().replace(/-/g, '_');
    raws.push({ type, attrs, parent, hidden });
    if (raws.length > MOST_NODES) throw refused(`more than ${MOST_NODES} elements: give one frame`);
    if (!closes) open.push(raws.length - 1);
  }
  return raws;
}

/**
 * A design's frame from the XML Figma's MCP `get_metadata` writes: ids, names, types, positions and sizes, no colours,
 * fonts or words. Its attributes are not documented: those read are Figma's own names, and any other is named.
 * shortcut: positions are taken as Figma's plugin places a node, from its parent (a group's from the frame around it),
 * unless the frame's children fit it only from the page's origin; checked against one real answer before 1.6.0.
 */
export function frameOfMetadata(xml: string, url?: string): DesignFrame {
  const raws = rawsOf(xml);
  const at = raws.findIndex(
    (r) =>
      !WRAPPERS.has(r.type) && numOf(r, 'width') !== undefined && numOf(r, 'height') !== undefined,
  );
  const frame = raws[at];
  if (!frame) throw refused('no element has a width and a height');
  const [fx, fy, width, height] = ['x', 'y', 'width', 'height'].map(
    (k) => numOf(frame, k) ?? 0,
  ) as [number, number, number, number];
  const fits = (ox: number, oy: number) =>
    raws.filter((r) => {
      const [x, y] = [numOf(r, 'x') ?? 0, numOf(r, 'y') ?? 0];
      return r.parent === at && x >= ox && x <= ox + width && y >= oy && y <= oy + height;
    }).length;
  const fromPage = (fx !== 0 || fy !== 0) && fits(fx, fy) > fits(0, 0);
  const place = new Map<number, [number, number]>([[at, [0, 0]]]);
  const nodes: DesignNode[] = [];
  const unread = new Set<string>();
  for (let i = at + 1; i < raws.length; i++) {
    const r = raws[i];
    // the elements written after the frame and outside it end it
    let up = r?.parent ?? -1;
    while (up > at) up = raws[up]?.parent ?? -1;
    if (!r || up !== at) break;
    const [x, y] = [numOf(r, 'x') ?? 0, numOf(r, 'y') ?? 0];
    let origin = r.parent;
    while (origin !== at && NO_ORIGIN.has(raws[origin]?.type ?? ''))
      origin = raws[origin]?.parent ?? at;
    const [ox, oy] = place.get(origin) ?? [0, 0];
    const here: [number, number] = fromPage ? [x - fx, y - fy] : [ox + x, oy + y];
    place.set(i, here);
    const [id, w, h] = [r.attrs.get('id'), numOf(r, 'width'), numOf(r, 'height')];
    if (r.hidden || !id || w === undefined || h === undefined) continue;
    for (const key of r.attrs.keys()) if (!KNOWN.has(key)) unread.add(key);
    const name = r.attrs.get('name');
    nodes.push({ id, type: r.type, x: here[0], y: here[1], w, h, ...(name && { name }) });
  }
  return {
    frame: {
      name: frame.attrs.get('name') ?? 'Frame',
      width,
      height,
      ...(url && { url }),
    },
    nodes,
    lacks: lacksOf(nodes),
    unread: [...unread].sort((a, b) => a.localeCompare(b)),
  };
}
