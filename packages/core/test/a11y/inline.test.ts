import type { AuditIssue } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { evaluate, must, type UiElement } from '../../src/index.js';
import { CONTEXT, OBSERVED } from './screen.js';

type Box = [x: number, y: number, width: number, height: number];
/** An element by its parent's place in the list (none: -1), its box, and what it says. */
const node = (type: string, parent: number, [x, y, width, height]: Box, text = ''): UiElement => ({
  type,
  ...(parent >= 0 && { parent }),
  rect: { x, y, width, height },
  ...(text && { text }),
});
const tapped = (e: UiElement): UiElement => ({ ...e, clickable: true });

/** Every tap target of the screen as its audit names it, judged: its words, the outcome, how sure, and of what. */
function judged(platform: 'ios' | 'android', elements: UiElement[]) {
  const issues = elements.flatMap((e): AuditIssue[] => {
    const { x, y, width, height } = must(e.rect, 'its rect');
    if (!e.clickable) return [];
    const named = { b: [x, y, x + width, y + height] as [number, number, number, number] };
    const element = { c: e.type, t: e.text ?? '' };
    return [
      platform === 'ios'
        ? {
            ...named,
            element,
            type: 'hitRegion',
            rule: 'XCUIAccessibilityAuditType.hitRegion',
            message: 'Hit area is too small',
          }
        : {
            ...named,
            element,
            type: 'hitRegion',
            rule: 'target-size',
            message: 'touch target',
            source: 'appdyno',
            measured: { kind: 'target', width, height, unit: 'dp', hit: 'view-bounds' },
          },
    ];
  });
  const engine = platform === 'ios' ? 'platform' : 'rules';
  const { scan } = evaluate(
    { ...OBSERVED, engine, issues },
    { ...CONTEXT, platform, unit: platform === 'ios' ? 'pt' : 'dp', elements },
  );
  return Object.fromEntries<string>(
    scan.issues.map((f) => [f.label ?? '', [f.outcome, f.confidence, f.class].join(' ')]),
  );
}

const FAILED = 'failed likely wcag';
const PERSON = 'cantTell needs-human wcag';
/** One clear of the targets around it, which 2.5.8 leaves out for that already: the platform's size is all it is under. */
const CLEAR = { failed: 'failed likely platform', person: 'cantTell needs-human platform' };

/** A web page's paragraph, a list of links and a row, with the types the platform gives them. */
const page = (web: string, block: string, text: string, link: string): UiElement[] => [
  node(web, -1, [0, 0, 400, 800]),
  // a paragraph: its words, a footnote in a wrapper of its own, a link, and a footnote right after another
  node(block, 0, [16, 300, 370, 100]),
  node(text, 1, [16, 310, 150, 23], 'A city known as'),
  node(block, 1, [166, 307, 18, 18]),
  tapped(node(link, 3, [166, 307, 18, 18], '[b]')),
  node(text, 1, [184, 310, 5, 23], ','),
  tapped(node(link, 1, [189, 310, 60, 22], 'Megacity')),
  node(text, 1, [16, 338, 200, 23], ' is home to many.'),
  tapped(node(link, 1, [216, 336, 17, 17], '[c]')),
  tapped(node(link, 1, [233, 336, 17, 17], '[d]')),
  // a list: each link alone in its item, one with its number before it
  node(block, 0, [16, 500, 370, 60]),
  node(block, 10, [16, 500, 370, 18]),
  tapped(node(link, 11, [16, 500, 70, 17], 'Geography')),
  node(block, 10, [16, 519, 370, 18]),
  node(text, 13, [16, 519, 10, 17], '2'),
  tapped(node(link, 13, [28, 519, 50, 17], 'History')),
  // a row: its name at one end, a link at the other
  node(block, 0, [16, 600, 370, 18]),
  node(text, 16, [16, 600, 60, 17], 'Languages'),
  tapped(node(link, 16, [340, 600, 20, 17], 'Edit')),
  tapped(node(link, 16, [361, 600, 20, 17], 'Hide')),
];

describe('a link in a sentence', () => {
  const said = {
    '[b]': CLEAR.person,
    Megacity: CLEAR.person,
    '[c]': PERSON,
    '[d]': PERSON,
    Geography: FAILED,
    History: FAILED,
    Edit: FAILED,
    Hide: FAILED,
  };

  it("of a web page is a person's to judge, as 2.5.8 leaves it out, and a link alone fails, on iOS", () => {
    expect(judged('ios', page('WebView', 'Other', 'StaticText', 'Link'))).toEqual(said);
  });

  it('and on Android, where the browser gives a link as a plain view', () => {
    const [web, block, text] = ['webkit.WebView', 'view.View', 'widget.TextView'] as const;
    expect(
      judged(
        'android',
        page(`android.${web}`, `android.${block}`, `android.${text}`, `android.${block}`),
      ),
    ).toEqual(said);
  });

  it('is known in an app by the text that holds it, and not by a text beside it', () => {
    const els = [
      node('Other', -1, [0, 0, 402, 874]),
      node('TextView', 0, [36, 248, 350, 64], 'Places are used on this device. About Places…'),
      tapped(node('Link', 1, [36, 280, 100, 20], 'About Places…')),
      tapped(node('Button', 1, [120, 296, 40, 20], 'Close')),
      node('StaticText', 0, [36, 400, 120, 18], 'No account yet?'),
      tapped(node('Link', 0, [158, 400, 50, 18], 'Join')),
      tapped(node('Link', 0, [209, 400, 50, 18], 'Help')),
    ];
    expect(judged('ios', els)).toEqual({
      'About Places…': CLEAR.person,
      Close: FAILED,
      Join: CLEAR.failed,
      Help: CLEAR.failed,
    });
  });

  it('is said as what it is, and a control among the words is none', () => {
    const els = page('WebView', 'Other', 'StaticText', 'Link');
    const button = els.map((e) => (e.text === '[c]' ? { ...e, type: 'Button' } : e));
    expect(judged('ios', button)).toMatchObject({ '[c]': FAILED, '[d]': PERSON });
    const { scan } = evaluate(
      {
        ...OBSERVED,
        engine: 'platform',
        issues: [
          {
            type: 'hitRegion',
            rule: 'XCUIAccessibilityAuditType.hitRegion',
            message: 'Hit area is too small',
            b: [216, 336, 233, 353],
            element: { c: 'Link', t: '[c]' },
          },
        ],
      },
      { ...CONTEXT, platform: 'ios', unit: 'pt', elements: els },
    );
    expect(scan.issues[0]).toMatchObject({
      message: '17×17 pt, a link in a sentence',
      criteria: ['2.5.8'],
      exceptions: {
        checked: ['spacing: meets another target', 'inline: a link in a sentence'],
        open: ['equivalent control', 'size set by the platform', 'essential'],
      },
    });
    expect(scan.criteria.find((c) => c.sc === '2.5.8')?.outcome).toBe('cantTell');
  });
});
