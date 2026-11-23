import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Adb, androidProvider } from './workspace.js';
import { type Answer, type Call, opsOn } from './helpers.js';

/**
 * What a view the app draws over the rest of its window covers, on the fixture's `covered_*` screens: left out of a
 * read and refused for a touch, saying what covers it, while what a person sees beside it or through a view that draws
 * nothing stays; on the emulator APPDYNO_ANDROID_SERIAL names.
 */
const APP = 'dev.appdyno.fixture';
const ANDROID = process.env.APPDYNO_ANDROID_SERIAL ?? '';

const ok = <A extends Answer>(r: A) => {
  expect(r.error ? r.text : '').toBe('');
  return r;
};

const listed = (text: string, ...words: string[]) => words.filter((w) => text.includes(`"${w}"`));

function coveredOf(get: () => Call) {
  const call: Call = (n, a) => get()(n, a);
  const open = async (key: string) => {
    ok(await call('open_link', { url: `appdyno-fixture://open/${key}` }));
    const started = Date.now();
    const r = ok(await call('read_screen'));
    console.log(
      `${key}: read in ${String(Date.now() - started)} ms, ${String(r.text.length)} characters`,
    );
    return r.text;
  };

  it('leaves out what a persistent sheet covers, and refuses a touch on it saying what covers it', async () => {
    const text = await open('covered_sheet');
    expect(listed(text, 'Result 6', 'Result 9', 'Result 12')).toEqual([]);
    // beside it, drawn over it by its elevation, and seen through a view over a row that draws nothing
    expect(listed(text, 'Result 1', 'Result 4', 'Now playing', 'PAUSE', 'HELP')).toHaveLength(5);
    const tap = await call('tap_screen', { selector: { text: 'Result 9' }, read: 'none' });
    expect(tap.text).toMatch(
      /^NOT_FOUND: text="Result 9" names @\w+ "Result 9" is covered by @\w+ "Now playing PAUSE COMMENTS Up next", drawn over it/,
    );
  });

  it('leaves out a drawer kept behind the screen, by the picture where only the picture tells', async () => {
    const text = await open('covered_drawer');
    expect(listed(text, 'Inbox', 'Trash', 'SETTINGS')).toEqual([]);
    expect(listed(text, 'Notes', 'Note 1', 'NEW NOTE')).toHaveLength(3);
  });

  it('leaves out a line wholly under the bar of actions at the foot, and keeps one in part above it', async () => {
    const text = await open('covered_toolbar');
    expect(listed(text, 'Line 12')).toEqual([]);
    expect(listed(text, 'Line 11', 'Save', 'Contents')).toHaveLength(3);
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
}

describe.skipIf(!ANDROID)('what a view drawn over it covers, on Android', () => {
  let o: ReturnType<typeof opsOn>;
  beforeAll(async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-covered-')));
    o = opsOn(androidProvider(new Adb()), ANDROID, APP);
    await o.call('manage_app', { action: 'stop' });
    ok(await o.call('launch_app'));
  });
  afterAll(() => o.ctx.close());
  coveredOf(() => o.call);
});
