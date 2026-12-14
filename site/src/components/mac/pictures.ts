import type { Lang } from '../../site.ts';
import requestEn from '../../assets/mac/network-request.en.webp';
import requestTr from '../../assets/mac/network-request.tr.webp';
import rulesEn from '../../assets/mac/network-rules.en.webp';
import rulesTr from '../../assets/mac/network-rules.tr.webp';

/**
 * Every picture of the Mac app the site shows, and where it came from, so each can be taken again as the app changes.
 * None was taken of a window on a screen: each is drawn by the viewer's own self-test, off screen, with fixture
 * requests to example.test hosts. The hub's own picture is docs/images/hub.webp, which the README shows too.
 *
 * To refresh one: run the viewer's look stack, which writes logs/p160/look-stack/<surface>-<lang>-dark-1240.png at
 * twice its size, then `cwebp -q 82 -resize 1240 0 <that png> -o site/src/assets/mac/<name>.<lang>.webp`.
 */
export const PICTURES = {
  request: {
    surface: 'window: network request with its actions open',
    taken: '2026-12-15',
    files: { en: requestEn, tr: requestTr },
  },
  rules: {
    surface: 'window: network rules',
    taken: '2026-12-15',
    files: { en: rulesEn, tr: rulesTr },
  },
} as const satisfies Record<
  string,
  { surface: string; taken: string; files: Record<Lang, unknown> }
>;
