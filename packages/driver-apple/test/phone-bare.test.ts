import { encodePng, must, readPicture, TIMEOUTS, type InputEvent } from '@appdyno/core';
import { LOCKED_HINT } from '@appdyno/protocol';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { describe, expect, it, vi } from 'vitest';
import { IosBarePhone } from '../src/phone-bare.js';
import type { BarePhoneLink } from '../src/phone-stream-port.js';

// the Mac's own scanner and its diagnostics folder are no unit test's: the words are given here, and no read is kept
vi.mock(import('@appdyno/core'), async (actual) => ({
  ...(await actual()),
  readPicture: vi.fn(),
}));
vi.mock(import('../src/tree-dump.js'), () => ({ keepTreeDump: () => Promise.resolve() }));

const UDID = '00001234-0123456789ABCDEF';

/** A phone's link as the bare device sees it: what it was sent, and what it answers. */
function fakeLink(over: Partial<BarePhoneLink> = {}) {
  const sent: InputEvent[] = [];
  let ended: string | undefined;
  const make = (): BarePhoneLink => ({
    screen: { w: 428, h: 926, density: 3 },
    keyboard: 'tr_TR@sw=Turkish-Q;hw=Automatic',
    osVersion: '27.2',
    model: 'iPhone14,3',
    ended: () => ended,
    dark: () => false,
    front: () => Promise.resolve('dev.appdyno.fixture'),
    input: (e) => {
      sent.push(e);
      return Promise.resolve();
    },
    picture: () => Promise.reject(new Error('no picture in this test')),
    elements: () => Promise.resolve([]),
    typedValue: () => Promise.resolve(undefined),
    close: () => undefined,
    ...over,
  });
  const opened: BarePhoneLink[] = [];
  const phone = new IosBarePhone(UDID, () =>
    Promise.resolve({
      bare: () => {
        // each opening is a connection of its own, which nothing has ended yet
        ended = undefined;
        const link = make();
        opened.push(link);
        return Promise.resolve(link);
      },
    }),
  );
  return { phone, sent, opened, end: (why: string) => (ended = why) };
}

const keysDown = (sent: InputEvent[]) =>
  sent.flatMap((e) => (e.kind === 'key' && e.state === 1 ? [e.usage] : []));

describe('an iPhone driven with nothing installed', () => {
  it("says hello as the phone's own services describe it", async () => {
    const { phone } = fakeLink();
    expect(await phone.open()).toMatchObject({
      agentVersion: 'bare',
      platform: 'ios',
      osVersion: '27.2',
      screen: { w: 428, h: 926, density: 3, rotation: 0 },
    });
    expect(await phone.foreground()).toBe('dev.appdyno.fixture');
    phone.close();
  });

  it('taps as a finger down and up, at its share of the screen', async () => {
    const { phone, sent } = fakeLink();
    await phone.tap({ x: 214, y: 463 }, { settle: false });
    expect(sent).toEqual([
      { kind: 'touch', p: 0, x: 0.5, y: 0.5 },
      { kind: 'touch', p: 2, x: 0.5, y: 0.5 },
    ]);
    phone.close();
  });

  it(
    'swipes at its own pace where the phone was slow to take the finger, as one sent in one go is a fling',
    fakeTimed(async () => {
      const at: number[] = [];
      const { phone } = fakeLink({
        input: async (e) => {
          // the input services open with the first finger
          if (e.kind === 'touch' && e.p === 0) await new Promise((r) => setTimeout(r, 1_000));
          at.push(Date.now());
        },
      });
      await phone.swipe({ x: 214, y: 800 }, { x: 214, y: 200 }, 300, { settle: false });
      const took = must(at.at(-1), 'the lift') - must(at[0], 'the finger down');
      // a wait of nothing is still a turn of the clock
      expect(took).toBeGreaterThanOrEqual(300);
      expect(took).toBeLessThan(320);
      phone.close();
    }),
  );

  it('types by the keys of the layout the phone names, and refuses another before any key goes', async () => {
    const { phone, sent } = fakeLink();
    await phone.typeText('ıi', { settle: false });
    expect(keysDown(sent)).toEqual([0x0c, 0x34]);
    phone.close();
    const us = fakeLink({ keyboard: 'de_DE@sw=QWERTZ;hw=Automatic' });
    await expect(us.phone.typeText('a', { settle: false })).rejects.toMatchObject({
      code: 'UNSUPPORTED',
    });
    expect(us.sent).toEqual([]);
    us.phone.close();
  });

  it('does not submit a field that reads back other text, and says what it holds and the layout the keys went by', async () => {
    // as an iPhone 13 Pro Max whose lockdown named US QWERTY typed by Turkish Q: the "i" key put "ı"
    const { phone, sent } = fakeLink({
      keyboard: 'en_US@sw=QWERTY;hw=Automatic',
      typedValue: () => Promise.resolve('Kapı'),
    });
    const r = await phone.typeText('Kapi', { settle: false, submit: true });
    expect(r).toMatchObject({
      mode: 'keys',
      verified: false,
      submitted: false,
      landed: 'Kapı',
      layout: 'US QWERTY',
    });
    expect(keysDown(sent)).not.toContain(0x28);
    phone.close();
  });

  it("never says what a secret's field holds, and names the layout where nothing reads the field back", async () => {
    const secret = fakeLink({ typedValue: () => Promise.resolve('other') });
    const r = await secret.phone.typeText('ab', { settle: false, secret: true });
    expect(r).toMatchObject({ verified: false, layout: 'Turkish Q' });
    expect(r).not.toHaveProperty('landed');
    secret.phone.close();
    const unread = fakeLink();
    const blind = await unread.phone.typeText('ab', { settle: false });
    expect(blind).toMatchObject({ mode: 'keys', layout: 'Turkish Q' });
    expect(blind).not.toHaveProperty('verified');
    // a letter's key is read back by nothing either; a key by its name has no layout
    expect(await unread.phone.key('a', { settle: false })).toMatchObject({ layout: 'Turkish Q' });
    expect(await unread.phone.key('enter', { settle: false })).not.toHaveProperty('layout');
    unread.phone.close();
  });

  it('refuses what only the runner does, naming the command that builds it', async () => {
    const { phone, sent } = fakeLink();
    await expect(phone.audit()).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      hint: expect.stringContaining('appdyno ios build') as unknown,
    });
    await expect(phone.setOrientation(1)).rejects.toMatchObject({ code: 'UNSUPPORTED' });
    expect(sent).toEqual([]);
    phone.close();
  });

  it(
    'gives up a read past its own time, as the agent here takes no ping and so says nothing of its work',
    fakeTimed(async () => {
      const { phone } = fakeLink({ picture: () => new Promise<never>(() => undefined) });
      await phone.open();
      const began = Date.now();
      await expect(phone.tree()).rejects.toMatchObject({
        code: 'TIMEOUT',
        message: `tree.get did not answer within ${TIMEOUTS.read} ms`,
      });
      // its time and a second, then the ping refused at once: not the 15 s more a runner that answers it is given
      expect(Date.now() - began).toBeLessThan(TIMEOUTS.read + 2 * 1_000);
      phone.close();
    }),
  );

  describe('reading a screen whose picture did not change', () => {
    /** A picture of one shade, as the phone's capture gives one: the same shade, the same bytes. */
    const shade = (v: number) =>
      encodePng({ width: 4, height: 4, channels: 3, data: new Uint8Array(48).fill(v) });
    const said = [{ text: 'Merhaba', x: 0.1, y: 0.3, w: 0.3, h: 0.05, confidence: 1 }];
    /** A phone whose pictures are `shades` in turn, with how often it was scanned and walked. */
    function reads(shades: number[], walk = () => Promise.resolve([])) {
      const walked = vi.fn(walk);
      const { phone } = fakeLink({
        picture: () => Promise.resolve(shade(must(shades.shift(), 'a picture'))),
        elements: walked,
      });
      const counts = () => [vi.mocked(readPicture).mock.calls.length, walked.mock.calls.length];
      return { phone, counts };
    }

    it('reads it by its picture alone, with no scan and no walk, as the read before it, until it changes', async () => {
      vi.mocked(readPicture).mockReset().mockResolvedValue({ words: said, level: 'accurate' });
      const { phone, counts } = reads([1, 1, 2]);
      const first = await phone.tree();
      expect(first.nodes.map((n) => n.t)).toContain('Merhaba');
      expect((await phone.tree()).nodes).toEqual(first.nodes);
      expect(counts()).toEqual([1, 1]);
      await phone.tree();
      expect(counts()).toEqual([2, 2]);
      phone.close();
    });

    it('reads it again where the scan before was the fast one, or the walk failed', async () => {
      vi.mocked(readPicture).mockReset().mockResolvedValue({ words: said, level: 'fast' });
      const fast = reads([1, 1]);
      await fast.phone.tree();
      await fast.phone.tree();
      expect(fast.counts()).toEqual([2, 2]);
      fast.phone.close();
      vi.mocked(readPicture).mockReset().mockResolvedValue({ words: said, level: 'accurate' });
      const unwalked = reads([1, 1], () => Promise.reject(new Error('the walk failed')));
      await unwalked.phone.tree();
      await unwalked.phone.tree();
      expect(unwalked.counts()).toEqual([2, 2]);
      unwalked.phone.close();
    });
  });

  describe('a lock screen an iPhone leaves on, dimmed', () => {
    const lit = encodePng({ width: 4, height: 4, channels: 3, data: new Uint8Array(48).fill(200) });

    it(
      "is a dark screen by the phone's own word: its picture is not read, nor its walk, and a read wakes it",
      fakeTimed(async () => {
        vi.mocked(readPicture).mockReset().mockResolvedValue({ words: [], level: 'accurate' });
        let dimmed = true;
        const walked = vi.fn(() => Promise.resolve([]));
        const { phone, sent } = fakeLink({
          dark: () => dimmed,
          picture: () => Promise.resolve(lit),
          elements: walked,
          input: (e) => {
            sent.push(e);
            dimmed = false;
            return Promise.resolve();
          },
        });
        vi.spyOn(phone.ctl, 'lockState').mockResolvedValue({ passcodeRequired: false });
        expect(await phone.tree({ asItIs: true })).toMatchObject({ dark: true });
        // the walk does not answer there for 5 s
        expect(walked).not.toHaveBeenCalled();
        expect(readPicture).not.toHaveBeenCalled();
        expect((await phone.tree()).dark).toBeUndefined();
        expect(sent).toEqual([{ kind: 'button', name: 'home' }]);
        phone.close();
      }),
    );
  });

  describe('a lit lock screen', () => {
    const lit = encodePng({ width: 4, height: 4, channels: 3, data: new Uint8Array(48).fill(200) });
    // what a lit lock screen behind a passcode read as on iOS 27.2: that front, and one text
    const clock = [{ text: '09:41', x: 0.3, y: 0.2, w: 0.4, h: 0.1, confidence: 1 }];
    const onLock = () =>
      fakeLink({
        front: () => Promise.resolve('com.apple.AccessibilityUIServer'),
        picture: () => Promise.resolve(lit),
      });

    it('is refused by name behind a passcode, as a dark one is, with nothing sent to the phone', async () => {
      vi.mocked(readPicture).mockReset().mockResolvedValue({ words: clock, level: 'accurate' });
      const { phone, sent } = onLock();
      const asked = vi.spyOn(phone.ctl, 'lockState').mockResolvedValue({ passcodeRequired: true });
      await expect(phone.tree()).rejects.toMatchObject({
        code: 'DEVICE_LOCKED',
        message: `${UDID} is locked behind its passcode`,
        hint: LOCKED_HINT,
      });
      // with none, it is read as it is, and nothing presses past it
      asked.mockResolvedValue({ passcodeRequired: false });
      expect((await phone.tree()).windows[0]?.pkg).toBe('com.apple.AccessibilityUIServer');
      expect(asked).toHaveBeenCalledTimes(2);
      expect(sent).toEqual([]);
      phone.close();
    });

    it("is set_device unlock's to hand over behind a passcode, and said to stay with none, as its read leaves it", async () => {
      vi.mocked(readPicture).mockReset().mockResolvedValue({ words: clock, level: 'accurate' });
      const { phone, sent } = onLock();
      const asked = vi.spyOn(phone.ctl, 'lockState').mockResolvedValue({ passcodeRequired: true });
      expect(await phone.openLock()).toBe('passcode');
      asked.mockResolvedValue({ passcodeRequired: false });
      await expect(phone.openLock()).rejects.toMatchObject({
        code: 'DEVICE_LOCKED',
        message: `${UDID} stays on its lock screen`,
      });
      expect(sent).toEqual([]);
      phone.close();
    });

    it('is not asked after where an app is in front', async () => {
      vi.mocked(readPicture).mockReset().mockResolvedValue({ words: clock, level: 'accurate' });
      const { phone } = fakeLink({ picture: () => Promise.resolve(lit) });
      const asked = vi.spyOn(phone.ctl, 'lockState');
      expect((await phone.tree()).windows[0]?.pkg).toBe('dev.appdyno.fixture');
      expect(await phone.openLock()).toBe('not locked');
      expect(asked).not.toHaveBeenCalled();
      phone.close();
    });
  });

  it('says the phone is gone once its connection ended, and opens it again for a read asked once more', async () => {
    const { phone, opened, end } = fakeLink();
    await phone.open();
    end('the cable was pulled');
    await expect(phone.tap({ x: 1, y: 1 }, { settle: false })).rejects.toMatchObject({
      code: 'AGENT_UNAVAILABLE',
    });
    expect(opened).toHaveLength(1);
    end('the cable was pulled');
    expect(await phone.foreground()).toBe('dev.appdyno.fixture');
    expect(opened).toHaveLength(2);
    phone.close();
  });
});
