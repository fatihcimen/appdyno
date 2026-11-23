import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { FIRST_CONTENT_MS, NOTHING_LISTED } from '../packages/ops/src/noticed.js';
import { Adb, androidProvider } from './workspace.js';
import { type Answer, type Call, opsOn } from './helpers.js';

/**
 * What comes late on the emulator or phone APPDYNO_ANDROID_SERIAL names: the fixture's web screen whose page joins the
 * tree 2.5 s after the web view is up (`appdyno-fixture://open/web_late`), and its home screen `files/first_content_ms`
 * after an empty window, as a React Native app's comes once its code ran.
 */
const APP = 'dev.appdyno.fixture';
const ANDROID = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const STATE = mkdtempSync(join(tmpdir(), 'appdyno-page-late-'));
const LOADING = 'the web page was still loading';

const ok = <A extends Answer>(r: A) => {
  expect(r.error ? r.text : '').toBe('');
  return r;
};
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

  it('answers a launch with the first screen that comes after an empty window', async () => {
    // past what the launch's own settle covers: 1.5 s was within it on an API 37 emulator
    firstContentIn(3_500);
    const r = ok(await call('launch_app', { restart: true }));
    expect(r.text).toContain('appdyno fixture');
    expect(r.text).not.toContain(NOTHING_LISTED);
  }, 30_000);

  it('says a launch lists nothing once its own watch is over, where nothing has come, and waits no more', async () => {
    firstContentIn(15_000);
    const started = Date.now();
    const r = ok(await call('launch_app', { restart: true }));
    const took = Date.now() - started;
    expect(r.text).toContain(NOTHING_LISTED);
    // the launch's own settle, then that watch: nothing near a web page's 10 s
    expect(took).toBeGreaterThan(FIRST_CONTENT_MS);
    expect(took).toBeLessThan(FIRST_CONTENT_MS + 6_000);
    firstContentIn(undefined);
  }, 30_000);
});
