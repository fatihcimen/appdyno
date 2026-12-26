import { DeviceError } from '@appdyno/protocol';
import { z } from 'zod';

/**
 * A node of a design's frame that a screen is compared with, its box from the frame's top left in the frame's own units.
 * Every field but the id, the type and the box may be missing: a source that gives no colours or fonts compares none.
 */
export type DesignNode = {
  id: string;
  name?: string;
  /** Figma's node type as its REST API writes it: TEXT, INSTANCE, FRAME, RECTANGLE… */
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** A text's words. */
  text?: string;
  /** A shape's solid ground, `#RRGGBB`. */
  fill?: string;
  /** A text's colour, `#RRGGBB`. */
  ink?: string;
  fontSize?: number;
  fontWeight?: number;
  /** The name of the style its colour comes from, as `Brand/Primary`. */
  style?: string;
  /** What it paints is no one colour: a gradient, a picture, or a paint or layer seen through. */
  mixed?: true;
};

/** What a source may give none of, said so in the answer instead of passed over. */
export type DesignLack = 'fills' | 'fonts' | 'texts';

export type DesignFrame = {
  /** `fill`: the frame's own ground, `#RRGGBB`, where it is one solid paint. */
  frame: { name: string; width: number; height: number; url?: string; fill?: string };
  nodes: DesignNode[];
  lacks: DesignLack[];
  /** Attributes the source had that were not read: a format that changed is seen, never misread. */
  unread: string[];
};

/** More than this is a page or a whole file, where one frame was meant. */
export const MOST_NODES = 5_000;

/** The system's own parts a design draws: never compared, as the screen's are not. */
export const SYSTEM_PART = /^(status ?bar|home ?indicator|keyboard)\b/i;

const HEX = /^#[0-9a-f]{6}$/i;
const OwnNode = z
  .object({
    id: z.string().min(1).max(200),
    name: z.string().max(500).optional(),
    type: z.string().min(1).max(40),
    x: z.number(),
    y: z.number(),
    w: z.number().nonnegative(),
    h: z.number().nonnegative(),
    text: z.string().max(5_000).optional(),
    fill: z.string().regex(HEX, '#RRGGBB').optional(),
    ink: z.string().regex(HEX, '#RRGGBB').optional(),
    fontSize: z.number().positive().optional(),
    fontWeight: z.number().positive().optional(),
    style: z.string().max(200).optional(),
    mixed: z.literal(true).optional(),
  })
  .strict();
/** appdyno's own frame, which an agent with Figma tools of its own, or any tool, writes. */
export const OwnFrame = z
  .object({
    frame: z
      .object({
        name: z.string().max(500),
        width: z.number().positive(),
        height: z.number().positive(),
        url: z.string().max(2_000).optional(),
        fill: z.string().regex(HEX, '#RRGGBB').optional(),
      })
      .strict(),
    nodes: z.array(OwnNode).max(MOST_NODES),
  })
  .strict();

/** What the nodes give none of. */
export const lacksOf = (nodes: DesignNode[]): DesignLack[] => [
  ...(nodes.some((n) => n.fill || n.ink) ? [] : ['fills' as const]),
  ...(nodes.some((n) => n.fontSize) ? [] : ['fonts' as const]),
  ...(nodes.some((n) => n.text) ? [] : ['texts' as const]),
];

const refused = (why: string) =>
  new DeviceError(
    'INVALID_ARGUMENT',
    `${why}: a design is a Figma frame's nodes JSON (GET /v1/files/:key/nodes), the XML of Figma's get_metadata, or appdyno's frame JSON`,
  );

type Json = Record<string, unknown>;
const record = (v: unknown): Json | undefined =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Json) : undefined;
const records = (v: unknown): Json[] =>
  Array.isArray(v) ? v.flatMap<Json>((x: unknown) => record(x) ?? []) : [];
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
const byte = (c: number) =>
  Math.round(Math.min(1, Math.max(0, c)) * 255)
    .toString(16)
    .padStart(2, '0');

/** The colour a node's fills show on top, where it is one solid paint and opaque: one seen through is not compared. */
function solidOf(fills: unknown): string | undefined {
  const top = records(fills)
    .filter((p) => p.visible !== false)
    .at(-1);
  const c = record(top?.color);
  if (top?.type !== 'SOLID' || !c) return undefined;
  const alpha = (num(c.a) ?? 1) * (num(top.opacity) ?? 1);
  const [r, g, b] = [num(c.r), num(c.g), num(c.b)];
  if (alpha < 0.99 || r === undefined || g === undefined || b === undefined) return undefined;
  return `#${byte(r)}${byte(g)}${byte(b)}`.toUpperCase();
}

/** Whether a node paints anything: a visible paint that is not wholly clear. */
const painted = (fills: unknown) =>
  records(fills).some((p) => p.visible !== false && (num(p.opacity) ?? 1) > 0);

const boxOf = (n: Json) => {
  const b = record(n.absoluteBoundingBox);
  const [x, y, w, h] = [num(b?.x), num(b?.y), num(b?.width), num(b?.height)];
  return x === undefined || y === undefined || w === undefined || h === undefined
    ? undefined
    : { x, y, w, h };
};

/**
 * One node of Figma's REST document, from the frame's top left, with the name of the style its colour comes from.
 * `through`: how opaque what holds it is, a layer seen through making its paint no one colour.
 */
function restNode(
  n: Json,
  at: { x: number; y: number },
  styles: Json,
  through: number,
): DesignNode | undefined {
  const box = boxOf(n);
  const id = str(n.id);
  if (!box || !id) return undefined;
  const type = str(n.type) ?? 'NODE';
  const node: DesignNode = { id, type, x: box.x - at.x, y: box.y - at.y, w: box.w, h: box.h };
  const name = str(n.name);
  if (name) node.name = name;
  const paint = solidOf(n.fills);
  if (painted(n.fills) && (!paint || through * (num(n.opacity) ?? 1) < 0.99)) node.mixed = true;
  const style = str(record(styles[str(record(n.styles)?.fill) ?? ''])?.name);
  if (style) node.style = style;
  if (type !== 'TEXT') {
    if (paint) node.fill = paint;
    return node;
  }
  const text = str(n.characters);
  const font = record(n.style);
  if (text) node.text = text;
  if (paint) node.ink = paint;
  const size = num(font?.fontSize);
  const weight = num(font?.fontWeight);
  if (size) node.fontSize = size;
  if (weight) node.fontWeight = weight;
  return node;
}

/** A frame from one node of Figma's REST document and its subtree; a hidden node and what it holds are left out. */
export function frameOfRest(doc: Json, styles: Json = {}, url?: string): DesignFrame {
  const box = boxOf(doc);
  if (!box) throw refused('the node has no absoluteBoundingBox');
  const nodes: DesignNode[] = [];
  // each with how opaque what holds it is
  const seen = num(doc.opacity) ?? 1;
  const stack = records(doc.children)
    .reverse()
    .map((c): [Json, number] => [c, seen]);
  for (let top = stack.pop(); top; top = stack.pop()) {
    const [n, through] = top;
    if (n.visible === false || SYSTEM_PART.test(str(n.name) ?? '')) continue;
    const node = restNode(n, box, styles, through);
    if (node) nodes.push(node);
    if (nodes.length > MOST_NODES) throw refused(`more than ${MOST_NODES} nodes: give one frame`);
    // one by one: a node of more children than a call takes arguments is refused by the count, not by the stack
    const inner = through * (num(n.opacity) ?? 1);
    for (const child of records(n.children).reverse()) stack.push([child, inner]);
  }
  const fill = solidOf(doc.fills);
  return {
    frame: {
      name: str(doc.name) ?? 'Frame',
      width: box.w,
      height: box.h,
      ...(url && { url }),
      ...(fill && { fill }),
    },
    nodes,
    lacks: lacksOf(nodes),
    unread: [],
  };
}

/** The frame of a REST nodes answer: the one asked for by its id, or the only one it holds. */
function frameOfNodes(answer: Json, nodeId?: string, url?: string): DesignFrame {
  const all = record(answer.nodes) ?? {};
  const ids = Object.keys(all);
  const id = nodeId ?? (ids.length === 1 ? ids[0] : undefined);
  const entry = record(all[id ?? '']);
  const doc = record(entry?.document);
  if (!doc)
    throw refused(
      id
        ? `the answer holds no node ${id}, only ${ids.join(', ') || 'none'}`
        : `the answer holds ${ids.length} nodes, ${ids.join(', ')}: say which by node`,
    );
  return frameOfRest(doc, record(entry?.styles), url);
}

/**
 * A design's frame from the JSON of a file: appdyno's own shape, Figma's REST nodes answer, or one node of its document.
 * `nodeId` picks a frame out of an answer that holds more than one, `url` is kept for the links an answer gives.
 */
export function frameOfJson(value: unknown, nodeId?: string, url?: string): DesignFrame {
  const v = record(value);
  if (!v) throw refused('the JSON is not an object');
  if (Array.isArray(v.nodes)) {
    const own = OwnFrame.safeParse(v);
    if (!own.success)
      throw refused(`appdyno's frame JSON: ${own.error.issues[0]?.message ?? 'not readable'}`);
    const nodes = own.data.nodes.filter((n) => !SYSTEM_PART.test(n.name ?? ''));
    return { frame: own.data.frame, nodes, lacks: lacksOf(nodes), unread: [] };
  }
  if (record(v.nodes)) return frameOfNodes(v, nodeId, url);
  if (v.absoluteBoundingBox) return frameOfRest(v, {}, url);
  throw refused('the JSON is none of these');
}

/** A Figma link's file and node: `node-id=5-3` is the API's `5:3`, and a branch's link names the branch's own file. */
export function figmaLink(link: string): { fileKey: string; nodeId?: string } | undefined {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' || !['figma.com', 'www.figma.com'].includes(url.hostname))
    return undefined;
  const [kind, key, branch, branchKey] = url.pathname.split('/').filter(Boolean);
  if (!kind || !['design', 'file', 'proto'].includes(kind)) return undefined;
  const fileKey = branch === 'branch' && branchKey ? branchKey : key;
  if (!fileKey || !/^[A-Za-z0-9]{8,64}$/.test(fileKey)) return undefined;
  const node = url.searchParams.get('node-id')?.replace(/-/g, ':');
  return node && /^[\w:;]{1,200}$/.test(node) ? { fileKey, nodeId: node } : { fileKey };
}

/** The link of one node of a frame given by its link, for a person to open it in Figma. */
export function nodeLink(frameUrl: string | undefined, nodeId: string): string | undefined {
  if (!frameUrl || !figmaLink(frameUrl)) return undefined;
  const url = new URL(frameUrl);
  url.searchParams.set('node-id', nodeId.replace(/:/g, '-'));
  return url.toString();
}
