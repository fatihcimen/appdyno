import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { Screen, WebPage } from '@appdyno/core';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import type { Session } from '../src/session.js';
import { webLines } from '../src/web.js';
import { connect } from './truth-client.js';

const screen = {
  elements: [{ type: 'WebView', rect: { x: 0, y: 100, width: 400, height: 700 } }],
  list: [],
} as unknown as Screen;

const sessionWith = (pages: () => Promise<unknown>) =>
  ({
    appId: 'com.example',
    device: { web: { pages, evaluate: () => Promise.resolve(undefined) } },
  }) as unknown as Session;

/** A page of rows 20 apart scrolled down by `scrolled`, its script run as the page would run it. */
const scrolledPage = (
  rows: (string | { text: string; tag?: string; attributes: Record<string, string> })[],
  scrolled: number,
  height = 700,
) => {
  const cells = rows.map((row, i) => ({
    tagName: (typeof row === 'string' ? undefined : row.tag) ?? 'TD',
    children: [],
    innerText: typeof row === 'string' ? row : row.text,
    hasAttribute: (name: string) => typeof row !== 'string' && name in row.attributes,
    getAttribute: (name: string) =>
      (typeof row === 'string' ? undefined : row.attributes[name]) ?? null,
    getBoundingClientRect: () => {
      const top = i * 20 - scrolled;
      return { left: 10, top, width: 100, height: 20, right: 110, bottom: top + 20 };
    },
  }));
  const evaluate = (_: unknown, script: string) =>
    Promise.resolve(
      JSON.parse(
        JSON.stringify(
          runInNewContext(script, {
            document: { title: '', querySelectorAll: () => cells },
            location: { href: '' },
            getComputedStyle: () => ({ visibility: 'visible', display: 'block' }),
            innerWidth: 400,
            innerHeight: height,
          }),
        ),
      ) as unknown,
    );
  return {
    appId: 'com.example',
    device: { web: { pages: () => Promise.resolve([{ visible: true }]), evaluate } },
  } as unknown as Session;
};

describe("a screen's web lines", () => {
  it(
    'do not hold the screen for an inspector slow to answer, and say the page was left unread',
    fakeTimed(async () => {
      const lines = await webLines(
        sessionWith(() => new Promise(() => undefined)),
        screen,
        (t) => t,
      );
      expect(lines).toMatch(
        /not read within 3 s, and not asked again for 30 s: inspect_app reads it/,
      );
    }),
  );

  it(
    'do not ask an inspector that was slow again at the next reads, which would each wait for it',
    fakeTimed(async () => {
      let asked = 0;
      const s = sessionWith(() => {
        asked++;
        return new Promise(() => undefined);
      });
      const first = await webLines(s, screen, (t) => t);
      expect(await webLines(s, screen, (t) => t)).toBe(first);
      expect(asked).toBe(1);
    }),
  );

  it("ask the app in front for its page where no app is selected, not every app's inspector", async () => {
    const asked: unknown[] = [];
    const s = {
      device: {
        web: {
          pages: (app: unknown) => (asked.push(app), Promise.resolve([])),
          evaluate: () => Promise.resolve(undefined),
        },
      },
    } as unknown as Session;
    await webLines(s, { ...screen, foreground: 'com.front' }, (t) => t);
    expect(asked).toEqual(['com.front']);
  });

  it('leave out what the page holds past the web view, where a touch would land on something else', async () => {
    const el = (text: string, y: number) => ({ tag: 'a', text, x: 10, y, w: 100, h: 20 });
    const dom = {
      title: '',
      url: '',
      width: 400,
      elements: [el('On the screen', 300), el('Far below', 3000)],
    };
    const s = {
      appId: 'com.example',
      device: {
        web: {
          pages: () => Promise.resolve([{ visible: true }]),
          evaluate: () => Promise.resolve(dom),
        },
      },
    } as unknown as Session;
    expect(await webLines(s, screen, (t) => t)).toBe(
      'not in the accessibility tree:\nweb a "On the screen" 60,410',
    );
  });

  it('stand where they are drawn on a page scrolled down, whose passed parts lie flat at its top edge', async () => {
    const el = (text: string, y: number) => ({ tag: 'a', text, x: 10, y, w: 100, h: 20 });
    const passed = Array.from({ length: 8 }, (_, i) => `Passed ${i}`);
    const dom = {
      title: '',
      url: '',
      width: 400,
      elements: [
        ...passed.map((text, i) => el(text, -170 - 10 * i)),
        el('Shown', 200),
        el('Only the page has it', 300),
      ],
    };
    const s = {
      appId: 'com.example',
      device: {
        web: {
          pages: () => Promise.resolve([{ visible: true }]),
          evaluate: () => Promise.resolve(dom),
        },
      },
    } as unknown as Session;
    const inPage = (text: string, y: number, height: number) => ({
      type: 'TextView',
      text,
      parent: 0,
      rect: { x: 10, y, width: 100, height },
    });
    const elements = [
      ...screen.elements,
      ...passed.map((text) => inPage(text, 100, 0)),
      inPage('Shown', 300, 20),
    ];
    const on = { elements, list: [{ ref: '@a', label: 'Shown' }] } as unknown as Screen;
    expect(await webLines(s, on, (t) => t)).toBe(
      'not in the accessibility tree:\nweb a "Only the page has it" 60,410',
    );
  });

  it('are of the rows on the screen, however many the page has scrolled past', async () => {
    const rows = Array.from({ length: 600 }, (_, i) => `Row ${i}`);
    const lines = await webLines(scrolledPage(rows, 8_000), screen, (t) => t);
    expect(lines?.split('\n').slice(0, 2)).toEqual([
      'not in the accessibility tree:',
      'web td "Row 400" 60,110',
    ]);
    expect(lines).toContain('web td "Row 434" 60,790');
    expect(lines).not.toMatch(/Row 399"|Row 435"|more/);
  });

  it('say that the screen holds more than they looked at', async () => {
    const rows = Array.from({ length: 250 }, (_, i) => `Row ${i}`);
    const wide = {
      ...screen,
      elements: [{ type: 'WebView', rect: { x: 0, y: 0, width: 400, height: 9_000 } }],
    };
    const all = (n: number) => webLines(scrolledPage(rows.slice(0, n), 0, 9_000), wide, (t) => t);
    expect((await all(250))?.split('\n').slice(-2)).toEqual([
      'web td "Row 199" 60,3990',
      'the page shows more: these are of its first 200 elements on the screen',
    ]);
    expect(await all(200)).not.toContain('more');
  });

  it("list a table's number the tree lacks, though another text holds its digits", async () => {
    const at = (ref: string, label: string, y: number) => ({
      ref,
      label,
      flags: ['web'],
      x: 60,
      y,
      rect: { x: 10, y: y - 10, width: 100, height: 20 },
    });
    const list = [
      at('@a', 'Season 2026, 26 weeks', 110),
      at('@b', '7', 150),
      at('@c', '4Blues26', 190),
    ];
    const s = scrolledPage(['Season 2026, 26 weeks', '26', '7', '7', '4'], 0);
    expect(await webLines(s, { ...screen, list } as unknown as Screen, (t) => t)).toBe(
      ['not in the accessibility tree:', 'web td "26" 60,130', 'web td "7" 60,170'].join('\n'),
    );
  });

  it("say what a table's cell shows, not the name it is read out by, which a button goes by", async () => {
    const named = (text: string, label: string, tag?: string) => ({
      text,
      attributes: { 'aria-label': label },
      ...(tag && { tag }),
    });
    const s = scrolledPage([named('17', 'Played'), named('×', 'Close', 'BUTTON')], 0);
    const list = [{ ref: '@a', label: 'Played', rect: { x: 10, y: 100, width: 100, height: 20 } }];
    expect(await webLines(s, { ...screen, list } as unknown as Screen, (t) => t)).toBe(
      ['not in the accessibility tree:', 'web td "17" 60,110', 'web button "Close" 60,130'].join(
        '\n',
      ),
    );
  });

  it('leave out a text the list cuts short, and what holds it with others the list says', async () => {
    const [one, two] = [
      'The defending champion plays the winner of the evening match, at a quarter past ten',
      'The afternoon session begins with the two youngest players of the whole tournament',
    ];
    const list = [one, two].map((whole, i) => ({
      ref: `@${i}`,
      label: `${whole.slice(0, 59)}…`,
      whole,
      rect: { x: 10, y: 100 + 20 * i, width: 100, height: 20 },
    }));
    const both = { text: `${one}\n\n${two}`, tag: 'UL', attributes: { role: 'list' } };
    const lines = (page: typeof both) =>
      webLines(
        scrolledPage([one, two, page], 0),
        { ...screen, list } as unknown as Screen,
        (t) => t,
      );
    expect(await lines(both)).toBeUndefined();
    const short = { ...both, text: 'The afternoon session begins\n\nNew here' };
    expect(await lines(short)).toContain('web list "The afternoon session begins');
  });

  it('add what the page holds and the tree does not, whether the page gives it an id or not', async () => {
    const dom = {
      title: '',
      url: '',
      width: 400,
      elements: [
        { tag: 'button', text: 'Play the word', x: 10, y: 100, w: 40, h: 40 },
        { tag: 'button', text: 'Save', selector: '#save', x: 10, y: 200, w: 40, h: 40 },
        { tag: 'a', text: 'Back', x: 10, y: 300, w: 40, h: 40 },
      ],
    };
    const s = {
      appId: 'com.example',
      device: {
        web: {
          pages: () => Promise.resolve([{ visible: true }]),
          evaluate: () => Promise.resolve(dom),
        },
      },
    } as unknown as Session;
    const list = [
      { ref: '@a', label: 'Back' },
      { ref: '@b', label: '', id: 'save' },
    ];
    const lines = await webLines(s, { ...screen, list } as unknown as Screen, (t) => t);
    expect(lines).toBe('not in the accessibility tree:\nweb button "Play the word" 30,220');
  });

  it('leave out a picture link with no words where the tree has one by its own name at that place', async () => {
    const icon = (x: number, y: number) => ({ tag: 'a', text: '', x, y, w: 48, h: 48 });
    const dom = { title: '', url: '', width: 400, elements: [icon(338, 293), icon(38, 593)] };
    const s = {
      appId: 'com.example',
      device: {
        web: {
          pages: () => Promise.resolve([{ visible: true }]),
          evaluate: () => Promise.resolve(dom),
        },
      },
    } as unknown as Session;
    const list = [
      { ref: '@a', label: 'Edit section', x: 362, y: 418, flags: ['clickable', 'web'] },
    ];
    const lines = await webLines(s, { ...screen, list } as unknown as Screen, (t) => t);
    expect(lines).toBe('not in the accessibility tree:\nweb a "" 62,717');
  });

  it('place the page where its own words stand, below the bars a web view runs on under', async () => {
    // read on iOS 27.2: the web view fills the screen, and its page begins under a navigation bar's end, at 116
    const at = (type: string, label: string, y: number, height: number, parent: number) => ({
      type,
      label,
      parent,
      rect: { x: 16, y, width: 200, height },
    });
    const elements = [
      { type: 'WebView', rect: { x: 0, y: 0, width: 402, height: 874 } },
      at('Other', '', 116, 5000, 0),
      at('Other', 'Istanbul', 334, 38, 1),
      at('StaticText', 'Istanbul', 336, 34, 2),
      at('StaticText', 'Largest city in Turkey', 374, 19, 1),
      // a word the page says twice tells nothing, nor does one of the app's own bar
      at('Link', 'Turkey', 500, 20, 1),
      at('Link', 'Turkey', 700, 20, 1),
      { type: 'Button', label: 'Search', rect: { x: 0, y: 802, width: 60, height: 40 } },
    ];
    const el = (tag: string, text: string, y: number, h: number, selector?: string) => ({
      tag,
      text,
      selector,
      x: 16,
      y,
      w: 200,
      h,
    });
    const dom = {
      title: '',
      url: '',
      width: 402,
      elements: [
        el('h1', 'Istanbul', 218, 38),
        el('a', '', 226, 24, '#listen'),
        el('p', 'Largest city in Turkey', 258, 19),
        el('a', 'Turkey', 384, 20),
        el('button', 'Search', 600, 40, '#find'),
      ],
    };
    const s = {
      appId: 'com.example',
      device: {
        web: {
          pages: () => Promise.resolve([{ visible: true }]),
          evaluate: () => Promise.resolve(dom),
        },
      },
    } as unknown as Session;
    const list = ['Istanbul', 'Largest city in Turkey', 'Turkey'].map((label) => ({
      label,
      flags: ['web'],
    }));
    const lines = (of: unknown[]) =>
      webLines(s, { elements: of, list } as unknown as Screen, (t) => t);
    expect(await lines(elements)).toBe(
      'not in the accessibility tree:\nweb a "" 116,354 #listen\nweb button "Search" 116,736 #find',
    );
    // where the tree has none of its words, the page is taken to begin with its web view
    expect(await lines(elements.slice(0, 1))).toContain('web a "" 116,238 #listen');
  });

  it("leave out what a paragraph of the screen says across its texts and links, as Safari's hatnote", async () => {
    const word = (ref: string, label: string, x: number, clickable = false) => ({
      ref,
      role: clickable ? 'link' : 'text',
      label,
      rect: { x, y: 200, width: 100, height: 20 },
      flags: clickable ? ['clickable', 'web'] : ['web'],
    });
    const prose = {
      paragraphs: [
        {
          words: [
            { ref: '@a', space: false },
            { ref: '@b', space: true },
            { ref: '@c', space: false },
          ],
          members: ['@a', '@b', '@c'],
        },
      ],
      held: [],
    };
    const list = [
      word('@a', 'For other uses, see', 0),
      word('@b', 'Istanbul (disambiguation)', 100, true),
      word('@c', '.', 200),
    ];
    const dom = {
      title: '',
      url: '',
      width: 400,
      elements: [
        {
          tag: 'div',
          text: 'For other uses, see Istanbul (disambiguation).',
          x: 10,
          y: 100,
          w: 380,
          h: 20,
        },
      ],
    };
    const s = {
      appId: 'com.example',
      device: {
        web: {
          pages: () => Promise.resolve([{ visible: true }]),
          evaluate: () => Promise.resolve(dom),
        },
      },
    } as unknown as Session;
    expect(await webLines(s, { ...screen, list, prose } as unknown as Screen, (t) => t)).toBe(
      undefined,
    );
  });
});

describe('webview', () => {
  it('clicks once the page just shown has loaded, as it is about:blank at first, and says how long it looked', async () => {
    // as a WKWebView's page on iOS 27.2 just after its screen opened: listed, and still blank
    let asked = 0;
    const page: WebPage = { id: 'PID:1/1', title: '', url: 'about:blank', visible: true };
    const web = {
      pages: () => Promise.resolve([page]),
      evaluate: (_: unknown, js: string) =>
        Promise.resolve(
          js.includes('#pay') && ++asked >= 3 ? { tag: 'button', text: 'Pay' } : null,
        ),
    };
    const { call } = await connect(Object.assign(new FakeDevice(), { web }));
    expect((await call('inspect_app', { action: 'web_click', selector: '#pay' })).text).toBe(
      'clicked button "Pay"',
    );
    expect((await call('inspect_app', { action: 'web_click', selector: '#none' })).text).toBe(
      'NOT_FOUND: nothing on the page matches #none after 1500 ms\nhint: inspect_app web_elements lists what the page holds',
    );
  });

  it('says a page between two loads may be why none is listed, and that one asked for may have changed', async () => {
    // as Safari's, just after a click that navigated
    const pages: WebPage[] = [];
    const web = { pages: () => Promise.resolve(pages), evaluate: () => Promise.resolve('LLVM') };
    const { call } = await connect(Object.assign(new FakeDevice(), { web }));
    const app = 'com.apple.mobilesafari';
    expect(
      (await call('inspect_app', { action: 'web_eval', js: 'document.title', app })).text,
    ).toBe(
      `NOT_FOUND: no web page to inspect in ${app}: one that is loading shows here once it has loaded, and an app's web view only while it is on the screen and the app is debuggable, or set its debugging on\nhint: ask again in a moment`,
    );
    pages.push({ id: 'PID:1/2', title: 'LLVM - Wikipedia', url: 'https://x.test/LLVM', app });
    expect(
      (await call('inspect_app', { action: 'web_eval', js: '1', page: 'Swift', app })).text,
    ).toBe(
      `NOT_FOUND: no page in ${app} matches Swift: one that has loaded another since goes by its new title and URL\nhint: inspect_app web_pages lists them as they are now`,
    );
  });
});
