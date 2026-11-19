import { must } from '@appdyno/core';
import { asHost, onHost } from '@appdyno/testing/fake-host.js';
import { describe, expect, it, vi } from 'vitest';
import { pairCommand } from '../src/pair.js';

// an iPhone pairs with a Mac: this file holds what a Mac does, on any host
asHost('darwin');

const fake = (seen: { serial: string }[][]) => {
  const said: string[] = [];
  const adb = {
    pair: vi.fn(() => Promise.resolve(undefined)),
    devices: vi.fn(() =>
      Promise.resolve(must(seen.length > 1 ? seen.shift() : seen[0], 'what adb lists')),
    ),
  };
  const phone = vi.fn(() => Promise.resolve(undefined));
  const forget = vi.fn();
  return {
    said,
    adb,
    phone,
    forget,
    use: { adb, phone, forget, say: (l: string) => void said.push(l) },
  };
};

describe('appdyno pair', () => {
  it('an iPhone goes by its name, and an Android phone by what it shows', async () => {
    const iphone = fake([[]]);
    expect(await pairCommand(['--device', 'UDID'], iphone.use as never)).toBe(0);
    expect(iphone.phone).toHaveBeenCalledWith('UDID', iphone.use.say);
    expect(iphone.adb.pair).not.toHaveBeenCalled();

    const android = fake([[], [{ serial: '192.168.1.5:41111' }]]);
    expect(await pairCommand(['192.168.1.5:37000', '123456'], android.use as never)).toBe(0);
    expect(android.adb.pair).toHaveBeenCalledWith('192.168.1.5:37000', '123456');
    expect(android.said).toEqual(['Paired: 192.168.1.5:41111']);
  });

  it('forgets a phone on this Mac, and says what the phone keeps', async () => {
    const f = fake([[]]);
    const udid = '00001234-0123456789ABCDEF';
    expect(await pairCommand(['--forget', '--device', udid], f.use as never)).toBe(0);
    expect(f.forget).toHaveBeenCalledWith(udid);
    expect(f.phone).not.toHaveBeenCalled();
    expect(f.said[0]).toContain('The phone keeps its half');
  });

  it('on Linux refuses an iPhone in one sentence, and pairs an Android phone as before', async () => {
    const f = fake([[], [{ serial: '192.168.1.5:41111' }]]);
    const udid = '00001234-0123456789ABCDEF';
    await onHost('linux', async () => {
      for (const words of [
        ['--device', udid],
        ['--forget', '--device', udid],
      ])
        await expect(pairCommand(words, f.use as never)).rejects.toMatchObject({
          code: 'UNSUPPORTED',
          message: 'iOS devices need a Mac; this host is Linux',
        });
      expect(await pairCommand(['192.168.1.5:37000', '123456'], f.use as never)).toBe(0);
    });
    expect(f.phone).not.toHaveBeenCalled();
    expect(f.forget).not.toHaveBeenCalled();
    expect(f.said).toEqual(['Paired: 192.168.1.5:41111']);
  });

  it('does not say it forgot what is not an iPhone', async () => {
    const f = fake([[]]);
    await expect(pairCommand(['--forget', '--device', 'R5C'], f.use as never)).rejects.toThrow(
      'not an iPhone UDID',
    );
    expect(f.forget).not.toHaveBeenCalled();
  });

  it('words that make no call get the usage, and pair nothing', async () => {
    const f = fake([[]]);
    expect(await pairCommand([], f.use as never)).toBe(2);
    expect(await pairCommand(['192.168.1.5:37000'], f.use as never)).toBe(2);
    expect(f.said[0]).toContain('appdyno pair');
    expect(f.adb.pair).not.toHaveBeenCalled();
    expect(f.phone).not.toHaveBeenCalled();
  });
});
