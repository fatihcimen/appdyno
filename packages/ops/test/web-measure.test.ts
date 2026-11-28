import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { WebPage } from '@appdyno/core';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { MEASURE, measureAnswer, type Measured } from '../src/web-measure.js';
import { connect } from './truth-client.js';

/** What an engine computes for an element given no style: a block, as a div is. */
const COMPUTED: Record<string, string> = {
  display: 'block',
  position: 'static',
  'box-sizing': 'content-box',
  width: '200px',
  height: '50px',
  'font-family': 'Helvetica',
  'font-size': '16px',
  'font-weight': '400',
  'line-height': 'normal',
  color: 'rgb(0, 0, 0)',
  'background-color': 'rgba(0, 0, 0, 0)',
  opacity: '1',
  'z-index': 'auto',
  overflow: 'visible',
  transform: 'none',
  'flex-direction': 'row',
  'flex-wrap': 'nowrap',
  'border-top-style': 'none',
  'border-top-color': 'rgb(0, 0, 0)',
};

type Rect = { left: number; top: number; width: number; height: number };
const element = (style: Record<string, string>, rect: Rect, id = '', inline?: string) => ({
  tagName: 'DIV',
  id,
  getAttribute: (name: string) => (name === 'style' ? (inline ?? null) : null),
  getBoundingClientRect: () => rect,
  style,
  // the script never reads a value, a password's among them
  get value(): string {
    throw new Error('a value was read');
  },
});
type Element = ReturnType<typeof element>;

/**
 * The script run as a page runs it, over elements whose layout is given: no engine lays a page out here, so the boxes
 * are checked against the page's own on a device. Its answer crosses as the inspector's JSON does.
 */
const measure = (selector: string, elements: Element[], width = 400) =>
  JSON.parse(
    JSON.stringify(
      runInNewContext(MEASURE(selector), {
        document: {
          querySelectorAll: (s: string) => {
            if (s.startsWith('(')) throw new SyntaxError(`'${s}' is not a valid selector`);
            return elements;
          },
        },
        getComputedStyle: (e: Element) => ({
          getPropertyValue: (p: string) => e.style[p] ?? COMPUTED[p] ?? '0px',
        }),
        innerWidth: width,
        CSS: { escape: (s: string) => s },
      }),
    ),
  ) as Measured;

const AT = { left: 20, top: 100, width: 200, height: 50 };
const CARD = {
  'margin-top': '10px',
  'margin-bottom': '10px',
  'margin-left': '20px',
  'margin-right': '20px',
  'border-top-width': '1px',
  'border-right-width': '1px',
  'border-bottom-width': '1px',
  'border-left-width': '1px',
  'border-top-style': 'solid',
  'padding-top': '8px',
  'padding-bottom': '8px',
  'padding-left': '16px',
  'padding-right': '16px',
};

describe("the measure of a web view's element", () => {
  it('gives its four boxes from the sides of each, and of its style what differs from the defaults', () => {
    const m = measure('#card', [element(CARD, AT, 'card', 'margin: 10px 20px')]);
    expect(m).toEqual({
      width: 400,
      count: 1,
      matches: [
        {
          tag: 'div',
          selector: '#card',
          inline: 'margin: 10px 20px',
          boxes: {
            margin: { x: 0, y: 90, w: 240, h: 70 },
            border: { x: 20, y: 100, w: 200, h: 50 },
            padding: { x: 21, y: 101, w: 198, h: 48 },
            content: { x: 37, y: 109, w: 166, h: 32 },
          },
          computed: {
            display: 'block',
            width: '200px',
            height: '50px',
            'font-family': 'Helvetica',
            'font-size': '16px',
            color: 'rgb(0, 0, 0)',
            margin: '10px 20px',
            padding: '8px 16px',
            border: '1px solid rgb(0, 0, 0)',
          },
        },
      ],
    });
  });

  it("adds a flex box's own properties where they differ, and names no box of what is not drawn", () => {
    const m = measure('.row', [
      element({ display: 'flex', 'flex-direction': 'column' }, AT),
      element({ display: 'none' }, { left: 0, top: 0, width: 0, height: 0 }),
    ]);
    if ('bad' in m) throw new Error(m.bad);
    expect(m.matches[0]?.computed).toMatchObject({ display: 'flex', 'flex-direction': 'column' });
    expect(m.matches[0]?.computed).not.toHaveProperty('flex-wrap');
    expect(m.matches[1]).not.toHaveProperty('boxes');
    expect(m.matches[1]).not.toHaveProperty('selector');
  });

  it('measures five of more, and says how many it left', () => {
    const m = measure(
      'li',
      Array.from({ length: 7 }, () => element({}, AT)),
    );
    if ('bad' in m) throw new Error(m.bad);
    expect(m.matches).toHaveLength(5);
    const answer = measureAnswer(m, undefined, (t) => t);
    expect(answer.more).toBe(2);
    expect(answer.text.split('\n').at(-2)).toBe(
      '2 more not measured: a narrower selector names them',
    );
  });

  it('answers what is no selector with why, not a throw in the page', () => {
    expect(measure('((', [])).toEqual({ bad: "'((' is not a valid selector" });
  });

  it('gives each box in tap units where the web view shows, and takes a secret out of a style', () => {
    const m = measure('#card', [element(CARD, AT, 'card', 'background: url(/a?token=s3cret)')]);
    if ('bad' in m) throw new Error(m.bad);
    // a page 400 CSS pixels wide in a view 200 points wide, 100 down the screen
    const view = { x: 0, y: 100, width: 200, height: 400 };
    const answer = measureAnswer(m, view, (t) => t.replace('s3cret', '•••'));
    expect(answer.matches[0]?.tap?.border).toEqual({ x: 10, y: 150, w: 100, h: 25 });
    expect(answer.text.split('\n').slice(0, 7)).toEqual([
      '1 match (box x,y wxh in CSS pixels, then in tap units)',
      'div #card',
      '  margin 0,90 240x70 tap 0,145 120x35',
      '  border 20,100 200x50 tap 10,150 100x25',
      '  padding 21,101 198x48 tap 11,151 99x24',
      '  content 37,109 166x32 tap 19,155 83x16',
      '  style "background: url(/a?token=•••)"',
    ]);
  });
});

describe('inspect_app web_measure', () => {
  const page: WebPage = { id: 'PID:1/1', title: 'Pay', url: 'https://x.test/pay', visible: true };
  it('measures what the selector names on the page, and refuses what is no selector', async () => {
    const web = {
      pages: () => Promise.resolve([page]),
      evaluate: (_: unknown, js: string) =>
        Promise.resolve(
          js.includes('"(("')
            ? { bad: "'((' is not a valid selector" }
            : {
                width: 400,
                count: 1,
                matches: [{ tag: 'button', computed: { display: 'block' } }],
              },
        ),
    };
    const { call } = await connect(Object.assign(new FakeDevice(), { web }));
    const r = await call('inspect_app', { action: 'web_measure', selector: '#pay' });
    expect(r.text).toBe(
      '1 match (box x,y wxh in CSS pixels)\nbutton: no box, not drawn\n  display: block\nanother property: web_eval with getComputedStyle',
    );
    expect((await call('inspect_app', { action: 'web_measure', selector: '((' })).text).toBe(
      "INVALID_ARGUMENT: (( is no CSS selector: '((' is not a valid selector",
    );
    expect((await call('inspect_app', { action: 'web_measure' })).text).toBe(
      'INVALID_ARGUMENT: web_measure needs selector: a CSS selector',
    );
  });
});
