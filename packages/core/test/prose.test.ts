import { NODE_FLAGS, type Tree, type WireNode } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { buildScreen, renderFolded, selectIn } from '../src/screen/index.js';
import { plainScreen } from './plain-screen.js';

type Spec = {
  c: string;
  t?: string;
  d?: string;
  b: [number, number, number, number];
  f?: number;
  kids?: Spec[];
};

const SHOWN = NODE_FLAGS.visible | NODE_FLAGS.enabled;
const LINK = SHOWN | NODE_FLAGS.clickable;

/** A tree as an agent sends one, breadth first: a paragraph's footnote comes after the words beside it. */
function tree(root: Spec): Tree {
  const nodes: WireNode[] = [];
  const queue: { s: Spec; p: number }[] = [{ s: root, p: -1 }];
  while (queue.length) {
    const { s, p } = queue.shift() as { s: Spec; p: number };
    const i = nodes.length;
    nodes.push({
      p,
      w: 0,
      c: s.c,
      ...(s.t && { t: s.t }),
      ...(s.d && { d: s.d }),
      b: s.b,
      f: s.f ?? SHOWN,
    });
    for (const k of s.kids ?? []) queue.push({ s: k, p: i });
  }
  const windows = [{ type: 1, pkg: 'dev.app', layer: 0, b: root.b, active: true, focused: true }];
  return { windows, nodes, truncated: false, elapsedMs: 0, hash: 'web' };
}

const text = (t: string, b: Spec['b']): Spec => ({ c: 'TextView', t, b });
const link = (d: string, b: Spec['b']): Spec => ({ c: 'View', d, b, f: LINK, kids: [text(d, b)] });

/** A page of two paragraphs under a heading, the first with a footnote in a wrapper of its own, and a button. */
const page = tree({
  c: 'android.webkit.WebView',
  b: [0, 0, 400, 800],
  kids: [
    {
      c: 'View',
      b: [0, 0, 400, 40],
      f: SHOWN | NODE_FLAGS.heading,
      kids: [{ c: 'TextView', t: 'Names', b: [10, 5, 110, 35], f: SHOWN | NODE_FLAGS.heading }],
    },
    {
      c: 'View',
      b: [0, 50, 400, 150],
      kids: [
        text('Istanbul', [10, 50, 80, 70]),
        text(',', [80, 50, 85, 70]),
        { c: 'View', b: [85, 48, 105, 62], kids: [link('[b]', [85, 48, 105, 62])] },
        text(' historically known as', [105, 50, 380, 70]),
        link('Constantinople', [10, 80, 150, 100]),
        text(', is the largest city.', [150, 80, 390, 100]),
      ],
    },
    {
      c: 'View',
      b: [0, 160, 400, 200],
      kids: [text('A second one, ', [10, 160, 200, 180]), link('more', [200, 160, 250, 180])],
    },
    { c: 'Button', t: 'Search', b: [10, 220, 110, 260], f: LINK },
    { c: 'View', b: [0, 280, 400, 300], kids: [link('Alone', [10, 280, 80, 300])] },
  ],
});

describe('a web page read as paragraphs', () => {
  const screen = buildScreen(page, { port: plainScreen });
  const said = renderFolded(screen.list, undefined, screen.prose);
  const refOf = (label: string) => selectIn(screen.list, { text: label })[0]?.ref ?? '';

  it('says the texts and links of one block as one line, in the order the page has them', () => {
    expect(said).toContain(
      `p 200,74 "Istanbul," ${refOf('[b]')} "[b]" "historically known as" ${refOf('Constantinople')} "Constantinople" ", is the largest city."`,
    );
    expect(said).toContain(`p 130,170 "A second one," ${refOf('more')} "more"`);
    expect(said.split('\n').filter((l) => l.includes('historically'))).toHaveLength(1);
  });

  it('keeps a heading, a control and a lone link on lines of their own', () => {
    expect(said).toMatch(/^@\S+ heading "Names" 60,20 web$/m);
    expect(said).not.toMatch(/text "Names"/);
    expect(said).toMatch(/^@\S+ button "Search" 60,240 clickable web$/m);
    expect(said).toMatch(/^@\S+ tappable "Alone" 45,290 clickable web$/m);
  });

  it('keeps the list whole: a selector still finds each text and link inside a paragraph', () => {
    expect(selectIn(screen.list, { text: 'historically known as' })).toHaveLength(1);
    expect(selectIn(screen.list, { text: 'Constantinople', role: 'tappable' })).toHaveLength(1);
    expect(said.split('\n')[0]).toBe(
      `${screen.list.length} elements: ref role "label" x,y flags; 12 folded in, by selector; p x,y "words" ref "link": a web paragraph`,
    );
  });

  it('says a heading where the page has it, between the paragraphs before and under it', () => {
    // the list's breadth-first order put the heading, nearer the page's root, before both
    const block = (y: number, words: string[]): Spec => ({
      c: 'View',
      b: [0, y, 400, y + 80],
      kids: [
        {
          c: 'View',
          b: [0, y, 400, y + 80],
          kids: words.map((w, k) => text(w, [10, y + 10 + k * 30, 200, y + 30 + k * 30])),
        },
      ],
    });
    const heading: Spec = {
      c: 'View',
      b: [0, 120, 400, 160],
      f: SHOWN | NODE_FLAGS.heading,
      kids: [
        { c: 'TextView', t: 'Origins', b: [10, 125, 110, 155], f: SHOWN | NODE_FLAGS.heading },
      ],
    };
    const deep = buildScreen(
      tree({
        c: 'android.webkit.WebView',
        b: [0, 0, 400, 800],
        kids: [
          block(0, ['Words before', 'the heading.']),
          heading,
          block(170, ['Words under', 'it.']),
        ],
      }),
      { port: plainScreen },
    );
    const lines = renderFolded(deep.list, undefined, deep.prose).split('\n');
    const at = (words: string) => lines.findIndex((l) => l.includes(words));
    expect(at('heading "Origins"')).toBeGreaterThan(at('"Words before the heading."'));
    expect(at('heading "Origins"')).toBeLessThan(at('"Words under it."'));
  });

  it("keeps the cells of a table's row apart, whose boxes touch, and a cell's own words as they are", () => {
    // a league table on a phone: "10", "6", "4", "+0.577" were said as "1064+0.577"
    const row = (y: number, ...cells: Spec[]): Spec => ({
      c: 'View',
      b: [0, y, 400, y + 40],
      kids: cells,
    });
    const table = (c: string) =>
      tree({
        c: 'android.webkit.WebView',
        b: [0, 0, 400, 800],
        kids: [
          {
            c,
            b: [0, 0, 400, 40],
            kids: [
              row(
                0,
                text('Blues', [0, 0, 100, 40]),
                text('10', [99, 0, 140, 40]),
                text('6', [139, 0, 180, 40]),
                {
                  c: 'View',
                  b: [179, 0, 280, 40],
                  kids: [text('+0', [180, 0, 200, 40]), text('.577', [200, 0, 250, 40])],
                },
              ),
            ],
          },
        ],
      });
    const said = (t: Tree) => {
      const s = buildScreen(t, { port: plainScreen });
      return renderFolded(s.list, undefined, s.prose);
    };
    expect(said(table('android.widget.GridView'))).toContain('"Blues 10 6 +0.577"');
    // boxes that touch in any other block are one word in parts
    expect(said(table('View'))).toContain('"Blues106+0.577"');
  });

  it('reads a table row by row with a link beside it, which closed all its rows into one line', () => {
    const row = (y: number, ...cells: Spec[]): Spec => ({
      c: 'View',
      b: [0, y, 400, y + 40],
      kids: cells,
    });
    const table = {
      c: 'android.widget.GridView',
      b: [0, 0, 400, 80] as Spec['b'],
      kids: [
        row(0, text('Blues', [0, 0, 100, 40]), text('10', [99, 0, 140, 40])),
        row(40, text('Reds', [0, 40, 100, 80]), text('6', [99, 40, 140, 80])),
      ],
    };
    const more = link('All the tables', [0, 90, 200, 110]);
    for (const kids of [
      [table, more],
      [link('Fixtures', [0, 0, 100, 20]), table],
    ]) {
      const s = buildScreen(
        tree({
          c: 'android.webkit.WebView',
          b: [0, 0, 400, 800],
          kids: [{ c: 'View', b: [0, 0, 400, 200], kids }],
        }),
        { port: plainScreen },
      );
      const said = renderFolded(s.list, undefined, s.prose);
      expect(said).toContain('"Blues 10"');
      expect(said).toContain('"Reds 6"');
    }
  });

  it('ties no link to one that ends above it, as the button under a picture and the link in its corner', () => {
    const banner = tree({
      c: 'android.webkit.WebView',
      b: [0, 0, 400, 800],
      kids: [
        {
          c: 'View',
          b: [0, 0, 400, 800],
          kids: [link('Apply now', [130, 460, 240, 480]), link('Play', [370, 100, 390, 120])],
        },
        {
          c: 'View',
          b: [0, 500, 400, 560],
          kids: [text('Read ', [10, 510, 60, 530]), link('the terms', [60, 505, 140, 525])],
        },
      ],
    });
    const { list, prose } = buildScreen(banner, { port: plainScreen });
    const lines = renderFolded(list, undefined, prose).split('\n');
    expect(lines.filter((l) => l.startsWith('p '))).toHaveLength(1);
    expect(lines.find((l) => l.startsWith('p '))).toContain('"Read" @');
    expect(lines.filter((l) => /"(Apply now|Play)"/.test(l))).toHaveLength(2);
  });

  it('says nothing new of a screen with no web view', () => {
    const native = buildScreen(
      tree({ c: 'FrameLayout', b: [0, 0, 400, 800], kids: [text('Hello', [0, 0, 100, 20])] }),
      { port: plainScreen },
    );
    expect(native.prose).toEqual({ paragraphs: [], held: [] });
    expect(renderFolded(native.list, undefined, native.prose)).not.toContain('paragraph');
  });
});
