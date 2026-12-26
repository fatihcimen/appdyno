import { describe, expect, it } from 'vitest';
import { fastest, LONG, QUICK_MS } from '@appdyno/testing/one-pass.js';
import {
  deltaE2000,
  figmaLink,
  frameOfJson,
  frameOfText,
  labOf,
  nodeLink,
} from '../src/design/index.js';
import { attributesOf, frameOfMetadata, tagsOf } from '../src/design/frame-xml.js';

// written from Figma's documented shapes, with a made-up file key: no unit test calls Figma
const KEY = 'AbCdEf1234567890';
const LINK = `https://www.figma.com/design/${KEY}/App?node-id=1-2`;

describe('how far apart two colours look', () => {
  it("gives CIEDE2000 as Sharma, Wu and Dalal's published pairs have it", () => {
    expect(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 3);
    expect(deltaE2000([50, 0, 0], [50, -1, 2])).toBeCloseTo(2.3669, 3);
    expect(deltaE2000([50, 2.5, 0], [73, 25, -18])).toBeCloseTo(27.1492, 3);
    expect(deltaE2000([60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387])).toBeCloseTo(
      1.2644,
      3,
    );
  });

  it('reads #RRGGBB as L*a*b* of D65, and nothing else', () => {
    const white = labOf('#FFFFFF');
    expect(white?.[0]).toBeCloseTo(100, 1);
    expect(Math.abs(white?.[1] ?? 1)).toBeLessThan(0.05);
    expect(labOf('#000000')?.[0]).toBeCloseTo(0, 3);
    expect([labOf('#FFF'), labOf('red'), labOf('#GGGGGG')]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe("a Figma link's file and node", () => {
  it("reads node-id 1-2 as the API's 1:2, and a branch's link as the branch's file", () => {
    expect(figmaLink(LINK)).toEqual({ fileKey: KEY, nodeId: '1:2' });
    expect(figmaLink(`https://figma.com/design/${KEY}/branch/Br4nchKey99/App`)).toEqual({
      fileKey: 'Br4nchKey99',
    });
    expect(figmaLink(`https://www.figma.com/file/${KEY}/App?node-id=I5-3;4-2`)).toEqual({
      fileKey: KEY,
      nodeId: 'I5:3;4:2',
    });
  });

  it('takes no other host, no plain http, no board and nothing that is not a link', () => {
    for (const link of [
      `http://www.figma.com/design/${KEY}/App`,
      `https://figma.com.example/design/${KEY}/App`,
      `https://www.figma.com/board/${KEY}/Board`,
      `https://www.figma.com/design/short/App`,
      'figma.com/design',
    ])
      expect(figmaLink(link), link).toBeUndefined();
  });

  it('links one node of a frame given by its link, and none of a frame given by a file', () => {
    expect(nodeLink(LINK, '12:34')).toBe(`https://www.figma.com/design/${KEY}/App?node-id=12-34`);
    expect(nodeLink(undefined, '12:34')).toBeUndefined();
  });
});

const own = {
  frame: { name: 'Login', width: 393, height: 852 },
  nodes: [
    { id: '1:1', name: 'Status Bar', type: 'INSTANCE', x: 0, y: 0, w: 393, h: 54 },
    { id: '1:3', type: 'TEXT', x: 24, y: 100, w: 200, h: 34, text: 'Welcome', fontSize: 28 },
  ],
};

describe("appdyno's own frame", () => {
  it('reads its nodes, leaves the status bar out and says what it gives none of', () => {
    const f = frameOfJson(own);
    expect(f.nodes.map((n) => n.id)).toEqual(['1:3']);
    expect(f.lacks).toEqual(['fills']);
    expect(f.frame).toEqual({ name: 'Login', width: 393, height: 852 });
  });

  it('refuses a field it does not know, a colour not #RRGGBB, and says so', () => {
    const typo = { ...own, nodes: [{ ...own.nodes[1], fontsize: 28 }] };
    expect(() => frameOfJson(typo)).toThrow(/appdyno's frame JSON: .*fontsize/);
    const red = { ...own, nodes: [{ ...own.nodes[1], ink: 'red' }] };
    expect(() => frameOfJson(red)).toThrow(/#RRGGBB/);
  });
});

/** A REST nodes answer of one frame, as `GET /v1/files/:key/nodes?ids=1:2` gives it. */
const rest = {
  name: 'App',
  nodes: {
    '1:2': {
      document: {
        id: '1:2',
        name: 'Login',
        type: 'FRAME',
        absoluteBoundingBox: { x: 1000, y: 500, width: 393, height: 852 },
        children: [
          {
            id: '1:1',
            name: 'Status Bar',
            type: 'INSTANCE',
            absoluteBoundingBox: { x: 1000, y: 500, width: 393, height: 54 },
            children: [
              {
                id: '1:9',
                name: '9:41',
                type: 'TEXT',
                characters: '9:41',
                absoluteBoundingBox: { x: 1020, y: 510, width: 40, height: 20 },
              },
            ],
          },
          {
            id: '1:4',
            name: 'Button',
            type: 'INSTANCE',
            absoluteBoundingBox: { x: 1024, y: 1110, width: 345, height: 50 },
            fills: [{ type: 'SOLID', color: { r: 0.1019, g: 0.451, b: 0.9098, a: 1 } }],
            styles: { fill: 'S:1' },
            children: [
              {
                id: '1:5',
                name: 'Sign in',
                type: 'TEXT',
                characters: 'Sign in',
                absoluteBoundingBox: { x: 1150, y: 1124, width: 93, height: 22 },
                fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }],
                style: { fontSize: 17, fontWeight: 600 },
              },
            ],
          },
          {
            id: '1:6',
            name: 'Veil',
            type: 'RECTANGLE',
            absoluteBoundingBox: { x: 1000, y: 700, width: 393, height: 100 },
            fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0, a: 1 }, opacity: 0.4 }],
          },
          {
            id: '1:7',
            name: 'Hidden',
            type: 'FRAME',
            visible: false,
            absoluteBoundingBox: { x: 1000, y: 800, width: 393, height: 40 },
            children: [
              {
                id: '1:8',
                type: 'TEXT',
                characters: 'Never',
                absoluteBoundingBox: { x: 1000, y: 800, width: 50, height: 20 },
              },
            ],
          },
        ],
      },
      styles: { 'S:1': { key: 'k1', name: 'Brand/Primary', styleType: 'FILL' } },
    },
  },
};

describe("Figma's REST nodes answer", () => {
  it("places each node from the frame's top left, with its words, colours, font and style", () => {
    const f = frameOfJson(rest, undefined, LINK);
    expect(f.frame).toEqual({ name: 'Login', width: 393, height: 852, url: LINK });
    expect(f.nodes).toEqual([
      {
        id: '1:4',
        name: 'Button',
        type: 'INSTANCE',
        x: 24,
        y: 610,
        w: 345,
        h: 50,
        fill: '#1A73E8',
        style: 'Brand/Primary',
      },
      {
        id: '1:5',
        name: 'Sign in',
        type: 'TEXT',
        x: 150,
        y: 624,
        w: 93,
        h: 22,
        text: 'Sign in',
        ink: '#FFFFFF',
        fontSize: 17,
        fontWeight: 600,
      },
      // a ground seen through is no colour of its own, and is marked: what a text over it stands on is not told
      { id: '1:6', name: 'Veil', type: 'RECTANGLE', x: 0, y: 200, w: 393, h: 100, mixed: true },
    ]);
    expect(f.lacks).toEqual([]);
  });

  it("picks the frame by the link's node, and refuses to guess among several", () => {
    const two = { nodes: { ...rest.nodes, '9:9': rest.nodes['1:2'] } };
    expect(frameOfJson(two, '1:2').frame.name).toBe('Login');
    expect(() => frameOfJson(two)).toThrow(/holds 2 nodes, 1:2, 9:9: say which by node:/);
    expect(() => frameOfJson(two, '7:7')).toThrow(/holds no node 7:7, only 1:2, 9:9/);
  });

  it('reads one node of the document as well, and refuses JSON that is none of these', () => {
    expect(frameOfJson(rest.nodes['1:2'].document).nodes).toHaveLength(3);
    expect(() => frameOfJson({ document: {} })).toThrow(/INVALID|none of these/);
    expect(() => frameOfText('{"a":')).toThrow(/this is neither/);
  });
});

/** As Figma's MCP `get_metadata` writes an outline: its attribute names are not documented, so one is unknown here. */
const XML = `<?xml version="1.0"?>
<!-- a comment > with a bracket -->
<frame id="1:2" name="Login &amp; more" x="0" y="0" width="393" height="852">
  <instance id="1:1" name="Status Bar" x="0" y="0" width="393" height="54"><text id="1:9" name="9:41" x="20" y="10" width="40" height="20"/></instance>
  <frame id="1:3" name="Card" x="16" y="200" width="361" height="300" layoutMode="VERTICAL">
    <text id="1:4" name="Title" x="12" y="12" width="200" height="24"/>
    <group id="1:5" name="Row" x="12" y="60" width="300" height="40">
      <rounded-rectangle id="1:6" name="Pill" x="12" y="60" width="80" height="40"/>
    </group>
  </frame>
  <text id="1:7" name="Gone" x="0" y="0" width="10" height="10" visible="false"/>
</frame>
<frame id="9:9" name="Other" x="500" y="0" width="393" height="852"/>`;

describe("the XML of Figma's get_metadata", () => {
  it("places a node from its parent's origin, a group's children from the frame around it, and names what it did not read", () => {
    const f = frameOfMetadata(XML, LINK);
    expect(f.frame).toEqual({ name: 'Login & more', width: 393, height: 852, url: LINK });
    expect(f.nodes.map(({ id, type, x, y }) => [id, type, x, y])).toEqual([
      ['1:3', 'FRAME', 16, 200],
      ['1:4', 'TEXT', 28, 212],
      ['1:5', 'GROUP', 28, 260],
      ['1:6', 'ROUNDED_RECTANGLE', 28, 260],
    ]);
    expect(f.unread).toEqual(['layoutMode']);
    expect(f.lacks).toEqual(['fills', 'fonts', 'texts']);
  });

  it("takes positions from the page's origin where only those fit the frame", () => {
    const f = frameOfMetadata(
      '<frame id="1:2" name="F" x="1000" y="500" width="393" height="852"><text id="1:3" name="A" x="1024" y="600" width="50" height="20"/></frame>',
    );
    expect(f.nodes[0]).toMatchObject({ x: 24, y: 100 });
  });

  it('is told from JSON by its first sign, and refuses an outline with no frame', () => {
    expect(frameOfText(`  ${XML}`).frame.name).toBe('Login & more');
    expect(() => frameOfMetadata('<document id="0:0"/>')).toThrow(
      /no element has a width and a height/,
    );
  });

  it('reads a long tag, quote or name in one pass', () => {
    expect(attributesOf(`t a="1" b='x>y' c=2 d`, 1)).toEqual(
      new Map([
        ['a', '1'],
        ['b', 'x>y'],
        ['c', '2'],
        ['d', ''],
      ]),
    );
    expect(fastest(() => tagsOf(`<a b="${'>'.repeat(LONG)}`))).toBeLessThan(QUICK_MS);
    expect(fastest(() => tagsOf('<!--'.repeat(LONG / 4)))).toBeLessThan(QUICK_MS);
    expect(fastest(() => attributesOf(`t ${'a'.repeat(LONG)}`, 1))).toBeLessThan(QUICK_MS);
    expect(fastest(() => attributesOf(`t ${'= '.repeat(LONG / 2)}`, 1))).toBeLessThan(QUICK_MS);
  });
});
