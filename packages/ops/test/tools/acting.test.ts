import { must } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pinchPaths, swipeLine } from '../../src/gesture-paths.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { tree } from '@appdyno/testing/fake-screens.js';
import { connect, refOf } from './shared.js';

// a virtual device's numbers are noisy under host load: these answers must not depend on this Mac's
vi.mock('node:os', async (original) => ({
  ...(await original<typeof import('node:os')>()),
  loadavg: () => [0, 0, 0],
}));

describe('act and read', () => {
  let t: Awaited<ReturnType<typeof connect>>;
  beforeEach(async () => {
    t = await connect();
  });

  it('a tap by ref acts on the element centre with a settle, and answers with the diff', async () => {
    const screen = (await t.textOf('read_screen')).text;
    expect(screen).toContain('foreground: dev.app');
    const form = refOf(screen, 'Form');
    const r = await t.textOf('tap_screen', { ref: form });
    expect(r.error).toBe(false);
    const act = must(
      t.device.calls.find((c) => c.name === 'act'),
      'a touch',
    );
    expect(act.args[0]).toEqual({ kind: 'tap', x: 540, y: 350 });
    expect(act.args[1]).toMatchObject({ settle: { quietMs: 200, maxMs: 3000 }, read: 'tree' });
    expect((act.args[1] as { before?: string }).before).toBeDefined();
    expect(r.text).toMatch(/^tapped @\w+ "Form"/);
    // another screen: the full view comes back
    expect(r.text).toContain('"Gönder"');
  });

  it('refuses a ref that is not on the current screen', async () => {
    await t.textOf('read_screen');
    const r = await t.textOf('tap_screen', { ref: '@zzzz' });
    expect(r).toMatchObject({ error: true });
    expect(r.text).toContain('stale ref');
    expect(r.text).toMatch(/\nhint: \S/);
  });

  it('taps a ref that only screen raw gives, at its middle', async () => {
    const r = await t.call('read_screen', { raw: true });
    const nodes = (r.structuredContent?.nodes ?? []) as { ref?: string; type: string }[];
    const root = must(
      nodes.find((n) => n.type === 'android.widget.FrameLayout')?.ref,
      'the root ref',
    );
    expect(r.content[0]?.text).not.toContain(root);
    const tap = await t.textOf('tap_screen', { ref: root });
    expect(tap.error).toBe(false);
    expect(tap.text).toMatch(new RegExp(`^tapped ${root} `));
    expect(t.device.calls.find((c) => c.name === 'act')?.args[0]).toEqual({
      kind: 'tap',
      x: 540,
      y: 1200,
    });
  });

  it('says a text it tapped held the words asked for only as a part of a paragraph', async () => {
    const paragraph =
      'Istanbul is the largest city in Turkey. With a population of over 15 million, it is home to 18% of the people of the country.';
    t.device.fixture = tree([
      { t: paragraph, b: [0, 300, 1080, 600] },
      { c: 'android.widget.Button', t: 'Form', b: [0, 700, 1080, 800], f: 19 },
    ]);
    const home = await t.textOf('tap_screen', { selector: { text: 'Home' } });
    expect(home.text).toMatch(
      /^tapped @\w+ "Istanbul is the largest city in Turkey\. With a population o…" \(only a part of its words: nothing here reads "Home" alone\)/,
    );
    const form = await t.textOf('tap_screen', { selector: { text: 'Form' } });
    expect(form.text).toMatch(/^tapped @\w+ "Form"(\n|$)/);
    const scrolled = await t.textOf('swipe_screen', { until: { text: 'population' } });
    expect(scrolled.text).toMatch(
      /^found @\w+ text ".*" 540,450 after 0 swipes \(only a part of its words: nothing here reads "population" alone\)/,
    );
  });

  it('says what a ref that went away was, and what is there in its place', async () => {
    const home = (await t.textOf('read_screen')).text;
    const form = refOf(home, 'Form');
    // the screen changed under the agent: another one is in front by the time it taps
    await t.textOf('tap_screen', { ref: form });
    const r = await t.textOf('tap_screen', { ref: form });
    expect(r).toMatchObject({ error: true });
    expect(r.text).toMatch(
      new RegExp(
        `^STALE: stale ref: ${form} "Form" is not on this screen; nearest: [^\\n]+ \\(no touch was sent\\)\\nscreen unchanged \\(3 elements\\)\\nhint: the screen now is above: act on what it shows$`,
      ),
    );
    // read none asks for no screen, and is told to read it
    const blind = await t.textOf('tap_screen', { ref: form, read: 'none' });
    expect(blind.text).toMatch(
      /\(no touch was sent\)\nhint: read the screen again, and act on what it shows now$/,
    );
  });

  it('refuses a selector nothing matches with the screen as it is now, so that no read follows', async () => {
    await t.textOf('read_screen');
    const same = await t.textOf('tap_screen', { selector: { text: 'Gönder' } });
    expect(same.text).toMatch(
      /^NOT_FOUND: no element matches text="Gönder" after 1500 ms; nearest: [^\n]+ \(no touch was sent\)\nscreen unchanged \(3 elements\)\nhint: the screen now is above; use swipe_screen with until if it may be further along a list$/,
    );
    // the app moved on by itself since the screen was shown: the refusal says what changed
    t.device.screen = 'form';
    const moved = await t.textOf('tap_screen', { selector: { text: 'İzin' } });
    expect(moved.text).toMatch(
      /\(no touch was sent\)\nforeground: dev\.app\n3 elements: [^]*"Gönder"[^]*\nhint: the screen now is above; /,
    );
    // and the next answer's diff is against the screen the refusal showed
    const next = await t.textOf('tap_screen', { selector: { text: 'Gönder' } });
    expect(next.text).toMatch(/^tapped @\w+ "Gönder"\nscreen changed: \+1 -0 ~0 /);
  });

  it('answers a small change as a diff and an unchanged screen in one line', async () => {
    const home = (await t.textOf('read_screen')).text;
    const form = (await t.textOf('tap_screen', { ref: refOf(home, 'Form') })).text;
    const sent = await t.textOf('tap_screen', { ref: refOf(form, 'Gönder') });
    expect(sent.text).toContain('screen changed: +1 -0 ~0');
    expect(sent.text).toContain('+ @');
    expect(sent.text).toContain('"Gönderildi"');
    const again = await t.textOf('tap_screen', { ref: refOf(form, 'Gönder') });
    expect(again.text).toContain('screen unchanged');
  });

  it('read none acts without a settle or a read', async () => {
    await t.textOf('read_screen');
    const r = await t.textOf('tap_screen', { x: 10, y: 10, read: 'none' });
    expect(r.text).toBe('tapped 10,10');
    expect(t.device.calls.at(-1)?.args[1]).toMatchObject({ settle: false, read: 'none' });
  });

  it('names the read a touch was aimed on with read none too, so that the device refuses it in another window', async () => {
    await t.textOf('read_screen');
    const { hash } = t.device.current();
    const at = { x: 10, y: 10, read: 'none' };
    await t.textOf('tap_screen', at);
    expect(t.device.calls.at(-1)?.args[1]).toEqual({ settle: false, read: 'none', before: hash });
    // aimed on no read: the one before is of the screen before that touch
    await t.textOf('tap_screen', at);
    expect(t.device.calls.at(-1)?.args[1]).toEqual({ settle: false, read: 'none' });
  });

  it('types into a field by ref without echoing the text', async () => {
    const home = (await t.textOf('read_screen')).text;
    const form = (await t.textOf('tap_screen', { ref: refOf(home, 'Form') })).text;
    const r = await t.textOf('type_text', {
      ref: refOf(form, 'Adınız'),
      text: 'İş Gören 5551234',
      replace: true,
    });
    expect(r.text).toMatch(/^typed \(16 characters\)/);
    expect(r.text).not.toContain('5551234');
    expect(t.device.typed).toEqual(['İş Gören 5551234']);
    expect(t.device.calls.find((c) => c.name === 'typeText')?.args[0]).toMatchObject({
      at: { x: 540, y: 350 },
      replace: true,
    });
  });

  it('says text the field read back wrong was not submitted, where the device pressed no Enter', async () => {
    const home = (await t.textOf('read_screen')).text;
    const form = (await t.textOf('tap_screen', { ref: refOf(home, 'Form') })).text;
    const typed = t.device.typeText.bind(t.device);
    t.device.typeText = async (text, o) => ({
      ...(await typed(text, o)),
      verified: false,
      submitted: false,
    });
    const r = await t.textOf('type_text', {
      ref: refOf(form, 'Adınız'),
      text: 'quick',
      submit: true,
    });
    expect(r.text).toMatch(
      /^typed \(5 characters, the field read back holds other text, so it was not submitted\)/,
    );
  });

  it('says what a field holds instead, and the layout an iPhone with nothing installed sent the keys by', async () => {
    const home = (await t.textOf('read_screen')).text;
    const form = (await t.textOf('tap_screen', { ref: refOf(home, 'Form') })).text;
    const typed = t.device.typeText.bind(t.device);
    // as an iPhone 13 Pro Max whose lockdown named US QWERTY typed by Turkish Q
    t.device.typeText = async (text, o) => ({
      ...(await typed(text, o)),
      verified: false,
      landed: 'Kapı',
      layout: 'US QWERTY',
    });
    const r = await t.textOf('type_text', { ref: refOf(form, 'Adınız'), text: 'Kapi' });
    expect(r.error).toBe(false);
    expect(r.text).toMatch(
      /^typed \(4 characters, the field read back holds other text: "Kapı"\); the keys went by US QWERTY, the keyboard this phone's lockdown names, and a phone typing by another layout puts other letters: switch its keyboard to US QWERTY, or build the signed runner/,
    );
    // read back by nothing, the layout is said all the same; read back true, nothing is
    Object.assign(t.device, {
      typeText: async (text: string, o?: Parameters<typeof typed>[1]) => {
        const { verified: _verified, ...rest } = await typed(text, o);
        return { ...rest, layout: 'US QWERTY' };
      },
    });
    const unread = await t.textOf('type_text', { ref: refOf(form, 'Adınız'), text: 'Kapi' });
    expect(unread.text).toMatch(
      /^typed \(4 characters, not read back\); the keys went by US QWERTY/,
    );
    t.device.typeText = async (text, o) => ({
      ...(await typed(text, o)),
      verified: true,
      layout: 'US QWERTY',
    });
    const seen = await t.textOf('type_text', { ref: refOf(form, 'Adınız'), text: 'Kapi' });
    expect(seen.text).not.toContain('US QWERTY');
  });

  it("names the layout a letter's key went by where nothing read it back", async () => {
    await t.textOf('read_screen');
    const key = t.device.key.bind(t.device);
    t.device.key = async (k, o, m) => ({ ...(await key(k, o, m)), layout: 'US QWERTY' });
    const r = await t.textOf('press_key', { key: 'a' });
    expect(r.text).toMatch(/^pressed a; the keys went by US QWERTY/);
  });

  it('says keys no field reported the focus for and none read back are not typed into anything', async () => {
    const home = (await t.textOf('read_screen')).text;
    const form = (await t.textOf('tap_screen', { ref: refOf(home, 'Form') })).text;
    const typed = t.device.typeText.bind(t.device);
    // as the runner answers where a field never reported the focus and none read back holds the text: no verdict
    // (Settings' search on an iPhone, until it restarted); the fake's own answer always has one, so it is set in place
    Object.assign(t.device, {
      typeText: async (text: string, o?: Parameters<typeof typed>[1]) => {
        const { verified: _verified, ...r } = await typed(text, o);
        return { ...r, noFocus: true };
      },
    });
    const r = await t.textOf('type_text', { ref: refOf(form, 'Adınız'), text: 'Kapı zili' });
    expect(r.text).toMatch(
      /^sent the keys of 9 characters, but no field reported the keyboard focus and none read back holds them/,
    );
    // where a field showed them, they were typed
    t.device.typeText = async (text, o) => ({
      ...(await typed(text, o)),
      noFocus: true,
      verified: true,
    });
    const seen = await t.textOf('type_text', { ref: refOf(form, 'Adınız'), text: 'Kapı zili' });
    expect(seen.text).toMatch(/^typed \(9 characters\)/);
  });

  it('settles and reads the screen itself where the device answered with no settle and no screen', async () => {
    const home = (await t.textOf('read_screen')).text;
    const form = (await t.textOf('tap_screen', { ref: refOf(home, 'Form') })).text;
    // as the iOS runner answers where its own settle would outlast its time, the app having gone meanwhile
    t.device.typeText = () => {
      t.device.screen = 'home';
      return Promise.resolve({ mode: 'setText', verified: false, focusMs: 5 });
    };
    const reads = t.device.calls.filter((c) => c.name === 'tree').length;
    const r = await t.textOf('type_text', {
      ref: refOf(form, 'Adınız'),
      text: '5321234567',
      replace: true,
    });
    expect(r.error).toBe(false);
    expect(r.text).toMatch(/^typed \(10 characters, the field read back holds other text\)/);
    expect(t.device.calls.filter((c) => c.name === 'tree').length).toBeGreaterThan(reads);
    expect(r.text).toContain('"Form"');
  });

  it(
    'runs steps with one read at the end, and stops at a stale ref before doing anything',
    fakeTimed(async () => {
      const home = (await t.textOf('read_screen')).text;
      const bad = await t.textOf('run_steps', { steps: [{ tool: 'tap_screen', ref: '@zz99' }] });
      expect(bad.error).toBe(true);
      expect(t.device.calls.filter((c) => c.name === 'act')).toHaveLength(0);
      const r = await t.textOf('run_steps', {
        steps: [
          { tool: 'tap_screen', ref: refOf(home, 'Form') },
          { tool: 'type_text', text: 'Ali' },
          { tool: 'press_key', key: 'enter' },
        ],
      });
      expect(r.text.split('\n').slice(0, 3)).toEqual([
        '1. tapped ' + refOf(home, 'Form') + ' "Form"',
        '2. typed (3 characters)',
        '3. pressed enter',
      ]);
      const reads = t.device.calls
        .filter((c) => c.name === 'act')
        .map((c) => (c.args[1] as { read?: string }).read);
      // tap, the fake's typing, then the key with the one read
      expect(reads).toEqual(['none', 'none', 'tree']);
    }),
  );

  it('answers only a system permission prompt', async () => {
    const home = (await t.textOf('read_screen')).text;
    const none = await t.textOf('answer_alert', { answer: 'allow' });
    expect(none.text).toContain('no system alert is open');
    const asked = await t.textOf('tap_screen', { ref: refOf(home, 'İzin') });
    expect(asked.text).toContain('answer it with answer_alert');
    const r = await t.textOf('answer_alert', { answer: 'allow' });
    expect(r.text).toContain('"Uygulamayı kullanırken"');
    expect(t.device.permissionUp).toBe(false);
  });

  it('sends a screenshot once per screen, says so as an answer, and sends it to one who asks once more', async () => {
    await t.textOf('read_screen');
    const r = await t.call('take_screenshot');
    expect(r.content.map((c) => c.type)).toEqual(['text', 'image']);
    expect(r.content[0]?.text).toContain('its pixel x,y is tapped at x × 2.348, y × 2.348');
    const again = await t.call('take_screenshot');
    expect(again.isError).toBeFalsy();
    expect(again.content.map((c) => c.type)).toEqual(['text']);
    expect(again.content[0]?.text).toMatch(
      /^the screen has not changed since the last image, \d+ s ago: nothing new to see; asked once more, it is sent$/,
    );
    expect(again.structuredContent).toMatchObject({ unchanged: true, width: 460, height: 1024 });
    // the memory is this server's: a client that shortened its conversation has the last image no more
    const third = await t.call('take_screenshot');
    expect(third.content.map((c) => c.type)).toEqual(['text', 'image']);
    expect(third.structuredContent).not.toHaveProperty('unchanged');
    expect((await t.call('take_screenshot')).content.map((c) => c.type)).toEqual(['text']);
    // an action between, and the next one is a first again
    await t.textOf('tap_screen', { x: 1, y: 1, read: 'none' });
    expect((await t.call('take_screenshot')).content.map((c) => c.type)).toEqual(['text', 'image']);
  });

  it('sends one again where the picture changed by itself, as a player it shows runs on', async () => {
    let second = 32;
    const picture = t.device.screenshot.bind(t.device);
    t.device.screenshot = async () => ({ ...(await picture()), data: Buffer.from([second]) });
    await t.textOf('read_screen');
    expect((await t.textOf('take_screenshot')).error).toBe(false);
    second = 40;
    expect((await t.textOf('take_screenshot')).error).toBe(false);
    expect((await t.textOf('take_screenshot')).text).toContain('not changed since the last image');
  });

  it('turns a device failure into an error that says what to do', async () => {
    await t.textOf('read_screen');
    t.device.fail = new DeviceError('TIMEOUT', 'act did not answer');
    const r = await t.textOf('tap_screen', { x: 1, y: 1 });
    expect(r.error).toBe(true);
    expect(r.text).toMatch(
      /^TIMEOUT: act did not answer \(the touch may have been sent: .*\)\nhint: .*try again$/,
    );
  });
});

describe('policy', () => {
  it('refuses file, intent and script links, opens app and web links in the app', async () => {
    const t = await connect();
    for (const url of [
      'file:///sdcard/x',
      'intent://x#Intent;end',
      'javascript:alert(1)',
      'content://x',
      'nolink',
    ])
      expect((await t.textOf('open_link', { url, read: 'none' })).error, url).toBe(true);
    expect((await t.textOf('open_link', { url: 'app://home', read: 'none' })).error).toBe(false);
    expect(t.device.calls.find((c) => c.name === 'openUrl')?.args).toEqual([
      'app://home',
      'dev.app',
    ]);
  });

  it('keeps launches to the allowed apps and the home key off when asked', async () => {
    const t = await connect({ apps: ['dev.app'], allowHome: false });
    expect((await t.textOf('launch_app', { app: 'com.other', read: 'none' })).error).toBe(true);
    expect((await t.textOf('launch_app', { read: 'none' })).error).toBe(false);
    expect((await t.textOf('press_key', { key: 'home' })).text).toContain(
      'home is off on this server',
    );
  });

  describe('home that reads nothing', () => {
    const LAUNCHER = 'com.google.android.apps.nexuslauncher';
    /** Home pressed with `fronts` in front: the app at the press, then at each look after it. */
    const pressed = async (fronts: string[], read?: 'none') => {
      const t = await connect();
      let last = '';
      t.device.foreground = () => Promise.resolve((last = fronts.shift() ?? last));
      const r = await t.textOf('press_key', { key: 'home', ...(read && { read }) });
      return { text: r.text.split('\n')[0], left: fronts };
    };

    it('answers once the app has left, as the next read still showed it for 1.5 s', async () => {
      const r = await pressed(['dev.app', 'dev.app', 'dev.app', LAUNCHER, 'not asked'], 'none');
      expect(r).toEqual({ text: 'pressed home', left: ['not asked'] });
    });

    it('waits for nothing on the home screen, nor where its own read has waited', async () => {
      expect((await pressed([LAUNCHER, 'not asked'], 'none')).left).toEqual(['not asked']);
      expect((await pressed(['not asked'])).left).toEqual(['not asked']);
    });

    it('says an app that stays in front', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] });
      try {
        const r = pressed(['dev.app'], 'none');
        await vi.advanceTimersByTimeAsync(6_000);
        expect((await r).text).toBe('pressed home, but dev.app is still in front 5 s after');
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('drives only the allowed devices', async () => {
    const t = await connect({ devices: /^emulator-55\d\d$/ });
    expect((await t.textOf('use_device', { device: 'EXAMPLE0SERIAL00' })).error).toBe(true);
    expect((await t.textOf('use_device', { device: 'emulator-5580' })).text).toContain(
      'selected emulator-5580',
    );
    expect((await t.textOf('list_devices')).text).toContain('← selected');
  });

  it('hides secrets in what it shows and keeps them off the clipboard', async () => {
    const t = await connect({ secrets: ['Gönderildi'] });
    expect((await t.textOf('set_device', { name: 'clipboard', value: 'xGönderildix' })).error).toBe(
      true,
    );
    const home = (await t.textOf('read_screen')).text;
    const form = (await t.textOf('tap_screen', { ref: refOf(home, 'Form') })).text;
    const sent = (await t.textOf('tap_screen', { ref: refOf(form, 'Gönder'), read: 'full' })).text;
    expect(sent).not.toContain('Gönderildi');
    expect(sent).toContain('•••');
  });

  it('logs tool outcomes without arguments', async () => {
    const t = await connect();
    await t.textOf('read_screen');
    const home = (await t.textOf('read_screen')).text;
    await t.textOf('type_text', { text: 'gizli-123', ref: refOf(home, 'Form') });
    expect(JSON.stringify(t.logs)).not.toContain('gizli-123');
    expect(t.logs.at(-1)).toMatchObject({ tool: 'type_text', outcome: 'ok' });
  });
});

describe('gesture geometry', () => {
  it('keeps a swipe inside the screen, `up` moving the finger up', () => {
    expect(swipeLine({ w: 1080, h: 2400 }, { direction: 'up' })).toEqual({
      from: { x: 540, y: 1200 },
      to: { x: 540, y: 240 },
    });
    expect(
      swipeLine({ w: 1080, h: 2400 }, { direction: 'right', x: 1000, distance: 500 }).to.x,
    ).toBe(1079);
  });

  it('spreads two fingers apart to zoom in and together to zoom out', () => {
    const [a, b] = pinchPaths({ x: 540, y: 1200 }, 3, 400, { w: 1080, h: 2400 });
    expect(a?.[0]?.x).toBeGreaterThan(must(a?.[1], 'its second point').x);
    expect(b?.[1]?.x).toBeGreaterThan(must(b?.[0], 'its first point').x);
    const [c] = pinchPaths({ x: 540, y: 1200 }, 0.3, 400, { w: 1080, h: 2400 });
    expect(c?.[1]?.x).toBeGreaterThan(must(c?.[0], 'its first point').x);
  });
});
