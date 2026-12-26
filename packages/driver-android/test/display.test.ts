import { describe, expect, it } from 'vitest';
import { AndroidDisplay, wmOf } from '../src/display.js';

/** `wm size` and `wm density` as an emulator with API 37 answered them, its overrides kept. */
function device(size = '1080x2400', density = 420, overItsNetwork = false) {
  const s: { size?: string; density?: string } = {};
  const sent: string[] = [];
  const one = (c: string) => {
    sent.push(c);
    if (c === 'wm size')
      return `Physical size: ${size}\n${s.size ? `Override size: ${s.size}\n` : ''}`;
    if (c === 'wm density')
      return `Physical density: ${String(density)}\n${s.density ? `Override density: ${s.density}\n` : ''}`;
    const over = /^wm (size|density) (\S+)$/.exec(c);
    if (over) s[over[1] as 'size' | 'density'] = over[2] === 'reset' ? undefined : over[2];
    return '';
  };
  const sh = (command: string) => Promise.resolve(command.split('; ').map(one).join(''));
  return { display: new AndroidDisplay(sh, overItsNetwork), s, sent };
}

describe("an Android device's display", () => {
  it('reads the panel and an override, and an override of the panel as none', () => {
    expect(
      wmOf('Physical size: 720x1600\nPhysical density: 320\nOverride density: 320'),
    ).toMatchObject({
      size: '720x1600',
      density: 320,
      densityOver: undefined,
    });
  });

  it("makes a phone a tablet at the density its narrow side is 600 dp, and puts the panel's own back", async () => {
    const { display, s, sent } = device();
    expect(await display.get()).toBe('default (1080x2400, 420 dpi)');
    expect(await display.set('tablet')).toMatch(/drawn again/);
    expect(s).toEqual({ density: '288' });
    expect(await display.get()).toBe('tablet (1080x2400, 288 dpi)');
    await display.set('default (1080x2400, 420 dpi)');
    expect(s).toEqual({});
    // and the settings a reset leaves written empty are gone, as a device that never had them has them
    expect(sent.slice(-4)).toEqual([
      'wm size reset',
      'settings delete global display_size_forced',
      'wm density reset',
      'settings delete secure display_density_forced',
    ]);
    // a phone of a Xiaomi's panel
    const small = device('720x1600', 320);
    await small.display.set('tablet');
    expect(small.s.density).toBe('192');
  });

  it('takes a size, a density or both, and puts back what a person had set as it was', async () => {
    const { display, s } = device();
    s.density = '480';
    const was = await display.get();
    expect(was).toBe('1080x2400, 480 dpi');
    await display.set('1600x2560, 320 dpi');
    expect(s).toEqual({ size: '1600x2560', density: '320' });
    await display.set(was);
    // the panel's own size is no override
    expect(s).toEqual({ density: '480' });
    await display.set('360 dpi');
    expect(s).toEqual({ density: '360' });
  });

  it('refuses what no display takes', async () => {
    const { display } = device();
    for (const v of ['huge', '20 dpi', '100x9000', '1600x'])
      await expect(display.set(v)).rejects.toThrow(/display: tablet, a size as 1600x2560/);
  });

  it('changes nothing on a device reached over its network, and puts the panel back there', async () => {
    const { display, s, sent } = device('1080x2400', 420, true);
    await expect(display.set('tablet')).rejects.toThrow(/reached over its network/);
    expect(sent).toEqual([]);
    const held = device('1080x2400', 420, true);
    held.s.density = '288';
    await held.display.set('default (1080x2400, 420 dpi)');
    expect([held.s, s]).toEqual([{}, {}]);
  });
});
