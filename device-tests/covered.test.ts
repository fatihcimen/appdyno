import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Adb, androidProvider, Simctl, simulatorProvider } from './workspace.js';
import { ok, type Call, IPHONE, onIphone, opsOn, SIM_FIXTURE } from './helpers.js';

/**
 * What a view the app draws over the rest of its window covers, on the fixture's `covered_*` screens: left out of a
 * read and refused for a touch, saying what covers it, while what a person sees beside it or through a view that draws
 * nothing stays; on the emulator APPDYNO_ANDROID_SERIAL names, the simulator APPDYNO_IOS_UDID names and the iPhone
 * APPDYNO_IPHONE_UDID names.
 */
const APP = 'dev.appdyno.fixture';
const ANDROID = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const SIMULATOR = process.env.APPDYNO_IOS_UDID ?? '';

/**
 * The height in dp of the Android screen, held upright here: its longer side, as a foldable's inner display is wider than
 * high as `wm` has it. Of a size and a density set over the device's own, `wm` says the set one last.
 */
function androidHeight() {
  const last = (of: string) =>
    execFileSync('adb', ['-s', ANDROID, 'shell', `wm ${of}`], { encoding: 'utf8' })
      .replace(/^[\s\S]*: /, '')
      .split('x')
      .map(Number);
  return (Math.max(...last('size')) * 160) / Math.max(...last('density'));
}

const rows = (word: string, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, k) => `${word} ${String(from + k)}`);

/** The words among a screen's; a phone in Turkish writes a button's in its own capitals, `SETTİNGS`. */
const listed = (text: string, ...words: string[]) => {
  const said = text.replaceAll('İ', 'I');
  return words.filter((w) => said.includes(`"${w}"`));
};

/** A screen of the fixture opened by its link, then read twice, each read's time said: the second asks no picture. */
const opener = (call: Call) => async (key: string) => {
  ok(await call('open_link', { url: `appdyno-fixture://open/${key}`, read: 'none' }));
  const ms: number[] = [];
  let text = '';
  for (let k = 0; k < 2; k++) {
    const started = Date.now();
    text = ok(await call('read_screen')).text;
    ms.push(Date.now() - started);
  }
  console.log(`${key}: read in ${ms.join(' then ')} ms, ${String(text.length)} characters`);
  return text;
};

function coveredOf(get: () => Call) {
  const call: Call = (n, a) => get()(n, a);
  const open = opener(call);

  it('leaves out what a persistent sheet covers, and refuses a touch on it saying what covers it', async () => {
    const text = await open('covered_sheet');
    expect(listed(text, 'Result 6', 'Result 9', 'Result 12')).toEqual([]);
    // beside it, drawn over it by its elevation, and seen through a view over a row that draws nothing
    expect(listed(text, 'Result 1', 'Result 4', 'Now playing', 'PAUSE', 'HELP')).toHaveLength(5);
    const tap = await call('tap_screen', { selector: { text: 'Result 9' }, read: 'none' });
    expect(tap.text).toMatch(
      /^NOT_FOUND: text="Result 9" names @\w+ "Result 9", which is covered by @\w+ "Now playing PAUSE COMMENTS Up next", drawn over it/,
    );
  });

  it('leaves out a drawer kept behind the screen, by the picture where only the picture tells', async () => {
    const text = await open('covered_drawer');
    expect(listed(text, 'Folders', 'Inbox', 'Trash', 'SETTINGS')).toEqual([]);
    expect(listed(text, 'Notes', 'Note 1', 'NEW NOTE')).toHaveLength(3);
  });

  it('leaves out a line wholly under the bar of actions at the foot, and keeps one in part above it', async () => {
    const text = await open('covered_toolbar');
    // the lines stand 72 dp apart from 72 dp down, 13 of them, and the bar takes the foot's 96 dp
    const above = Math.ceil((androidHeight() - 96 - 72) / 72);
    expect(listed(text, ...rows('Line', 1, 13))).toEqual(rows('Line', 1, above));
    expect(above).toBeLessThan(13);
    expect(listed(text, 'Save', 'Contents')).toHaveLength(2);
  });

  it('reads a drawer kept over the screen at alpha 0 as not shown', async () => {
    const text = await open('covered_faded');
    expect(listed(text, 'Folders', 'Inbox', 'Trash', 'SETTINGS')).toEqual([]);
    expect(listed(text, 'Notes', 'Note 1', 'NEW NOTE')).toHaveLength(3);
  });

  it('keeps what a host as large as the screen lies over, which draws a snackbar alone', async () => {
    const text = await open('covered_overlay');
    expect(listed(text, 'Item 1', 'Item 3', 'Item 6', 'Saved', 'UNDO')).toHaveLength(5);
  });

  it('keeps a list seen through a view that takes every touch and shows a hint in a corner', async () => {
    const text = await open('covered_coach');
    expect(listed(text, 'Place 1', 'Place 4', 'Place 6', 'Tap anywhere to start')).toHaveLength(4);
  });

  it('leaves out a home under a page that draws over all of it, a picture of its own over the rows', async () => {
    const text = await open('covered_page');
    expect(listed(text, ...rows('Shop', 1, 8))).toEqual([]);
    expect(listed(text, 'Where should it go?', 'USE MY LOCATION', 'ENTER AN ADDRESS')).toHaveLength(
      3,
    );
  });
}

describe.skipIf(!ANDROID)('what a view drawn over it covers, on Android', () => {
  let o: ReturnType<typeof opsOn>;
  beforeAll(async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-covered-')));
    o = opsOn(androidProvider(new Adb()), ANDROID, APP);
    await o.call('manage_app', { action: 'stop' });
    ok(await o.call('launch_app'));
    // a phone left on its side shows too few of the rows
    ok(await o.call('set_device', { name: 'orientation', value: 'portrait' }));
  });
  afterAll(async () => {
    await o.ctx.end();
    o.ctx.close();
  });
  coveredOf(() => o.call);

  // no tree says that the bar is on top; an iPhone gives a card's link the box of its words alone, clear of the bar
  it("touches a web page's card where the page's own bar leaves it free, and the bar's button at its middle", async () => {
    const text = await opener(o.call)('covered_web');
    expect(listed(text, 'Fast delivery', 'Headphones', 'Speaker', 'Nothing yet')).toHaveLength(4);
    const tap = (words: string) =>
      o.call('tap_screen', { selector: { text: words }, read: 'full' }).then(ok);
    const card = await tap('Headphones');
    expect(card.text).toMatch(
      /"Headphones" at \d+,\d+, clear of @\w+ "Fast delivery" at its middle/,
    );
    expect(card.text).toContain('Headphones opened');
    const button = await tap('Fast delivery');
    expect(button.text).toContain('Filter set');
    expect(button.text).not.toMatch(/clear of|may take/);
  });

  it('takes a tile of Compose cut off by the list that holds it for no larger than what is seen of it', async () => {
    const text = await opener(o.call)('cut_tiles');
    // the bars above and below the list, over which the tiles' whole boxes lie, and a price the list cut off
    const bars = ['Nothing touched', 'Sort', 'Brand', 'Colour', 'Home', 'Basket'];
    expect(listed(text, ...bars)).toEqual(bars);
    expect(text).not.toContain('Price of 4');
    // its middle is that of the part seen: of the whole box it is on the filters
    const tap = await o.call('tap_screen', { selector: { text: 'Picture of 1 Price of 1' } });
    expect(tap.text).toContain('Touched tile 1');
  });

  it("takes a view held in Compose's list for no larger than what the list shows of it", async () => {
    const text = await opener(o.call)('hosted_view');
    // two rows are behind the title, whose words a touch at their places would press
    expect(listed(text, ...rows('Row', 1, 8))).toEqual(rows('Row', 3, 8));
    const tap = await o.call('tap_screen', { selector: { text: 'Row 3' } });
    expect(tap.text).toContain('Touched row 3');
    const gone = await o.call('tap_screen', { selector: { text: 'Row 1' }, read: 'none' });
    expect(gone.text).toMatch(/^NOT_FOUND/);
  });
});

/**
 * On iOS, where the tree tells no drawing order: a panel by its words given after the list they lie over, and what it
 * covers by the picture. The rows under its own words stay, as the picture shows something there.
 */
function coveredOnIos(get: () => Call) {
  const call: Call = (n, a) => get()(n, a);
  const open = opener(call);

  it('leaves out the rows a SwiftUI panel covers, and refuses a touch or a swipe on them saying what covers them', async () => {
    const text = await open('covered_sheet');
    expect(listed(text, ...rows('Result', 8, 12))).toEqual([]);
    expect(listed(text, ...rows('Result', 1, 5), 'Now playing', 'Pause', 'Comments')).toHaveLength(
      8,
    );
    const tap = await call('tap_screen', { selector: { text: 'Result 9' }, read: 'none' });
    expect(tap.text).toMatch(
      /^NOT_FOUND: text="Result 9" names @\w+ "Result 9", which is covered by @\w+ "Now playing", drawn over it/,
    );
    // of the two rows of one id, the one under the panel is none to choose from
    ok(await call('tap_screen', { selector: { id: 'probe' }, read: 'none' }));
    const swipe = await call('swipe_screen', { until: { text: 'Result 11' }, direction: 'up' });
    expect(swipe.text).toMatch(
      /^NOT_FOUND: text="Result 11" names @\w+ "Result 11", which is covered by /,
    );
  });

  it('leaves out the rows a UIKit view kept over a table covers', async () => {
    const text = await open('covered_uikit');
    expect(listed(text, ...rows('Row', 8, 13))).toEqual([]);
    expect(listed(text, ...rows('Row', 1, 5), 'Now playing', 'Pause')).toHaveLength(7);
  });

  it('keeps a list seen through a coach mark that dims it', async () => {
    const text = await open('covered_coach');
    expect(listed(text, ...rows('Place', 1, 6), 'Tap anywhere to start')).toHaveLength(7);
  });
}

describe.skipIf(!SIMULATOR)('what a panel drawn over it covers, on a simulator', () => {
  let o: ReturnType<typeof opsOn>;
  beforeAll(async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-covered-')));
    await new Simctl().install(SIMULATOR, SIM_FIXTURE);
    o = opsOn(simulatorProvider(), SIMULATOR, APP);
    ok(await o.call('launch_app', { restart: true, read: 'none' }));
  }, 300_000);
  afterAll(() => o.ctx.close());
  coveredOnIos(() => o.call);
});

describe.skipIf(!IPHONE)('what a panel drawn over it covers, on an iPhone', () => {
  let o: Awaited<ReturnType<typeof onIphone>>;
  beforeAll(async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-covered-')));
    o = await onIphone(APP);
    ok(await o.call('launch_app', { restart: true, read: 'none' }));
  }, 300_000);
  afterAll(async () => {
    await o.call('manage_app', { action: 'stop' });
    await o.ctx.end();
    o.ctx.close();
  }, 60_000);
  coveredOnIos(() => o.call);
});
