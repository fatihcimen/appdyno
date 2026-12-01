import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Adb, androidProvider } from './workspace.js';
import { type Answer, type Call, opsOn } from './helpers.js';

/**
 * `screen views` on the emulator or phone APPDYNO_ANDROID_SERIAL names: a screen of the fixture for each framework it
 * labels, read from the system's own dump of the activity in front, of the debug build as installed and with no probe.
 */
const APP = 'dev.appdyno.fixture';
const ANDROID = process.env.APPDYNO_ANDROID_SERIAL ?? '';
/** One for the file: a describe in a folder of its own finds no agent there, and the one it starts ends the last. */
const STATE = mkdtempSync(join(tmpdir(), 'appdyno-views-'));

const ok = <A extends Answer>(r: A) => {
  expect(r.error ? r.text : '').toBe('');
  return r;
};

describe.skipIf(!ANDROID)('the native views on Android', () => {
  let o: ReturnType<typeof opsOn>;
  let call: Call;
  /** The views once the activity a link opens is the one in front: it starts after the link's answer. */
  const viewsOf = async (screen: string, activity: string, raw = false) => {
    ok(await call('open_link', { url: `appdyno-fixture://open/${screen}`, read: 'none' }));
    let r: Awaited<ReturnType<typeof call<'read_screen'>>> | undefined;
    await vi.waitFor(
      async () => {
        r = ok(await call('read_screen', { views: true, raw }));
        expect(r.text).toContain(`(${APP}.${activity})`);
      },
      { timeout: 10_000, interval: 500 },
    );
    if (!r) throw new Error('no views');
    return r;
  };

  beforeAll(async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', STATE);
    o = opsOn(androidProvider(new Adb()), ANDROID, APP);
    call = o.call;
    ok(await call('launch_app', { restart: true, read: 'none' }));
  });
  afterAll(() => {
    o.ctx.close();
  });

  it.each([
    ['compose', 'ComposeActivity', 'Compose'],
    ['web', 'WebActivity', 'web view'],
    ['form', 'FormActivity', 'Android views'],
  ])('labels the fixture %s screen, %s, as %s', async (screen, activity, framework) => {
    const r = await viewsOf(screen, activity);
    expect(r.text.split('\n')[0]).toBe(`framework: ${framework}`);
  });

  it("places a view where the accessibility tree has it, in the screen's pixels", async () => {
    const r = await viewsOf('form', 'FormActivity', true);
    const id = `${APP}:id/submit`;
    const view = r.data.views?.find((v) => v.id === id);
    const node = ok(await call('read_screen', { raw: true })).data.nodes?.find(
      (n) => n.identifier === id,
    );
    expect(view?.flags).toContain('clickable');
    expect(node?.rect).toBeDefined();
    expect(view?.rect).toEqual(node?.rect);
  });

  it('says where a scroll leaves places as laid out, and that a dialog over the activity is not there', async () => {
    await viewsOf('showcase', 'ShowcaseActivity');
    ok(await call('swipe_screen', { direction: 'up', distance: 600, read: 'none' }));
    expect(ok(await call('read_screen', { views: true })).text).toMatch(
      /\nunder android\.widget\.ScrollView at 0,0 .* places are its layout's/,
    );
    await viewsOf('dialog', 'DialogActivity');
    ok(await call('tap_screen', { selector: { id: 'open_dialog' }, read: 'none' }));
    await vi.waitFor(async () =>
      expect(ok(await call('read_screen', { views: true })).text).toContain(
        'a window over the activity, as a dialog or a menu, is not in these views: the elements on the screen have it',
      ),
    );
    ok(await call('press_key', { key: 'back', read: 'none' }));
  });

  /** What `read_screen views` with a selector says of a view, each read `times` over: the same lines every time. */
  const placed = async (id: string, times = 5) => {
    const said = new Set<string>();
    for (let i = 0; i < times; i++)
      said.add(ok(await call('read_screen', { views: true, selector: { id } })).text);
    expect(said.size).toBe(1);
    return [...said][0]?.split('\n').slice(1) ?? [];
  };

  it("reads a view's layout parameters from inside the debug build, as res/layout/layouts.xml gives them", async () => {
    await viewsOf('layouts', 'LayoutsActivity');
    expect(await placed('layouts_note')).toEqual([
      '  in ConstraintLayout',
      '  width = 0dp (match_constraint)',
      '  height = wrap_content',
      '  start = @id/layouts_title.start',
      '  end = parent.end - 10dp',
      '  top = @id/layouts_title.bottom + 8dp',
      '  horizontal bias = 0.3',
      '  padding = 12dp horizontal, 4dp vertical',
    ]);
    expect(await placed('layouts_right')).toEqual([
      '  in ConstraintLayout',
      '  width = wrap_content',
      '  height = wrap_content',
      '  start = @id/layouts_left.end',
      '  end = parent.end - 16dp',
      '  baseline = @id/layouts_left.baseline',
      '  horizontal chain = @id/layouts_left, @id/layouts_right: spread_inside',
    ]);
    expect(await placed('layouts_fixed')).toEqual([
      '  in LinearLayout, horizontal, gravity center_vertical, weightSum 3',
      '  width = 0dp',
      '  height = 40dp',
      '  weight = 1',
      '  layout_gravity = bottom',
      '  marginStart = 4dp',
    ]);
  });

  it('says that Compose places what the view holding a Compose layout holds', async () => {
    await viewsOf('compose', 'ComposeActivity');
    const role = 'androidx.compose.ui.platform.AndroidComposeView';
    // its lines, then the read's notes at the answer's tail, as what a read of Compose cannot give
    for (let i = 0; i < 5; i++)
      expect(
        ok(await call('read_screen', { views: true, selector: { role } })).text.split('\n'),
      ).toContain('  what it holds is placed by Compose, whose modifiers this read does not reach');
  });

  it('launches with no probe, saying that none is needed', async () => {
    const r = ok(await call('launch_app', { probe: true, read: 'none' }));
    expect(r.text).toContain(
      'this device reads its views without a probe: read_screen views needs none',
    );
  });

  it('refuses an app whose main thread does not answer, and reads it once it does', async () => {
    ok(await call('launch_app', { restart: true, read: 'none' }));
    ok(await call('tap_screen', { selector: { text: 'Freeze' }, read: 'none' }));
    const r = await call('read_screen', { views: true });
    expect(r.data.code).toBe('TIMEOUT');
    expect(r.text).toContain(`${APP}/.MainActivity did not give its views: it is not answering`);
    await vi.waitFor(async () => ok(await call('read_screen', { views: true })), {
      timeout: 20_000,
      interval: 1_000,
    });
  });
});
