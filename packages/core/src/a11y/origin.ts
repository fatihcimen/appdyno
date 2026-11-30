import type { A11yScan, Origin } from '@appdyno/protocol';
import { NATIVE_TOOLKIT, type Device } from '../device.js';
import { NoViewProbe, type ViewTree } from '../device-views.js';
import {
  frameworkOfElements,
  frameworkOfViews,
  rootFramework,
  type Framework,
} from '../framework-label.js';
import type { Rect, UiElement } from '../screen/elements.js';
import { nodeFor } from '../view-origin.js';
import type { Toolkit } from './fix.js';

type Platform = A11yScan['platform'];

/**
 * What tells whose API an element is set through beyond the screen's own read: a simulator's probe views, the engine
 * the app ships, and what draws most of the screen, for a finding with no element.
 */
export type OriginEvidence = { views?: ViewTree; app?: Framework; screen?: Framework };

/** The evidence with what draws most of the screen: by the probe's views where they were read, else by `els`. */
export function drawnOf(
  els: readonly UiElement[],
  platform: Platform,
  ev: Omit<OriginEvidence, 'screen'> = {},
): OriginEvidence {
  const screen = (ev.views ? frameworkOfViews(ev.views, platform) : frameworkOfElements([...els]))
    ?.name;
  return { ...ev, ...(screen && { screen }) };
}

/** The engines that draw an app's screens themselves. */
const ENGINES: ReadonlySet<Framework> = new Set(['Flutter', 'React Native']);

/** An engine's own class, where an accessibility tree gives one whole. */
const OWN: readonly (readonly [Framework, RegExp])[] = [
  ['React Native', /^com\.facebook\.react\./],
  ['Flutter', /^io\.flutter\./],
];

/**
 * What an accessibility tree's class tells: an engine, or a web view. A toolkit's own class is seldom there, a role's
 * is (`android.widget.Button` from Compose, React Native and Flutter alike), so it tells no native toolkit.
 */
const toldBy = (cls: string) => {
  const f = OWN.find(([, by]) => by.test(cls))?.[0] ?? rootFramework(cls);
  return f && (ENGINES.has(f) || f === 'web view') ? f : undefined;
};

/** An Android id no layout file gave: no `pkg:id/`, as React Native's testID and Flutter's identifier come. */
const bare = (id: string | undefined) => !!id && !id.includes(':id/');

/**
 * Whose the view at `rect` is, by the probe: the device's own word, else the nearest root above it (a SwiftUI hosting
 * view, the host of an app's representable, Flutter's one view, React Native's root), else the platform's toolkit.
 */
function probed(tree: ViewTree, rect: Rect, platform: Platform): Framework | undefined {
  const at = nodeFor(tree, rect);
  if (at === undefined) return undefined;
  const own = tree.views[at]?.origin;
  if (own) return own;
  const seen = new Set<number>();
  for (let v: number | undefined = at; v !== undefined && !seen.has(v); v = tree.views[v]?.parent) {
    seen.add(v);
    const root = rootFramework(tree.views[v]?.class ?? '');
    if (root) return root;
  }
  return NATIVE_TOOLKIT[platform];
}

/**
 * Whose API the element at `i` of `els` is set through, as sure as what tells it: Compose's flag on the node; an
 * engine's or a web view's class on it or above it; the simulator probe's view under it; the engine the app ships; on
 * Android a node Compose did not flag is a view's, unless its id is bare. A finding with no element takes what draws
 * most of the screen. Else `unknown`.
 */
export function originOf(
  els: readonly UiElement[],
  i: number | undefined,
  ancestors: (i: number) => number[],
  platform: Platform,
  ev: OriginEvidence,
): Origin {
  const e = i === undefined ? undefined : els[i];
  if (e?.compose) return { framework: 'Compose', by: 'semantics-id' };
  const told =
    i === undefined
      ? undefined
      : [i, ...ancestors(i)].map((k) => toldBy(els[k]?.type ?? '')).find((f) => f !== undefined);
  if (told) return { framework: told, by: 'class' };
  const probe = ev.views && e?.rect && probed(ev.views, e.rect, platform);
  if (probe) return { framework: probe, by: 'view-probe' };
  if (ev.app && ENGINES.has(ev.app)) return { framework: ev.app, by: 'app' };
  if (e && platform === 'android' && !bare(e.identifier))
    return { framework: 'Android views', by: 'class' };
  if (!e && ev.screen) return { framework: ev.screen, by: 'screen' };
  return { framework: 'unknown', by: 'none' };
}

/**
 * The two toolkits an unknown origin is between: on Android a bare id is React Native's testID or Flutter's
 * identifier, as Compose's test tag comes flagged; else the platform's own two.
 */
export const toolkitsOf = (platform: Platform, identifier?: string): [Toolkit, Toolkit] =>
  platform === 'ios'
    ? ['SwiftUI', 'UIKit']
    : bare(identifier)
      ? ['React Native', 'Flutter']
      : ['Android views', 'Compose'];

/**
 * What a device tells of whose views they are, beyond its read: on iOS the probe's views, or, refused for want of a
 * probe, the engine the bundle holds; elsewhere the engine the app ships. Nothing where neither is read: it never
 * fails, so a scan is never held up by it.
 */
export async function originEvidence(
  d: Pick<Device, 'platform' | 'views' | 'appFramework'>,
  app: string | undefined,
): Promise<OriginEvidence> {
  if (d.platform === 'ios' && d.views) {
    try {
      return { views: await d.views() };
    } catch (e) {
      return e instanceof NoViewProbe && e.framework ? { app: e.framework } : {};
    }
  }
  const shipped = app ? await d.appFramework?.(app).catch(() => undefined) : undefined;
  return shipped ? { app: shipped } : {};
}
