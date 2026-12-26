import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildScreen, touchPoint, withFamily, type PlatformScreen } from '@appdyno/core';
import { androidScreen } from '@appdyno/driver-android';
import { iosScreen } from '@appdyno/driver-apple';
import type { Tree } from '@appdyno/protocol';

/** A recorded screen's controls, each said as drawn over by another where a touch on it may go to that one. */
function covered(file: string, port: PlatformScreen) {
  const tree = JSON.parse(
    readFileSync(join(import.meta.dirname, 'fixtures', file), 'utf8'),
  ) as Tree;
  const { list, elements } = buildScreen(tree, { port });
  const family = withFamily(list, elements);
  return family.flatMap((e) => {
    const { why, other } = touchPoint(e, family);
    return why === 'covered' ? [`${e.label} under ${String(other?.label)}`] : [];
  });
}

describe('a control drawn over another', () => {
  it("is Control Center's over the app it is open on, as its window is over the app's", () => {
    expect(covered('power/ios-control-center-tr.json', iosScreen)).toEqual([
      'Üstteki under Yönü Kilitle',
      'x-mark under Ekran Yansıtma',
    ]);
  });

  it("is none of a Flutter dialog's, whose barrier the tree gives after it, for a screen reader to read it last", () => {
    // Saber's Rename note on an emulator of Android 17: Cancel and Rename were said to be under Dismiss
    expect(covered('apps/android-saber-rename.json', androidScreen)).toEqual([]);
  });

  it('is none that the tree draws first, where a read lists the tree level by level', () => {
    // the dialer's call button is listed before the pad's keys, and drawn after the pad
    expect(covered('apps/android-dialer.json', androidScreen)).toEqual([]);
  });
});
