import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { hintSaid } from '../packages/ops/src/listed.js';
import { FIRST_CONTENT_MS, NOTHING_LISTED } from '../packages/ops/src/noticed.js';
import { Adb, androidProvider } from './workspace.js';
import { ok, type Call, opsOn } from './helpers.js';

/**
 * What comes late on the emulator or phone APPDYNO_ANDROID_SERIAL names: the fixture's web screen whose page joins the
 * tree 2.5 s after the web view is up (`appdyno-fixture://open/web_late`), and its home screen `files/first_content_ms`
 * after an empty window, as a React Native app's comes once its code ran.
 */
const APP = 'dev.appdyno.fixture';
const ANDROID = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const STATE = mkdtempSync(join(tmpdir(), 'appdyno-page-late-'));
const LOADING = 'the web page was still loading';
/** As a call from outside an MCP client is answered: the hint names commands. */
const LISTS_NOTHING = hintSaid(NOTHING_LISTED);

const firstContentIn = (ms: number | undefined) =>
  execFileSync('adb', [
    '-s',
    ANDROID,
    'shell',
    ms === undefined
      ? `run-as ${APP} rm -f files/first_content_ms`
      : `run-as ${APP} sh -c 'mkdir -p files; echo ${ms} > files/first_content_ms'`,
  ]);

describe.skipIf(!ANDROID)('what comes late after a link or a launch, on Android', () => {
  let o: ReturnType<typeof opsOn>;
  let call: Call;

  beforeAll(async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', STATE);
    firstContentIn(undefined);
    o = opsOn(androidProvider(new Adb()), ANDROID, APP);
    call = o.call;
    ok(await call('launch_app', { restart: true, read: 'none' }));
  });
  afterAll(() => {
    firstContentIn(undefined);
    o.ctx.close();
  });

  it('answers a link with the web page that joins the tree after its web view is up', async () => {
    const started = Date.now();
    const r = ok(await call('open_link', { url: 'appdyno-fixture://open/web_late' }));
    expect(r.text).toContain('Web content');
    expect(r.text).not.toContain(LOADING);
    expect(Date.now() - started).toBeLessThan(10_000);
  }, 30_000);

  it('scrolls a web page that nothing has read yet by the distance asked for, with no stroke that is a long press', async () => {
    ok(await call('open_link', { url: 'appdyno-fixture://open/web_long', read: 'none' }));
    // with the page not waited for, it went 300 and the answer was `scrolled up 0 of 300: the list ended`
    const r = ok(await call('swipe_screen', { direction: 'up', distance: 300, exact: true }));
    expect(r.text).toMatch(/^scrolled up (29[89]|30[0-2]) of 300 in \d strokes?/);
    // chosen words bring up a bubble that copies them
    expect(r.text).toContain('Paragraph');
    expect(r.text).not.toMatch(/"(Copy|Kopyala)"/);
  }, 30_000);

  it('taps a row of a search that closed its own keyboard, and leaves the search open for it', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'appdyno-search-')), 'search.flow');
    // a read that began before the keyboard went said it was there: Back, sent for it, left the search 7 times of 20
    for (const ms of [400, 420, 440, 460, 480]) {
      const steps = [
        `open_link "appdyno-fixture://open/search_closes?ms=${ms}"`,
        'type "otel" id=search_field submit',
        'tap text="Found 2"',
        'assert id=search_opened check=text equals="Opened: 2"',
      ];
      writeFileSync(file, `app ${APP}\n\n${steps.join('\n')}\n`);
      ok(await call('run_flow', { action: 'run', file }));
    }
  }, 90_000);

  it('answers a launch with the first screen that comes after an empty window', async () => {
    // past what the launch's own settle covers: 1.5 s was within it on an API 37 emulator
    firstContentIn(3_500);
    const r = ok(await call('launch_app', { restart: true }));
    expect(r.text).toContain('appdyno fixture');
    expect(r.text).not.toContain(LISTS_NOTHING);
  }, 30_000);

  it('says a launch lists nothing once its own watch is over, where nothing has come, and waits no more', async () => {
    firstContentIn(15_000);
    const started = Date.now();
    const r = ok(await call('launch_app', { restart: true }));
    const took = Date.now() - started;
    expect(r.text).toContain(LISTS_NOTHING);
    // the launch's own settle, then that watch: nothing near a web page's 10 s
    expect(took).toBeGreaterThan(FIRST_CONTENT_MS);
    expect(took).toBeLessThan(FIRST_CONTENT_MS + 6_000);
    firstContentIn(undefined);
  }, 30_000);
});
