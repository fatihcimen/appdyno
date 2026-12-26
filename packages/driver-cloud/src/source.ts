import { createHash } from 'node:crypto';
import { xmlAttributes, xmlTags } from '@appdyno/core';
import { NODE_FLAGS, type Tree, type WireNode, type WireWindow } from '@appdyno/protocol';

/** An element of a page source: its tag, its attributes, and its parent's place in the list, -1 for the root. */
export type SourceElement = {
  tag: string;
  parent: number;
  /** An attribute's value; none where it is absent or empty. */
  of(name: string): string | undefined;
  is(name: string): boolean;
};

/** Every element of a page source, breadth first, as this tool's own agents send their nodes. */
export function elementsOf(xml: string): SourceElement[] {
  const found: { tag: string; attrs: Map<string, string>; parent: number; depth: number }[] = [];
  const open: number[] = [];
  for (const tag of xmlTags(xml)) {
    if (tag.startsWith('?') || tag.startsWith('!')) continue;
    if (tag.startsWith('/')) {
      open.pop();
      continue;
    }
    const name = /^[^\s/>]+/.exec(tag)?.[0] ?? '';
    const at = found.push({
      tag: name,
      attrs: xmlAttributes(tag, name.length),
      parent: open.at(-1) ?? -1,
      depth: open.length,
    });
    if (!tag.endsWith('/')) open.push(at - 1);
  }
  const order = found.map((_, i) => i).sort((a, b) => depthOf(a) - depthOf(b) || a - b);
  function depthOf(i: number) {
    return found[i]?.depth ?? 0;
  }
  const place = new Map(order.map((was, now) => [was, now]));
  return order.flatMap((was) => {
    const e = found[was];
    if (!e) return [];
    return {
      tag: e.tag,
      parent: place.get(e.parent) ?? -1,
      of: (attr: string) => e.attrs.get(attr) || undefined,
      is: (attr: string) => e.attrs.get(attr) === 'true',
    };
  });
}

const F = NODE_FLAGS;
const ACTS = F.clickable | F.editable | F.checkable | F.scrollable;

/** The flags whose word is true. */
export const flagsOf = (said: Partial<Record<keyof typeof NODE_FLAGS, boolean>>) =>
  Object.entries(said).reduce(
    (f, [name, on]) => (on ? f | F[name as keyof typeof NODE_FLAGS] : f),
    0,
  );

const shown = ({ f, b }: WireNode) => (f & F.visible) !== 0 && b[2] > b[0] && b[3] > b[1];

/**
 * A digest of the layout, as this tool's agents make one: each shown element's type, id and place, and never its words,
 * as a clock on a still screen goes on. A plain text's width follows its words, so its height alone counts.
 */
export function layoutHash(nodes: WireNode[]) {
  const said = nodes.filter(shown).map((n) => {
    const words = (n.f & ACTS) === 0 && (n.t ?? n.d) !== undefined;
    return `${n.c}#${n.id ?? ''}@${(words ? [n.b[1], n.b[3]] : n.b).join()}`;
  });
  return createHash('sha256').update(said.join(';')).digest('hex').slice(0, 16);
}

/** The tree of a read; `counted`: whether a window's nodes are part of the layout, as a keyboard's are not. */
export const treeOf = (
  windows: WireWindow[],
  nodes: WireNode[],
  elapsedMs: number,
  counted: (w: WireWindow) => boolean = () => true,
): Tree => ({
  windows,
  nodes,
  truncated: false,
  elapsedMs,
  hash: layoutHash(
    nodes.filter((n) => {
      const w = windows[n.w];
      return !!w && counted(w);
    }),
  ),
});
