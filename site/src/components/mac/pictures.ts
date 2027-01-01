import type { Lang } from '../../site.ts';
import hubEn from '../../../../docs/images/hub.webp';
import hubTr from '../../../../docs/images/hub.tr.webp';
import actionsEn from '../../assets/mac/network-actions.en.webp';
import actionsTr from '../../assets/mac/network-actions.tr.webp';
import changesEn from '../../assets/mac/network-changes.en.webp';
import changesTr from '../../assets/mac/network-changes.tr.webp';
import rulesEn from '../../assets/mac/network-rules.en.webp';
import rulesTr from '../../assets/mac/network-rules.tr.webp';

/**
 * Every picture of the Mac app the site shows, and where it came from, so each can be taken again as the app changes.
 * None was taken of a window on a screen: each is drawn by the viewer's own self-test, off screen, with fixture
 * requests to example.test hosts. The hub's own picture is docs/images/hub.webp, which the README shows too.
 *
 * To refresh them: `node scripts/readme-pictures.mjs <folder> site` runs the viewer's sweep for pictures
 * (`APPDYNO_SWEEP_LOOK`), which writes <surface>-<lang>-dark-1240.png at twice its size, or takes one already made where
 * APPDYNO_SWEEP_LOOK names its folder, then keeps the part of the window that holds its content, at that size, which
 * `crop` gives: `cwebp -q 80 -crop 0 0 2480 <crop> <that png> -o site/src/assets/mac/network-<name>.<lang>.webp`.
 * The same script takes the README's again, with the hub's.
 * A popover's picture is never one of them: off screen its glass is not pictured, so the sweep draws it flat and its
 * JSON says so.
 */
export const PICTURES = {
  actions: {
    surface: 'window: network requests by action',
    taken: '2027-01-01',
    crop: 640,
    files: { en: actionsEn, tr: actionsTr },
  },
  changes: {
    surface: 'window: network requests compared',
    taken: '2027-01-01',
    crop: 1010,
    files: { en: changesEn, tr: changesTr },
  },
  rules: {
    surface: 'window: network rule in its form',
    taken: '2027-01-01',
    crop: 1744,
    files: { en: rulesEn, tr: rulesTr },
  },
} as const satisfies Record<
  string,
  { surface: string; taken: string; crop: number; files: Record<Lang, unknown> }
>;

/**
 * The README's own recordings, which the site shows as they are and does not take: each is taken again on a simulator
 * when a release is prepared, by `node scripts/readme-pictures.mjs <folder>`, and where it is shown it says the version
 * it was recorded with.
 */
export const RECORDINGS = {
  checkout: {
    file: '/docs/images/checkout.webp',
    shownIn: "the home page's timeline and its slip, the playground's checkout job",
    recorded: 'appdyno 1.8.0, an iPhone 17 Pro simulator on iOS 27.2, 2027-01-01',
    refresh: 're-record at release',
  },
  hub: {
    files: { en: hubEn, tr: hubTr },
    /** Where the parts of the window stand in it, for the tour of them: left, top, width and height, in hundredths. */
    parts: [
      [0.6, 1, 22, 98],
      [36.6, 8, 18.7, 58.3],
      [24.8, 67.6, 42.4, 6.3],
      [23.2, 74.7, 45.6, 24.4],
      [69.6, 0.6, 30, 98.8],
    ],
    shownIn: "the home page beside the agent's words, the Mac page's tour",
    recorded: 'appdyno 1.8.0, an iPhone 17 Pro simulator on iOS 27.2, 2027-01-01',
    refresh: 're-record at release',
  },
} as const;
