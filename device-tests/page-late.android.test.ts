import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Adb, androidProvider } from './workspace.js';
import { type Answer, type Call, opsOn } from './helpers.js';

/**
 * What comes late on the emulator or phone APPDYNO_ANDROID_SERIAL names: the fixture's web screen whose page joins the
 * tree 2.5 s after the web view is up (`appdyno-fixture://open/web_late`).
 */
const APP = 'dev.appdyno.fixture';
const ANDROID = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const STATE = mkdtempSync(join(tmpdir(), 'appdyno-page-late-'));
const LOADING = 'the web page was still loading';

const ok = <A extends Answer>(r: A) => {
  expect(r.error ? r.text : '').toBe('');
  return r;
};

describe.skipIf(!ANDROID)('what comes late after a link or a launch, on Android', () => {
  let o: ReturnType<typeof opsOn>;
  let call: Call;

  beforeAll(async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', STATE);
    o = opsOn(androidProvider(new Adb()), ANDROID, APP);
    call = o.call;
    ok(await call('launch_app', { restart: true, read: 'none' }));
  });
  afterAll(() => {
    o.ctx.close();
  });

  it('answers a link with the web page that joins the tree after its web view is up', async () => {
    const started = Date.now();
    const r = ok(await call('open_link', { url: 'appdyno-fixture://open/web_late' }));
    expect(r.text).toContain('Web content');
    expect(r.text).not.toContain(LOADING);
    expect(Date.now() - started).toBeLessThan(10_000);
  }, 30_000);
});
