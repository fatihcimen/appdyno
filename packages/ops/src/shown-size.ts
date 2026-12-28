import type { Device } from '@appdyno/core';

export type Size = { w: number; h: number };

/**
 * A screen's size as the picture stands: a window's may leave out a bar, and a device's own does not turn with it. No
 * window is larger than its screen, so one that is larger is on another display, as a foldable's opened since.
 */
export function shownSize(own: Size | undefined, window: Size | undefined) {
  if (!own) return window;
  const wide = window ? window.w > window.h : own.w > own.h;
  const stands = wide === own.w > own.h ? { w: own.w, h: own.h } : { w: own.h, h: own.w };
  const other = window && (window.w > stands.w || window.h > stands.h);
  return other ? { w: window.w, h: window.h } : stands;
}

/** The screen in tap units as it stands now, as the device says, else as it stood at the agent's hello. */
export const sizeNow = async (device: Pick<Device, 'screenNow' | 'hello'>) =>
  (await device.screenNow?.().catch(() => undefined)) ?? device.hello?.screen;
