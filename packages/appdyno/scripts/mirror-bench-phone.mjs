/**
 * The fastest a phone's own panel runs, by its modes in `dumpsys display`: the mirror's display is listed beside it, at
 * the system's 60, and a panel at rest runs below its best.
 * @param {string} dump
 */
export function panelHz(dump) {
  const own = dump
    .split('\n')
    .find((l) => l.includes('DisplayDeviceInfo{') && l.includes('uniqueId="local:'));
  const rates = [...(own ?? '').matchAll(/fps=([\d.]+)/g)].map((m) => Number(m[1]));
  if (!rates.length) throw new Error("the panel's rates are not in dumpsys display on this device");
  return Math.round(Math.max(...rates));
}

/**
 * What a phone's picture must hold while moving: 59 frames, and 90 % of what its app draws past that, up to its panel's
 * rate: a 120 Hz panel's app held to 60 on the Mac misses.
 * @param {number} hz
 * @param {number} drawn
 */
export const phoneFpsNeeded = (hz, drawn) =>
  Math.min(Math.floor((hz * 59) / 60), Math.max(59, drawn * 0.9));
