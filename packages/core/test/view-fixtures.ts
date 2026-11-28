import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NativeView, ViewTree } from '../src/index.js';

/** The fixture's UIKit screen as a 1.4 probe read it on a simulator: 125 views, no origin in any. */
export const recorded = (): NativeView[] =>
  JSON.parse(
    readFileSync(join(import.meta.dirname, 'fixtures/views-uikit.json'), 'utf8'),
  ) as NativeView[];

const HOSTING = /^SwiftUI\..*HostingView/;
const REPRESENTABLE = /^SwiftUI\.UIKitPlatformViewHost<.*Adaptor<(.+?)>>$/;

/**
 * The same read with the origins a 1.5 probe is to give, written here by its rule of regions and not recorded: a
 * hosting view opens SwiftUI, the host of a representable the app wrote opens UIKit, what SwiftUI holds besides is
 * made by it, and what is above every host is the system's.
 */
export function labelled(): ViewTree {
  const regions: ('system' | 'SwiftUI' | 'app')[] = [];
  const views = recorded().map((v, i): NativeView => {
    const above = v.parent === undefined ? 'system' : (regions[v.parent] ?? 'system');
    const of = above === 'SwiftUI' ? REPRESENTABLE.exec(v.class)?.[1] : undefined;
    const own = of?.startsWith('SwiftUI.') ?? false;
    const host = HOSTING.test(v.class) || of !== undefined;
    regions[i] = HOSTING.test(v.class) || own ? 'SwiftUI' : of !== undefined ? 'app' : above;
    if (host)
      return { ...v, origin: 'SwiftUI', part: 'host', ...(of && !own && { representable: of }) };
    if (above === 'SwiftUI') return { ...v, origin: 'SwiftUI', part: 'made' };
    return { ...v, origin: 'UIKit', part: above === 'app' ? 'view' : 'system' };
  });
  return { views, truncated: false };
}
