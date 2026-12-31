import type { ListedPhone as Listed, UsbPhone } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { androidProvider } from '@appdyno/driver-android';
import { iphoneProvider, phoneRunner, simulatorProvider } from '@appdyno/driver-apple';
import { guideFor as guideOf, listedPhones, runnerChecks, type Guide } from '../src/hub-connect.js';

const all = () => true;
const drivers = [androidProvider(), simulatorProvider(), iphoneProvider()];
const guideFor = (o: Parameters<typeof guideOf>[1]) => guideOf(drivers, o);
const samsung: UsbPhone = { maker: 'samsung', name: 'SM-S928B' };
const xiaomi: UsbPhone = { maker: 'xiaomi', name: 'REDMI 15C' };
const iphone: UsbPhone = { maker: 'apple', name: 'iPhone' };
const android = (o: Partial<Listed> = {}): Listed => ({
  serial: 'R5C',
  state: 'device',
  ready: true,
  ...o,
});
const apple = (o: Partial<Listed> = {}): Listed => ({
  serial: '00001234-0123456789ABCDEF',
  state: 'usb',
  ready: true,
  ...o,
});

/** The first step left, as a person sees it. */
const now = (g: Guide) => g.steps.find((s) => !s.done)?.id;
const ids = (g: Guide) => g.steps.map((s) => s.id);

describe('going without a cable', () => {
  it('is offered for a phone on a cable, each by its own way, and not for one on the network', () => {
    const offered = (phone: Listed, usb: UsbPhone) =>
      guideFor({ usb: [usb], phones: [phone], has: all }).wifi;
    expect(offered(android({ link: 'USB' }), samsung)).toEqual({ way: 'code', paired: false });
    expect(offered(android({ link: 'USB', onWifi: true }), samsung)).toEqual({
      way: 'code',
      paired: true,
    });
    expect(offered(android({ link: 'Wi-Fi' }), samsung)).toBeUndefined();
    expect(offered(android({ link: 'USB', state: 'unauthorized' }), samsung)).toBeUndefined();
    expect(offered(apple({ link: 'USB' }), iphone)).toEqual({ way: 'cable', paired: false });
    expect(offered(apple({ link: 'Wi-Fi', state: 'network' }), iphone)).toBeUndefined();
    expect(offered(apple({ link: 'USB', need: 'not-trusted' }), iphone)).toBeUndefined();
  });

  it('sees one phone in its two ways in', async () => {
    const list = () =>
      Promise.resolve([
        { serial: 'R68', state: 'device', ready: true, link: 'USB' as const },
        {
          serial: 'adb-R68-Ab._adb-tls-connect._tcp',
          state: 'device',
          ready: true,
          link: 'Wi-Fi' as const,
          sameAs: 'R68',
        },
      ]);
    const seen = await listedPhones(
      [{ list, handles: () => true, open: () => undefined }] as never,
      () => Promise.resolve(undefined),
    );
    expect(seen).toEqual([expect.objectContaining({ serial: 'R68', onWifi: true })]);
  });

  it('asks nothing of an iPhone away on Wi-Fi, which would stand before the phone in a hand', async () => {
    const list = () =>
      Promise.resolve([
        { serial: '00001234-0123456789ABCDEF', state: 'network', ready: false },
        { serial: 'R68', state: 'device', ready: true },
      ]);
    const seen = await listedPhones(
      [{ list, handles: () => true, open: () => undefined }] as never,
      () => Promise.resolve(undefined),
    );
    expect(seen.map((p) => p.serial)).toEqual(['R68']);
  });

  it('asks nothing of a phone the allow list leaves out, lists it as not allowed, and guides none to it', async () => {
    const list = () =>
      Promise.resolve([
        { serial: 'R5C', state: 'unauthorized', ready: false, link: 'USB' as const },
        { serial: 'R68', state: 'device', ready: true, link: 'USB' as const },
      ]);
    const asked: string[] = [];
    const need = (d: { serial: string }) => {
      asked.push(`need ${d.serial}`);
      return Promise.resolve(undefined);
    };
    const seen = await listedPhones(
      [{ list, need, handles: () => true, open: () => undefined }] as never,
      (serial) => {
        asked.push(`switches ${serial}`);
        return Promise.resolve(undefined);
      },
      (serial) => serial === 'R68',
    );
    expect(asked).toEqual(['need R68', 'switches R68']);
    expect(seen).toEqual([
      expect.objectContaining({ serial: 'R5C', allowed: false }),
      expect.not.objectContaining({ allowed: false }),
    ]);
    expect(guideFor({ usb: [samsung], phones: seen, has: all }).serial).toBe('R68');
  });
});

describe('the phone in a person hand', () => {
  it('has nothing to say of a bus with no phone, which is the cable or the phone itself', () => {
    expect(guideFor({ usb: [], phones: [], has: all })).toMatchObject({ steps: [], ready: false });
  });

  it('says with no phone what each kind will ask, so that a person sees it all from the start', () => {
    const plans = (has: (tool: string) => boolean) =>
      guideFor({ usb: [], phones: [], has }).plans?.map((p) => ({
        hand: p.hand,
        steps: p.steps.map((s) => s.id),
      }));
    const android = ['developer-options', 'usb-debugging', 'allow'];
    const ios = ['trust', 'developer-mode'];
    expect(plans(all)).toEqual([
      { hand: 'ios', steps: ios },
      { hand: 'android', steps: android },
    ]);
    // what this Mac lacks comes first, as it will once the phone is plugged in
    expect(plans(() => false)).toEqual([
      { hand: 'ios', steps: ['get-xcode', ...ios] },
      { hand: 'android', steps: ['get-adb', ...android] },
    ]);
    // a phone that is there has its own steps
    expect(guideFor({ usb: [iphone], phones: [], has: all }).plans).toBeUndefined();
  });

  it('asks for adb only of one with an Android, and starts with it', () => {
    const none = (tool: string) => tool !== 'adb';
    const g = guideFor({ usb: [samsung], phones: [], has: none });
    expect(now(g)).toBe('get-adb');
    expect(guideFor({ usb: [iphone], phones: [], has: none }).steps.map((s) => s.id)).not.toContain(
      'get-adb',
    );
  });

  it('asks for Xcode only of one with an iPhone', () => {
    const none = (tool: string) => tool !== 'xcode';
    expect(now(guideFor({ usb: [iphone], phones: [], has: none }))).toBe('get-xcode');
    expect(ids(guideFor({ usb: [samsung], phones: [], has: none }))).not.toContain('get-xcode');
  });
});

describe('an Android, step by step as it changes by itself', () => {
  it('begins at Developer options while adb has not heard of it, which the Mac cannot see past', () => {
    const g = guideFor({ usb: [samsung], phones: [], has: all });
    expect(g.hand).toBe('android');
    expect(g.maker).toBe('samsung');
    expect(now(g)).toBe('developer-options');
    expect(g.steps[0]?.sees).toBe(false);
    expect(g.ready).toBe(false);
  });

  it('goes on to Allow when adb hears of it and the phone has not said yes', () => {
    const phones = [android({ state: 'unauthorized', ready: false, need: 'not-trusted' })];
    const g = guideFor({ usb: [samsung], phones, has: all });
    expect(now(g)).toBe('allow');
    expect(g.need).toBeUndefined();
  });

  it('is ready when the phone said yes', () => {
    const g = guideFor({ usb: [samsung], phones: [android()], has: all });
    expect(now(g)).toBeUndefined();
    expect(g.ready).toBe(true);
    expect(g.serial).toBe('R5C');
  });

  it('says a lock it read, and calls no locked phone ready', () => {
    const g = guideFor({ usb: [samsung], phones: [android({ need: 'locked' })], has: all });
    expect(g.need).toBe('locked');
    expect(g.ready).toBe(false);
  });

  it('asks nothing of a Xiaomi that a phone of another maker has not got', () => {
    expect(ids(guideFor({ usb: [samsung], phones: [android()], has: all }))).not.toContain(
      'xiaomi-security',
    );
  });

  it('ticks each of a Xiaomi switches by what the phone reads, and neither holds the phone up', () => {
    const on = { input: '1', install: '0' };
    const g = guideFor({ usb: [xiaomi], phones: [android({ switches: on })], has: all });
    expect(now(g)).toBe('xiaomi-install');
    expect(g.ready).toBe(true);
    expect(g.steps.find((s) => s.id === 'xiaomi-install')?.sees).toBe(false);
  });

  it('knows a Xiaomi with neither switch read, as a phone may not say', () => {
    const g = guideFor({ usb: [xiaomi], phones: [android()], has: all });
    expect(now(g)).toBe('xiaomi-security');
  });
});

describe('an iPhone, step by step', () => {
  const on = (need?: Listed['need']) =>
    guideFor({ usb: [iphone], phones: [apple(need ? { need } : {})], has: all });

  it('needs Trust before all, for a phone a driver has not heard of too', () => {
    expect(now(guideFor({ usb: [iphone], phones: [], has: all }))).toBe('trust');
    expect(now(on('not-trusted'))).toBe('trust');
    expect(on('not-trusted').need).toBeUndefined();
  });

  it('then Developer Mode, and it stands apart from what is said', () => {
    expect(now(on('developer-mode-off'))).toBe('developer-mode');
    expect(on('developer-mode-off').need).toBeUndefined();
  });

  it('says a lock, and an OS too old for a runner', () => {
    expect(on('locked').need).toBe('locked');
    expect(on('os-too-old').ready).toBe(false);
  });

  it("signs the runner, and asks for its developer's trust only where the phone refused it for that", () => {
    const serial = '00001234-0123456789ABCDEF';
    phoneRunner.remove(serial);
    expect(ids(on())).toEqual(['trust', 'developer-mode', 'signing']);
    expect(now(on())).toBe('signing');
    phoneRunner.write(serial, { team: 'AAAAA11111' });
    expect(now(on())).toBeUndefined();
    phoneRunner.write(serial, { team: 'AAAAA11111', untrusted: '2026-11-02T00:00:00Z' });
    expect(ids(on())).toEqual(['trust', 'developer-mode', 'signing', 'trust-developer']);
    expect(now(on())).toBe('trust-developer');
    phoneRunner.write(serial, {
      team: 'AAAAA11111',
      untrusted: '2026-11-02T00:00:00Z',
      hello: '2026-11-02T00:05:00Z',
    });
    expect(now(on())).toBeUndefined();
  });

  it('ends at Developer Mode where it is driven with nothing installed', () => {
    const bare = guideFor({ usb: [iphone], phones: [apple({ drive: 'bare' })], has: all });
    expect(ids(bare)).toEqual(['trust', 'developer-mode']);
    expect(bare).toMatchObject({ ready: true, drive: 'bare' });
  });

  it('is ready when nothing is left', () => {
    phoneRunner.write('00001234-0123456789ABCDEF', { team: 'AAAAA11111' });
    expect(on().ready).toBe(true);
    expect(on().hand).toBe('ios');
  });
});

describe('what the drivers say of phones', () => {
  const provider = (over: object) => ({
    list: () => Promise.resolve([]),
    handles: () => true,
    open: () => {
      throw new Error('no phone is opened to look at it');
    },
    ...over,
  });

  it('leaves out what is virtual, and asks each phone what is in its way', async () => {
    const list = () =>
      Promise.resolve([
        { serial: 'emulator-5554', state: 'device', ready: true },
        { serial: 'A-B', state: 'booted', ready: true },
        { serial: 'R5C', state: 'unauthorized', ready: false },
      ]);
    const seen = await listedPhones(
      [provider({ list, need: () => Promise.resolve('not-trusted') })] as never,
      () => Promise.resolve({ input: '', install: '' }),
    );
    expect(seen).toEqual([
      { serial: 'R5C', state: 'unauthorized', ready: false, need: 'not-trusted' },
    ]);
  });

  it('reads a switch only of a phone that allows it, and a failed read says nothing', async () => {
    const list = () => Promise.resolve([{ serial: 'R5C', state: 'device', ready: true }]);
    const failed = await listedPhones([provider({ list })] as never, () =>
      Promise.reject(new Error('gone')),
    );
    expect(failed[0]).toEqual({ serial: 'R5C', state: 'device', ready: true });
  });

  it('takes a driver that fails to list for one with nothing to say', async () => {
    const list = () => Promise.reject(new Error('no such tool'));
    expect(
      await listedPhones([provider({ list })] as never, () => Promise.resolve(undefined)),
    ).toEqual([]);
  });

  it('names what a runner asks of this Mac', () => {
    const checks = [
      { name: 'node', ok: true, detail: '' },
      { name: 'xcode', ok: true, detail: '' },
      { name: 'ios runner (iPhone)', ok: false, detail: '' },
      { name: 'iPhone signing', ok: false, detail: '' },
      { name: 'ios runner (simulator)', ok: true, detail: '' },
    ];
    expect(runnerChecks(checks).map((c) => c.name)).toEqual([
      'xcode',
      'ios runner (iPhone)',
      'iPhone signing',
    ]);
  });
});
