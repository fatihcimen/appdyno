import { describe, expect, it } from 'vitest';
import {
  compareDesign,
  designHeadline,
  differenceLine,
  type DesignFrame,
  type DesignNode,
  type DesignScreen,
  frameOfJson,
  frameOfMetadata,
} from '../src/design/index.js';
import type { ScreenElement } from '../src/screen/model.js';

const LINK = 'https://www.figma.com/design/AbCdEf1234567890/App?node-id=1-2';

/** A login screen's frame: a title, a button whose words stand inside it, a link, and an icon the screen names. */
const frame: DesignFrame = frameOfJson(
  {
    frame: { name: 'Login', width: 393, height: 852, url: LINK },
    nodes: [
      {
        id: '1:3',
        type: 'TEXT',
        x: 24,
        y: 100,
        w: 200,
        h: 34,
        text: 'Welcome',
        ink: '#000000',
        fontSize: 28,
      },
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
      { id: '1:5', type: 'TEXT', x: 150, y: 624, w: 93, h: 22, text: 'Sign in', ink: '#FFFFFF' },
      { id: '1:6', type: 'TEXT', x: 24, y: 680, w: 150, h: 20, text: 'Forgot password?' },
      { id: '1:7', name: 'Back', type: 'VECTOR', x: 8, y: 60, w: 24, h: 24 },
      { id: '1:8', type: 'TEXT', x: 24, y: 1200, w: 100, h: 20, text: 'Terms' },
    ],
  },
  undefined,
  LINK,
);

let refs = 0;
const el = (label: string, [x, y, w, h]: number[], role = 'text'): ScreenElement => ({
  ref: `e${String(++refs)}`,
  role,
  label,
  name: label,
  nameKind: 'label',
  rect: { x: x ?? 0, y: y ?? 0, width: w ?? 0, height: h ?? 0 },
  x: (x ?? 0) + (w ?? 0) / 2,
  y: (y ?? 0) + (h ?? 0) / 2,
  flags: [],
});

/** The screen as designed, all of it 6 pt lower: a status bar drawn taller than the design's. */
const asDesigned = () => [
  el('Welcome', [24, 106, 200, 34]),
  el('Sign in', [24, 616, 345, 50], 'button'),
  el('Forgot password?', [24, 686, 150, 20], 'link'),
  el('Back', [8, 66, 24, 24], 'button'),
];
const screen = (elements: ScreenElement[], more: Partial<DesignScreen> = {}): DesignScreen => ({
  width: 393,
  height: 852,
  unit: 'pt',
  elements,
  ...more,
});
const PHONE = { name: 'Test Phone', width: 393, height: 852, unit: 'pt' };

describe('a design against the screen', () => {
  it('finds nothing apart on a screen as designed, moved onto it by the texts both show', () => {
    const c = compareDesign(frame, screen(asDesigned()));
    expect(c.differences).toEqual([]);
    expect(c.moved).toEqual({ x: 0, y: 6, by: 3 });
    // the title, the button, its words, the link; the text below the screen's height is not looked for
    expect([c.matched, c.compared, c.below]).toEqual([4, 4, 1]);
    expect(c.notCompared).toEqual([
      'colours: no picture of the screen',
      'type sizes: the screen gives none',
    ]);
  });

  it("says how a button stands apart, by the button's box where its words paired it", () => {
    const els = asDesigned();
    const button = els[1];
    if (button) button.rect = { x: 24, y: 624, width: 345, height: 60 };
    const c = compareDesign(frame, screen(els));
    expect(c.differences).toEqual([
      {
        kind: 'differs',
        node: { id: '1:4', type: 'INSTANCE', name: 'Button', link: LINK.replace('1-2', '1-4') },
        element: { ref: button?.ref, role: 'button' },
        label: 'Sign in',
        says: ['8 pt lower, 10 pt taller'],
        confidence: 'certain',
        // the button as the design has it once moved onto the screen, and as the screen has it
        boxes: {
          design: { x: 24, y: 616, w: 345, h: 50 },
          screen: { x: 24, y: 624, w: 345, h: 60 },
        },
      },
    ]);
    expect(designHeadline(c, frame, PHONE)).toBe(
      'Design "Login" 393×852 on Test Phone 393×852 (×1, moved 0, +6 pt by 3 texts alike): 4 of 4 matched; 1 differ, 0 missing, 0 extra.',
    );
    expect(
      differenceLine(
        c.differences[0] ?? { kind: 'extra', label: '', says: [], confidence: 'likely' },
      ),
    ).toBe(
      `≠ "Sign in" button: 8 pt lower, 10 pt taller. Certain. node 1:4, ref ${String(button?.ref)}`,
    );
  });

  it('names a ground a picture shows apart by its style, and passes over one too close to tell', () => {
    const els = asDesigned();
    const far = compareDesign(
      frame,
      screen(els, {
        coloursOf: (e) => (e.label === 'Sign in' ? { fill: '#E8731A', ink: '#FFFFFF' } : undefined),
      }),
    );
    expect(far.differences.map((d) => [d.says, d.confidence])).toEqual([
      [['fill #E8731A, design #1A73E8 (Brand/Primary)'], 'likely'],
    ]);
    const near = compareDesign(
      frame,
      screen(els, { coloursOf: (e) => (e.label === 'Sign in' ? { fill: '#1B74E9' } : undefined) }),
    );
    expect(near.differences).toEqual([]);
  });

  it('reads the colours of a frame that declares none from its own picture, where it is given one', () => {
    const bare = frameOfJson({
      frame: { name: 'Login', width: 393, height: 852 },
      nodes: frame.nodes.map(({ fill: _fill, ink: _ink, style: _style, ...n }) => n),
    });
    expect(bare.lacks).toContain('fills');
    const seen = screen(asDesigned(), {
      coloursOf: (e) => (e.label === 'Sign in' ? { fill: '#E8731A' } : undefined),
    });
    const blind = compareDesign(bare, seen);
    expect([blind.differences, blind.notCompared[0]]).toEqual([
      [],
      'colours: the design gives none',
    ]);
    // the button's ground as the frame's picture shows it
    const drawn = (n: DesignNode) => (n.id === '1:4' ? { fill: '#1A73E8' } : undefined);
    const c = compareDesign(bare, seen, drawn);
    expect(c.differences.map((d) => [d.says, d.confidence])).toEqual([
      [['fill #E8731A, design #1A73E8'], 'likely'],
    ]);
    expect(c.notCompared).toEqual(['type sizes: the screen gives none']);
  });

  it('says what the design has with words and the screen has not, and what the screen adds', () => {
    const els = asDesigned().filter((e) => e.label !== 'Forgot password?');
    const promo = el('Promo', [24, 760, 200, 40], 'button');
    // the button's words listed apart inside it, as some screens list them, are part of the button
    const inner = el('Sign in', [150, 630, 93, 22]);
    const c = compareDesign(frame, screen([...els, promo, inner]));
    expect(c.differences.map((d) => [d.kind, d.label, d.node?.id ?? d.element?.ref])).toEqual([
      ['missing', 'Forgot password?', '1:6'],
      ['extra', 'Promo', promo.ref],
    ]);
    // where each stands: the design's text moved onto the screen, the screen's element as it is
    expect(c.differences.map((d) => d.boxes)).toEqual([
      { design: { x: 24, y: 686, w: 150, h: 20 } },
      { screen: { x: 24, y: 760, w: 200, h: 40 } },
    ]);
    expect(c.differences.map(differenceLine)).toEqual([
      '− "Forgot password?" text: not on the screen. Likely. node 1:6',
      `+ "Promo" button: not in the design. Likely. ref ${promo.ref}`,
    ]);
  });

  it('compares nothing the system draws, on the screen or in the design', () => {
    const clock = el('9:41', [20, 14, 40, 20]);
    const c = compareDesign(
      frame,
      screen([...asDesigned(), clock], { skip: [{ x: 0, y: 0, w: 393, h: 54 }] }),
    );
    expect(c.differences).toEqual([]);
  });

  it('pairs a text whose words changed, live data, by where it stands', () => {
    const price = frameOfJson({
      frame: { name: 'Cart', width: 393, height: 852 },
      nodes: [
        { id: '2:1', type: 'TEXT', x: 24, y: 100, w: 80, h: 20, text: 'Total' },
        { id: '2:2', type: 'TEXT', x: 24, y: 200, w: 80, h: 20, text: 'Items' },
        { id: '2:3', type: 'TEXT', x: 300, y: 100, w: 60, h: 20, text: '$12.00' },
      ],
    });
    const c = compareDesign(
      price,
      screen([
        el('Total', [24, 100, 80, 20]),
        el('Items', [24, 200, 80, 20]),
        el('$15.50', [300, 100, 66, 20]),
      ]),
    );
    expect(c.differences.map((d) => [d.label, d.says, d.confidence])).toEqual([
      ['$12.00', ['6 pt wider'], 'likely'],
    ]);
  });

  it('scales a frame to a screen of another width', () => {
    const double = asDesigned().map((e) => ({
      ...e,
      rect: {
        x: e.rect.x * 2,
        y: e.rect.y * 2,
        width: e.rect.width * 2,
        height: e.rect.height * 2,
      },
    }));
    const c = compareDesign(frame, screen(double, { width: 786, height: 1704 }));
    expect([c.scale, c.moved, c.differences]).toEqual([2, { x: 0, y: 12, by: 3 }, []]);
  });

  it("pairs an outline's texts by their layer names, and says it calls nothing missing without words", () => {
    const outline = frameOfMetadata(
      '<frame id="3:1" name="Login" x="0" y="0" width="393" height="852"><text id="3:2" name="Welcome" x="24" y="100" width="200" height="34"/><text id="3:3" name="Subtitle" x="24" y="150" width="200" height="20"/></frame>',
    );
    const c = compareDesign(outline, screen([el('Welcome', [24, 100, 200, 34])]));
    expect([c.matched, c.compared, c.differences]).toEqual([1, 2, []]);
    expect(c.notCompared).toContain('what is missing: the design gives no words');
  });
});
