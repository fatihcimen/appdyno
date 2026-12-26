import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Tree } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { connect } from './shared.js';

/** A screen read on a device, as the agent sent it. */
const recorded = (name: string) =>
  JSON.parse(
    readFileSync(join(import.meta.dirname, '../fixtures/apps', `${name}.json`), 'utf8'),
  ) as Tree;

const FIXTURE_APP = { defaults: { app: 'dev.appdyno.fixture' } };
const CLOSES = 'close it (back, or a tap outside) or act in it';

/** The fake app, its screen read as `nodes` from the read `n` on, as an app that moves on by itself. */
class MovesOn extends FakeDevice {
  reads = 0;
  constructor(
    readonly after: number,
    readonly to: string,
  ) {
    super();
  }
  override tree() {
    if (++this.reads > this.after) this.screen = this.to;
    return super.tree();
  }
}

describe('what covers the app', () => {
  it('says first that a bottom sheet is open over the app, where a wait runs out', async () => {
    const d = new FakeDevice();
    d.fixture = recorded('android-fixture-sheet');
    const { call } = await connect(d, FIXTURE_APP);
    const r = await call('run_steps', {
      steps: [{ tool: 'check_element', selector: { id: 'next_button' }, timeoutMs: 300 }],
      read: 'none',
    });
    expect(r.data.code).toBe('CHECK_FAILED');
    expect(r.text).toContain(
      `1. check_element failed, the rest were not run: a bottom sheet is open over the app: "Choose a plan"; ${CLOSES}; id="next_button" not shown after 300 ms; nearest: `,
    );
  });

  it('says it too where the page under the sheet is read beside it, as Android 17 reads it coming in', async () => {
    const sheet = recorded('android-fixture-sheet');
    const page = sheet.nodes.length;
    const d = new FakeDevice();
    d.fixture = {
      ...sheet,
      windows: [
        ...sheet.windows.map((w) => (w.type === 1 ? { ...w, layer: 2 } : w)),
        {
          type: 1,
          pkg: 'dev.appdyno.fixture',
          layer: 0,
          b: [0, 142, 1080, 2361],
          active: false,
          focused: false,
        },
      ],
      nodes: [
        ...sheet.nodes,
        { p: -1, w: 2, c: 'android.widget.LinearLayout', b: [0, 142, 1080, 2361], f: 17 },
        { p: page, w: 2, c: 'android.widget.TextView', t: 'Plans', b: [32, 238, 1048, 300], f: 17 },
        {
          p: page,
          w: 2,
          c: 'android.widget.Button',
          id: 'dev.appdyno.fixture:id/next_button',
          t: 'NEXT',
          b: [32, 300, 1048, 426],
          f: 19,
        },
      ],
    };
    const { call } = await connect(d, FIXTURE_APP);
    const r = await call('run_steps', {
      steps: [{ tool: 'tap_screen', selector: { id: 'next_button' } }],
      read: 'none',
    });
    expect(r.text).toMatch(
      /^NOT_FOUND: 1\. tap_screen failed, the rest were not run: a bottom sheet is open over the app: "Choose a plan"; close it \(.+\) or act in it; no element matches id="next_button"/,
    );
    expect(d.calls.filter((c) => c.name === 'act')).toEqual([]);
  });

  it(
    'says it of a dialog where a touch finds no target, a ref is stale, or a check finds none',
    fakeTimed(async () => {
      const d = new FakeDevice();
      d.fixture = recorded('android-fixture-dialog');
      const { call } = await connect(d, FIXTURE_APP);
      const over = `a dialog is open over the app: "Emin misiniz?"; ${CLOSES}; `;
      const tap = await call('tap_screen', { selector: { text: 'Next' }, read: 'none' });
      expect(tap.text).toContain(`NOT_FOUND: ${over}no element matches text="Next" after`);
      const stale = await call('tap_screen', { ref: '@zz9z', read: 'none' });
      expect(stale.text).toContain(`STALE: ${over}stale ref: @zz9z is not on this screen`);
      const check = await call('check_element', { selector: { text: 'Next' } });
      expect(check.text).toContain(`CHECK_FAILED: ${over}text="Next" is not on the screen`);
      const alone = await call('check_element', { selector: { text: 'Next' }, timeoutMs: 300 });
      expect(alone.text).toContain(`CHECK_FAILED: ${over}text="Next" not shown after 300 ms`);
    }),
  );

  it('says it of another app the session opened, not of one that came to the front by itself', async () => {
    const over = `a dialog is open over the app: "Emin misiniz?"; ${CLOSES}; `;
    const d = new FakeDevice();
    d.fixture = recorded('android-fixture-dialog');
    const { call } = await connect(d, { defaults: { app: 'dev.example.first' } });
    const check = () => call('check_element', { selector: { text: 'Next' } });
    expect((await check()).text).not.toContain('open over the app');
    await call('launch_app', { app: 'dev.appdyno.fixture', read: 'none' });
    expect((await check()).text).toContain(`CHECK_FAILED: ${over}text="Next" is not on the screen`);
    const tap = await call('tap_screen', { selector: { text: 'Next' }, read: 'none' });
    expect(tap.text).toContain(`NOT_FOUND: ${over}no element matches text="Next" after`);
  });

  it('says nothing where the app is whole: a keyboard, a share sheet, a permission prompt, the launcher', async () => {
    for (const [name, app] of [
      ['android-fixture-keyboard', 'dev.appdyno.fixture'],
      ['android-share-over-fixture', 'dev.appdyno.fixture'],
      ['android-fixture-permission', 'dev.appdyno.fixture'],
      ['android-home', 'com.google.android.apps.nexuslauncher'],
    ] as const) {
      const d = new FakeDevice();
      d.fixture = recorded(name);
      const { call } = await connect(d, { defaults: { app } });
      const r = await call('check_element', { selector: { id: 'nothing_here' }, timeoutMs: 300 });
      expect(r.error, name).toBe(true);
      expect(r.text, name).not.toContain('open over the app');
    }
  });
});

describe('what a read leaves unlisted', () => {
  const HELD = 'what is under it is not listed until it closes';
  const read = async (name: string, change: (t: Tree) => Tree = (t) => t, app?: string) => {
    const d = new FakeDevice();
    d.fixture = change(recorded(name));
    const { call } = await connect(d, app ? { defaults: { app } } : FIXTURE_APP);
    return { d, call, r: await call('read_screen') };
  };

  it('is what lies under a dialog or a sheet, said in one line with its words', async () => {
    const dialog = await read('android-fixture-dialog');
    expect(dialog.r.text.split('\n').at(-1)).toBe(
      `a dialog is open over the app: "Emin misiniz?"; ${HELD}`,
    );
    expect(dialog.r.data.warnings).toBeUndefined();
    const sheet = await read('android-fixture-sheet');
    expect(sheet.r.text).toContain(
      `\na bottom sheet is open over the app: "Choose a plan"; ${HELD}`,
    );
    // after an action too, whose screen may be told by what differs alone
    const tap = await sheet.call('tap_screen', { selector: { text: 'Choose a plan' } });
    expect(tap.text).toContain(`\na bottom sheet is open over the app: "Choose a plan"; ${HELD}\n`);
  });

  it('is not said of a window of all the screen, a keyboard, a system prompt or a share sheet', async () => {
    for (const [name, app] of [
      ['android-fixture-keyboard', 'dev.appdyno.fixture'],
      ['android-share-over-fixture', 'dev.appdyno.fixture'],
      ['android-fixture-permission', 'dev.appdyno.fixture'],
      ['android-settings', 'com.android.settings'],
    ] as const)
      expect((await read(name, undefined, app)).r.text, name).not.toContain('not listed');
    // a sheet pulled up over all the app has, between the bars
    const { r } = await read('android-fixture-sheet', (t) => ({
      ...t,
      nodes: t.nodes.map((n) =>
        n.id?.endsWith(':id/design_bottom_sheet') ? { ...n, b: [0, 142, 1080, 2361] } : n,
      ),
    }));
    expect(r.text).not.toContain('not listed');
  });

  it('is not said of a dialog of an app that came to the front by itself, which is said as that', async () => {
    const { r } = await read('android-fixture-dialog', undefined, 'dev.example.first');
    expect(r.text).toContain('the app is not in the foreground');
    expect(r.text).not.toContain('not listed');
  });

  it('is what a limit cut off, with how much where the agent told it, and no part that could not be read', async () => {
    const cut = (more: Partial<Tree>) => read('android-settings', (t) => ({ ...t, ...more }));
    const n = recorded('android-settings').nodes.length;
    const said = (what: string, at = n) =>
      `\nthe read stopped at its limit, after ${at} elements: ${what} left out, so one not listed here may still be there`;
    const known = await cut({ truncated: true, left: 1234 });
    expect(known.r.text).toContain(said('at least 1234 more were'));
    // an iOS runner says that it was cut, and not by how much: known for the limit by its size
    const many = await read('android-settings', (t) => ({
      ...t,
      truncated: true,
      nodes: [
        ...t.nodes,
        ...Array.from({ length: 5_000 - n }, () => ({
          p: 0,
          w: 0,
          c: 'android.view.View',
          b: [0, 0, 0, 0] as [number, number, number, number],
          f: 0,
        })),
      ],
    }));
    expect(many.r.text).toContain(said('the rest was', 5_000));
    expect((await cut({ truncated: true })).r.text).not.toContain('left out');
  });
});

describe('a wait for an element to show', () => {
  it('passes once the element holds through the quiet window, with one read more', async () => {
    const d = new FakeDevice();
    const { call } = await connect(d);
    const r = await call('check_element', { selector: { text: 'Form' }, timeoutMs: 3_000 });
    expect(r.error).toBe(false);
    expect(r.done).toMatch(/^found: @\w+ "Form"/);
    expect(d.calls.filter((c) => c.name === 'tree')).toHaveLength(2);
  });

  it('passes on no frame of a screen on its way out, and says it was shown', async () => {
    const d = new MovesOn(1, 'form');
    const { call } = await connect(d);
    const r = await call('check_element', { selector: { text: 'Form' }, timeoutMs: 600 });
    expect(r.data.code).toBe('CHECK_FAILED');
    expect(r.done).toMatch(
      /^CHECK_FAILED: text="Form" not shown after 600 ms; it was shown, then the screen changed to "Bilgiler"; nearest: /,
    );
  });

  it('holds on a screen whose layout moves while its element stays, as under a banner', async () => {
    const d = new FakeDevice();
    let n = 0;
    const read = d.tree.bind(d);
    d.tree = async () => ({ ...(await read()), hash: `moving-${String(n++)}` });
    const { call } = await connect(d);
    const r = await call('check_element', { selector: { text: 'Form' }, timeoutMs: 3_000 });
    expect(r.error).toBe(false);
  });
});

describe('what came between two steps', () => {
  it(
    'says a wait showed the target, and the screen changed before the step that missed it',
    fakeTimed(async () => {
      const d = new FakeDevice();
      const press = d.key.bind(d);
      // a key the app takes as leaving: what the wait showed is gone by the touch
      d.key = (...a: Parameters<FakeDevice['key']>) => {
        d.screen = 'form';
        return press(...a);
      };
      const { call } = await connect(d);
      const r = await call('run_steps', {
        steps: [
          { tool: 'check_element', selector: { text: 'Form' }, timeoutMs: 3_000 },
          { tool: 'press_key', key: 'tab' },
          { tool: 'tap_screen', selector: { text: 'Form' } },
        ],
        read: 'none',
      });
      expect(r.data.code).toBe('NOT_FOUND');
      expect(r.text.split('\n').slice(0, 4)).toEqual([
        'NOT_FOUND: 1. text="Form" shown',
        '2. pressed tab',
        expect.stringMatching(
          /^3\. tap_screen failed, the rest were not run: no element matches text="Form"/,
        ),
        'text="Form" was shown at step 1, and the screen changed to "Bilgiler" before step 3',
      ]);
    }),
  );
});

describe('a tap on an icon of the home screen', () => {
  it('says once a call that launch_app opens an app more steadily', async () => {
    const d = new FakeDevice();
    d.fixture = recorded('android-home');
    d.foreground = () => Promise.resolve('com.google.android.apps.nexuslauncher');
    const { call } = await connect(d, {
      defaults: { app: 'com.google.android.apps.nexuslauncher' },
    });
    const r = await call('run_steps', {
      steps: [
        { tool: 'tap_screen', x: 540, y: 1200 },
        { tool: 'tap_screen', x: 540, y: 1200 },
      ],
      read: 'none',
    });
    const hint =
      'launch_app opens an app more steadily than its icon: it waits for the app in front, and settles';
    expect(r.text.split('\n').slice(0, 2)).toEqual([
      `1. tapped 540,1200; ${hint}`,
      '2. tapped 540,1200',
    ]);
  });
});
