import { SIGN_UP } from '@appdyno/testing/design-frames.js';
import { describe, expect, it } from 'vitest';
import {
  controlsOf,
  frameAudit,
  frameOfJson,
  scanSummary,
  type DesignFrame,
} from '../src/index.js';

const signUp = (): DesignFrame => frameOfJson(SIGN_UP);

describe("a design frame's accessibility", () => {
  it('finds the planted faint text and the small target, and nothing else, by their node ids', () => {
    const { scan, kinds, controls } = frameAudit(signUp(), { unit: 'pt' });
    expect(kinds).toEqual(['contrast', 'hitRegion']);
    expect(controls).toBe(3);
    expect(
      scan.issues.map((f) => [f.rule, f.key?.value, f.outcome, f.class, f.confidence]),
    ).toEqual([
      ['text-contrast', '1:3', 'failed', 'wcag', 'certain'],
      ['target-size', '1:6', 'failed', 'platform', 'likely'],
    ]);
    const [text, target] = scan.issues;
    expect(text).toMatchObject({
      criteria: ['1.4.3'],
      label: 'We never share your email',
      measured: {
        kind: 'contrast',
        fg: '#9E9E9E',
        bg: '#FFFFFF',
        colours: 'design',
        textPt: 15,
        need: 4.5,
      },
    });
    expect(text?.message).toMatch(/^2\.67\d*:1 #9E9E9E on #FFFFFF$/);
    expect(target).toMatchObject({
      label: 'Icon button/Close',
      message: '20×20 pt',
      guidance: 'under 44 pt',
    });
    // a design is changed in Figma, by no toolkit's API
    expect(scan.issues.some((f) => f.fix ?? f.origin)).toBe(false);
  });

  it("counts what a frame cannot tell as not tested, never passed, and a size it guessed the controls of as a person's", () => {
    const { scan } = frameAudit(signUp(), { unit: 'pt' });
    const outcome = (sc: string) => scan.criteria.find((c) => c.sc === sc)?.outcome;
    // the close button fails Apple's 44 pt alone, as it is clear of every other target: 2.5.8 found nothing failing
    expect([outcome('1.4.3'), outcome('2.5.8')]).toEqual(['failed', 'cantTell']);
    // a name a screen reader reads, a field's label, an icon's contrast: no rule ran
    for (const sc of ['1.1.1', '4.1.2', '3.3.2', '1.4.11', '1.4.4'])
      expect(outcome(sc)).toBe('untested');
    expect(scan.rules.find((r) => r.rule === 'text-contrast')).toMatchObject({
      targets: 4,
      failed: 1,
      passed: 3,
    });
    expect(scan.rules.find((r) => r.rule === 'name')).toMatchObject({ ran: false });
  });

  it('says which frame it judged on its first line, and each finding by its node', () => {
    const { scan } = frameAudit(signUp(), { unit: 'pt' });
    const lines = scanSummary(scan, { unit: 'pt', frame: 'design frame "Sign up" 393×852 pt' });
    expect(lines[0]).toMatch(
      /^WCAG 2\.2 AA, design frame "Sign up" 393×852 pt: 1 failed, 0 for a person; /,
    );
    expect(lines[1]).toMatch(/^F \w{4} 1\.4\.3 certain 2\.67\d*:1 #9E9E9E on #FFFFFF node 1:3 /);
    expect(lines.find((l) => l.startsWith('also:'))).toBe(
      'also: platform 1 (under 44 pt: node 1:6)',
    );
  });

  it('judges a size in dp by Android guidance, a bold text of 19 as large, and a regular one from 24', () => {
    const big = {
      frame: SIGN_UP.frame,
      nodes: [
        // 3.54:1, under 4.5: fails as small text, passes as large
        {
          id: '2:1',
          type: 'TEXT',
          x: 24,
          y: 100,
          w: 300,
          h: 26,
          text: 'Bold',
          ink: '#808080',
          fontSize: 19,
          fontWeight: 700,
        },
        {
          id: '2:2',
          type: 'TEXT',
          x: 24,
          y: 140,
          w: 300,
          h: 26,
          text: 'Regular',
          ink: '#808080',
          fontSize: 19,
          fontWeight: 400,
        },
        {
          id: '2:4',
          type: 'TEXT',
          x: 24,
          y: 250,
          w: 300,
          h: 32,
          text: 'Large',
          ink: '#808080',
          fontSize: 24,
          fontWeight: 400,
        },
        { id: '2:3', name: 'Button', type: 'INSTANCE', x: 24, y: 200, w: 46, h: 46 },
      ],
    };
    const { scan } = frameAudit(frameOfJson(big), { unit: 'dp' });
    expect(scan.issues.map((f) => [f.key?.value, f.class, f.message])).toEqual([
      ['2:2', 'wcag', expect.stringMatching(/^3\.\d+:1 #808080 on #FFFFFF$/)],
      ['2:3', 'platform', '46×46 dp'],
    ]);
  });

  it('leaves contrast untested where the frame gives no colours, and a text over a gradient unmeasured', () => {
    const none = frameAudit(
      frameOfJson({
        frame: { name: 'Bare', width: 393, height: 852 },
        nodes: [
          {
            id: '1:3',
            type: 'TEXT',
            x: 24,
            y: 150,
            w: 345,
            h: 20,
            text: 'We never share your email',
          },
        ],
      }),
      { unit: 'pt' },
    );
    expect(none.kinds).toEqual([]);
    expect(none.scan.criteria.find((c) => c.sc === '1.4.3')?.outcome).toBe('untested');
    const frame = signUp();
    frame.nodes.splice(1, 0, {
      id: '9:9',
      type: 'RECTANGLE',
      x: 0,
      y: 140,
      w: 393,
      h: 40,
      mixed: true,
    });
    const { scan } = frameAudit(frame, { unit: 'pt' });
    expect(scan.issues.map((f) => f.key?.value)).toEqual(['1:6']);
    expect(scan.notMeasured).toEqual([{ why: 'colours-unknown', count: 1 }]);
    expect(scan.criteria.find((c) => c.sc === '1.4.3')?.outcome).toBe('cantTell');
  });

  it('takes what a text stands on by where the layers are, whatever order the frame lists them in', () => {
    const nodes = [...SIGN_UP.nodes];
    // the button's white words listed before the button
    const words = nodes.splice(3, 1);
    nodes.splice(2, 0, ...words);
    const { scan } = frameAudit(frameOfJson({ ...SIGN_UP, nodes }), { unit: 'pt' });
    expect(scan.issues.map((f) => f.key?.value)).toEqual(['1:3', '1:6']);
  });

  it('takes a layer for a control by a part of its name, and not what holds controls or what a control holds', () => {
    const at = { type: 'INSTANCE', x: 0, y: 0, w: 50, h: 50 };
    const names = (list: string[]) =>
      controlsOf(list.map((name, i) => ({ ...at, id: `${i}`, name, x: i * 60 }))).map(
        (n) => n.name,
      );
    expect(
      names(['IconButton', 'Navigation/Back button', 'Tab bar', 'Buttons', 'Link', 'Avatar']),
    ).toEqual(['IconButton', 'Navigation/Back button', 'Link']);
    expect(
      controlsOf([
        { ...at, id: '1', name: 'Button' },
        { ...at, id: '2', name: 'Button label', x: 5, y: 5, w: 40, h: 20 },
      ]).map((n) => n.id),
    ).toEqual(['1']);
  });
});
