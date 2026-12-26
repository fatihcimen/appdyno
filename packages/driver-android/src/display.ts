import { DeviceError } from '@appdyno/protocol';

type Shell = (command: string) => Promise<string>;

/** The narrow side a tablet's layout starts at, in dp, as Android 16's large-screen rules take it. */
const TABLET_DP = 600;
/** What `wm` is given: a side in pixels, and a density, each within what a display has. */
const SIDE = { min: 240, max: 8_000 };
const DPI = { min: 72, max: 960 };
/** Where the system keeps an override past a restart. */
const SIZE_KEY = 'display_size_forced';
const DENSITY_KEY = 'display_density_forced';

/** The panel's own size and density, and an override of each where one is set, from `wm size; wm density`. */
export function wmOf(out: string) {
  const of = (re: RegExp) => re.exec(out)?.[1];
  const size = of(/Physical size: (\d+x\d+)/);
  const density = of(/Physical density: (\d+)/);
  if (!size || !density)
    throw new DeviceError('UNSUPPORTED', `this device reads no display: ${out}`);
  // an override of the panel's own is none
  const sizeOver = of(/Override size: (\d+x\d+)/);
  const densityOver = of(/Override density: (\d+)/);
  return {
    size,
    density: Number(density),
    sizeOver: sizeOver === size ? undefined : sizeOver,
    densityOver: densityOver === density ? undefined : densityOver,
  };
}

/** The density at which a display's narrow side is a tablet's 600 dp. */
const tabletDensity = (size: string) =>
  Math.floor((Math.min(...size.split('x').map(Number)) * 160) / TABLET_DP);

/**
 * The display apps are given, by `wm size` and `wm density`: the whole device's, launcher and all, and kept past a
 * reboot, so it is written down before it changes. `tablet` keeps the panel's size at the density that makes it a
 * tablet's; a size or a density alone leaves the other as the panel has it.
 */
export class AndroidDisplay {
  constructor(
    private readonly sh: Shell,
    /** The device is reached over its network: a change that outlives a lost link is refused there. */
    private readonly overItsNetwork = false,
  ) {}

  /** `default (1080x2400, 420 dpi)` with no override, `tablet (…)` at a tablet's density, else what is set. */
  async get() {
    const wm = wmOf(await this.sh('wm size; wm density'));
    const size = wm.sizeOver ?? wm.size;
    const density = Number(wm.densityOver ?? wm.density);
    const shown = `${size}, ${density} dpi`;
    if (!wm.sizeOver && !wm.densityOver) return `default (${shown})`;
    return !wm.sizeOver && density === tabletDensity(wm.size) ? `tablet (${shown})` : shown;
  }

  async set(value: string) {
    const head = value.split(' (')[0] ?? value;
    if (head !== 'default' && this.overItsNetwork)
      throw new DeviceError(
        'UNSUPPORTED',
        'this device is reached over its network: a display it keeps past a restart is set only over USB, where a lost link cannot leave it so',
      );
    const wm = wmOf(await this.sh('wm size; wm density'));
    let size: string | undefined;
    let density: number | undefined;
    if (head === 'tablet') density = tabletDensity(wm.size);
    else if (head !== 'default') {
      const m = /^(?:(\d+)x(\d+))?(?:,?\s*(\d+)(?: ?dpi)?)?$/.exec(head.trim());
      const [w, h, d] = [m?.[1], m?.[2], m?.[3]].map((n) => (n ? Number(n) : undefined));
      const side = (n: number | undefined) => n === undefined || (n >= SIDE.min && n <= SIDE.max);
      const dpi = d === undefined || (d >= DPI.min && d <= DPI.max);
      if (!m || (!w && !d) || !side(w) || !side(h) || !dpi)
        throw new DeviceError(
          'INVALID_ARGUMENT',
          `display: tablet, a size as 1600x2560, a density as 320 dpi, both, or default, not ${value}`,
        );
      // the panel's own is no override, as `get` reads it
      if (w && h && `${w}x${h}` !== wm.size) size = `${w}x${h}`;
      if (d !== wm.density) density = d;
    }
    // a reset leaves its setting written empty, as a Xiaomi showed: gone again, as a device that never had one has it
    await this.sh(
      [
        size ? `wm size ${size}` : `wm size reset; settings delete global ${SIZE_KEY}`,
        density === undefined
          ? `wm density reset; settings delete secure ${DENSITY_KEY}`
          : `wm density ${String(density)}`,
      ].join('; '),
    );
    return head === 'default'
      ? undefined
      : 'every app and the launcher are drawn again at it, and taps go by the new screen';
  }
}
