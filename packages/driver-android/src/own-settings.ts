import type { SettingName } from '@appdyno/core';
import { AndroidAppLinks } from './app-links.js';
import { AndroidCompat } from './compat.js';
import { AndroidDisplay } from './display.js';
import { locationSwitch, mockLocationRight } from './location.js';
import { AndroidPermissions } from './permissions.js';
import { AndroidPower } from './power.js';
import { AndroidStatusBar } from './status-bar.js';

type Shell = (command: string) => Promise<string>;

/** Android's own conditions, which no other platform has, each read and set by a part of its own. */
const OWN = [
  'doze',
  'battery_saver',
  'standby_bucket',
  'background',
  'permissions',
  'app_links',
  'compat',
  'display',
  'status_bar',
  'mock_location',
  'location_switch',
] as const;
type Own = (typeof OWN)[number];
export const isOwn = (name: SettingName): name is Own => (OWN as readonly string[]).includes(name);

type Part = {
  get(app?: string): Promise<string>;
  set(value: string, app?: string): Promise<string | undefined>;
};

/**
 * Each of them by its name; `power` is the one that also tells the device it runs on battery, and `overItsNetwork`
 * says the device is reached over its network, where the display is not changed.
 */
export function ownParts(
  sh: Shell,
  power = new AndroidPower(sh),
  overItsNetwork = false,
): Record<Own, Part> {
  const permissions = new AndroidPermissions(sh);
  const links = new AndroidAppLinks(sh);
  const compat = new AndroidCompat(sh);
  const display = new AndroidDisplay(sh, overItsNetwork);
  const bar = new AndroidStatusBar(sh);
  return {
    permissions: { get: (a) => permissions.get(a), set: (v, a) => permissions.set(v, a) },
    app_links: { get: (a) => links.get(a), set: (v, a) => links.set(v, a) },
    doze: { get: () => power.doze(), set: (v) => power.setDoze(v) },
    battery_saver: { get: () => power.saver(), set: (v) => power.setSaver(v) },
    standby_bucket: { get: (a) => power.bucket(a), set: (v, a) => power.setBucket(v, a) },
    background: { get: (a) => power.background(a), set: (v, a) => power.setBackground(v, a) },
    compat: { get: (a) => compat.get(a), set: (v, a) => compat.set(v, a) },
    display: { get: () => display.get(), set: (v) => display.set(v) },
    status_bar: { get: () => bar.get(), set: (v) => bar.set(v) },
    mock_location: mockLocationRight(sh),
    location_switch: locationSwitch(sh),
  };
}
