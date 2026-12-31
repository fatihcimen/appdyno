import { join } from 'node:path';
import { run, type AppLink, must } from '@appdyno/core';
import type { Simctl } from './simctl.js';

const DOMAINS = 'com.apple.developer.associated-domains';

/** The schemes of an app's Info.plist, as `plutil` gives its URL types. */
export const schemesOf = (urlTypes: unknown) =>
  (Array.isArray(urlTypes) ? urlTypes : []).flatMap((t: { CFBundleURLSchemes?: unknown }) =>
    Array.isArray(t.CFBundleURLSchemes) ? t.CFBundleURLSchemes.map(String) : [],
  );

/**
 * The domains a signature's entitlements, as `codesign --xml` gives them, name for universal links (`applinks:`), with
 * no mode: an associated domain for another service opens no link.
 */
export function domainsOf(xml: string) {
  const list = new RegExp(`<key>${DOMAINS}</key>\\s*<array>([\\s\\S]*?)</array>`).exec(xml)?.[1];
  return [...(list ?? '').matchAll(/<string>applinks:([^<?]+)[^<]*<\/string>/g)].map((m) =>
    must(m[1], 'a domain'),
  );
}

/** A key of an app's Info.plist: an array or a dictionary as JSON, `raw` a string; nothing where it has none. */
export const infoValue = (bundle: string, key: string, as: 'json' | 'raw' = 'json') =>
  run('plutil', ['-extract', key, as, '-o', '-', join(bundle, 'Info.plist')]).then(
    (r): unknown => (as === 'raw' ? r.stdout.trim() : JSON.parse(r.stdout)),
    () => undefined,
  );

/** An app's URL schemes and the name iOS's "Open in …?" gives it, from its Info.plist. */
export async function schemesAndName(simctl: Simctl, udid: string, app: string) {
  const bundle = await simctl.appContainer(udid, app);
  const [types, display, name] = await Promise.all([
    infoValue(bundle, 'CFBundleURLTypes'),
    infoValue(bundle, 'CFBundleDisplayName', 'raw'),
    infoValue(bundle, 'CFBundleName', 'raw'),
  ]);
  const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
  return { schemes: schemesOf(types), name: text(display) ?? text(name) ?? app };
}

/** A link's scheme, in one case. */
export const schemeOf = (url: string) => url.slice(0, url.indexOf(':')).toLowerCase();

/** Whether a link is in one of these schemes. */
export const ownScheme = (schemes: string[], url: string) => {
  const scheme = schemeOf(url);
  return schemes.some((s) => s.toLowerCase() === scheme);
};

/** What an app installed on a simulator says it opens: its URL schemes, and the domains its signature names. */
export async function simulatorLinks(
  simctl: Simctl,
  udid: string,
  app: string,
): Promise<AppLink[]> {
  const bundle = await simctl.appContainer(udid, app);
  const types = await infoValue(bundle, 'CFBundleURLTypes');
  const signed = await run('codesign', ['-d', '--entitlements', '-', '--xml', bundle]).then(
    (r) => r.stdout,
    () => '',
  );
  return [
    ...schemesOf(types).map((s) => ({ url: `${s}://`, kind: 'scheme' as const })),
    ...domainsOf(signed).map((d) => ({ url: `https://${d}`, kind: 'domain' as const })),
  ];
}

/** Whether a link is one of an app's: its scheme, or an `https` link to its domain, a `*.` one to any under it. */
export function opens(link: AppLink, url: string) {
  if (link.kind === 'scheme')
    return url.toLowerCase().startsWith(link.url.toLowerCase().replace(/\/\/$/, ''));
  // `URL.parse` came in Node 22.1, and engines lets 22.0 in
  const host = URL.canParse(url) ? new URL(url).hostname : undefined;
  const domain = link.url.replace(/^https:\/\//, '').toLowerCase();
  return (
    url.toLowerCase().startsWith('https:') &&
    !!host &&
    (domain.startsWith('*.') ? host.endsWith(domain.slice(1)) : host === domain)
  );
}
