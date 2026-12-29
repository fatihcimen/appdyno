import { beforeAll, describe, expect, it } from 'vitest';
import { loadPhoneStream } from '../packages/driver-apple/src/mirror-phone.js';
import { IPHONE, onIphone, type Call } from './helpers.js';
import { Devicectl, IosBarePhone, iphoneProvider, runnerAtHand } from './workspace.js';
import { untilWithin } from './until.js';

/**
 * Our own iPhone on iOS 27 (APPDYNO_IPHONE_UDID, the fixture from APPDYNO_IPHONE_FIXTURE_APP) driven with nothing
 * installed: read by its picture, touched and typed into by its input services, through the tools a client calls. The
 * provider chooses so by itself where no runner is at hand on this Mac, as for a newcomer; where one is, the phone is
 * opened bare all the same. A runner another suite left on the phone is left as it was, and none is installed. What the home screen and a lock screen
 * show is a person's: a failure here prints none of it.
 */
const APP = 'dev.appdyno.fixture';
const RUNNER = 'dev.appdyno.Runner.xctrunner';

const TURKISH = 'tr_TR@sw=Turkish-Q;hw=Automatic';

/** The keyboard the phone's lockdown names, read by a connection of this test's own before the session holds one. */
async function namedKeyboard(udid: string) {
  const stream = await loadPhoneStream();
  if (!stream) throw new Error('no phone stream to read the keyboard by');
  const link = await stream.bare(udid);
  try {
    return link.keyboard;
  } finally {
    link.close();
  }
}

describe.runIf(IPHONE)('an iPhone driven with nothing installed', () => {
  let call: Call;
  let runnerBefore: string;
  let keyboard: string | undefined;
  /** The provider chose it, as it does with no runner at hand. */
  const chosen = !runnerAtHand(IPHONE);
  const runner = async () => JSON.stringify((await new Devicectl(IPHONE).app(RUNNER)) ?? null);
  const open = async (screen: string) => {
    await call('manage_app', { action: 'stop' });
    await call('open_link', { url: `appdyno-fixture://open/${screen}` });
  };

  beforeAll(async () => {
    runnerBefore = await runner();
    keyboard = await namedKeyboard(IPHONE);
    const provider = chosen
      ? iphoneProvider()
      : { ...iphoneProvider(), open: (serial: string) => new IosBarePhone(serial) };
    call = (await onIphone(APP, provider)).call;
    return async () => {
      await call('manage_app', { action: 'stop' }).catch(() => undefined);
    };
  }, 120_000);

  it.runIf(chosen)(
    'is chosen by itself, says so once, and is listed so',
    async () => {
      const first = await call('use_device', { device: IPHONE });
      expect(first.text).toContain('driven with nothing installed');
      expect((await call('read_screen')).text).not.toContain('driven with nothing installed');
      expect((await call('list_devices')).text).toContain('drive: bare');
    },
    60_000,
  );

  it('refuses what needs the runner by the tool, with the command that makes it', async () => {
    for (const [tool, args] of [
      ['measure_performance', { metric: 'snapshot' }],
      ['record_session', { kind: 'flight', action: 'start' }],
    ] as const) {
      const r = await call(tool, args);
      expect(r.error).toBe(true);
      expect(r.text).toContain("needs appdyno's signed runner");
      expect(r.text).toContain('appdyno ios build');
    }
  }, 60_000);

  it('reads the screen by its picture, with the ids the walk gives its words, and says the places are near', async () => {
    await call('manage_app', { action: 'stop' });
    await call('launch_app');
    const r = await call('read_screen');
    expect(r.text).toMatch(/"Form"/);
    expect(r.text).toContain('read from the picture');
  }, 60_000);

  it('taps by the id the walk gives words, at their place, and settles on the page they open', async () => {
    const r = await call('tap_screen', { selector: { id: 'open_form' } });
    expect(r.error).toBe(false);
    expect(r.text).toContain('Enter your details');
  }, 60_000);

  it('types Turkish letters true by the keys of the layout lockdown names, read back from the field, and none it has no key for', async () => {
    await open('turkish');
    const text = 'Iğdır ılık şiş öğütücü çiçek';
    const r = await call('type_text', { text, selector: { text: 'Yazı' } });
    if (!keyboard?.startsWith(TURKISH)) {
      // a US one, as this iPhone 13 Pro Max's lockdown answers, has no key for "ğ": no key goes
      expect(r.error).toBe(true);
      expect(r.text).toMatch(
        keyboard
          ? /no key of .*, the keyboard this phone's lockdown names, types "ğ"/
          : /name no keyboard/,
      );
      expect((await call('read_screen')).text).toContain('"Yazılan:"');
      return;
    }
    expect(r.error).toBe(false);
    expect(r.text).not.toContain('holds other text');
    expect(r.text).not.toContain('not read back');
    // the keyboard goes, which on an iPhone Duo held open stands over the foot of that line
    await call('press_key', { key: 'enter' });
    expect((await call('read_screen')).text).toContain(`Yazılan: ${text}`);
  }, 90_000);

  it("taps a name the scan reads without its mark, by the walk's words", async () => {
    const r = await call('tap_screen', { selector: { text: 'İptal' } });
    expect(r.error, r.text).toBe(false);
    expect((await call('read_screen')).text).toContain('Basılan: İptal');
  }, 60_000);

  it('says what landed and the layout the keys went by, where the phone types by another', async () => {
    await open('turkish');
    // plain letters each layout has, but for the "i" key, which a Turkish Q phone types "ı"
    const r = await call('type_text', { text: 'Kapi', selector: { text: 'Yazı' } });
    await call('press_key', { key: 'enter' });
    const shown = /Yazılan: ([^"]*)"/.exec((await call('read_screen')).text)?.[1];
    console.log('typed by', keyboard, '|', r.text.split('\n')[0], '| shown', shown);
    expect(r.error).toBe(false);
    if (shown === 'Kapi') {
      expect(r.text).not.toContain('holds other text');
      return;
    }
    // what the answer says landed is what the field shows
    expect(r.text).toContain(`the field read back holds other text: ${JSON.stringify(shown)}`);
    expect(r.text).toMatch(
      /the keys went by (US QWERTY|Turkish Q), the keyboard this phone's lockdown names/,
    );
    expect(r.text).toContain('appdyno ios build');
  }, 90_000);

  it('swipes a list on', async () => {
    await open('list');
    const r = await call('swipe_screen', { direction: 'up' });
    expect(r.error).toBe(false);
    expect(r.text).not.toContain('"Product 1"');
    expect(r.text).toMatch(/"Product (1[0-9]|[2-9][0-9])"/);
  }, 60_000);

  it("answers the app's alert by its button's words", async () => {
    await open('dialog');
    const asked = await call('tap_screen', { selector: { text: 'Open dialog' } });
    expect(asked.text).toContain('Emin misiniz?');
    await call('tap_screen', { selector: { text: 'OK' } });
    expect((await call('read_screen')).text).toContain('Confirmed');
  }, 60_000);

  it('wakes a dark screen and opens its lock screen to read it, as no passcode asks, and taps after', async () => {
    await call('manage_app', { action: 'stop' });
    await call('launch_app');
    const phone = new IosBarePhone(IPHONE);
    try {
      await phone.key('lock', { settle: false });
      // by the phone's own word, as an iPhone Duo held open shows its lock screen dimmed for 17 s; a read under way as it
      // dims waits up to 8 s for its walk
      await untilWithin(12_000)(
        'a dark screen',
        async () => (await phone.tree({ asItIs: true })).dark === true,
      );
    } finally {
      await phone.stopAgent();
    }
    const woken = (await call('read_screen')).text;
    expect(woken.includes('"Form"'), 'the app is read once its screen woke').toBe(true);
    const r = await call('tap_screen', { selector: { id: 'open_form' } });
    expect(r.text).toContain('Enter your details');
  }, 90_000);

  it('presses home, and the home screen is in front', async () => {
    await call('launch_app');
    const r = await call('press_key', { key: 'home' });
    expect(r.error).toBe(false);
    const [first] = (await call('read_screen')).text.split('\n');
    expect(first).toBe('foreground: com.apple.springboard');
  }, 60_000);

  it('names the app in front from its first answer, and refuses what only the runner does, naming the command that builds it', async () => {
    await call('launch_app');
    const phone = new IosBarePhone(IPHONE);
    try {
      expect(await phone.foreground()).toBe(APP);
      await expect(phone.audit()).rejects.toMatchObject({
        code: 'UNSUPPORTED',
        hint: expect.stringContaining('appdyno ios build') as unknown,
      });
    } finally {
      await phone.stopAgent();
    }
    expect(await runner()).toBe(runnerBefore);
  }, 60_000);
});
