import type { Words } from '../../i18n/index.ts';

type Kinds = Words['agent']['items'];

/** The page of the docs that goes on from each kind of work an agent can do, with no language. */
export const WORK: Record<keyof Kinds, string> = {
  act: '/docs/reference/tools/',
  inside: '/docs/guides/evidence/',
  push: '/docs/reference/tools/',
  conditions: '/docs/reference/tools/',
  perf: '/docs/guides/performance/',
  network: '/docs/guides/evidence/',
  a11y: '/docs/guides/accessibility-baseline/',
  evidence: '/docs/guides/evidence/',
  flows: '/docs/guides/flows/',
};

/** The guide that gets each kind of device ready, with no language. */
export const DEVICES: Record<keyof Words['devices']['items'], string> = {
  simulator: '/docs/guides/ios-simulator/',
  iphone: '/docs/guides/iphone/',
  emulator: '/docs/guides/android-emulator/',
  phone: '/docs/guides/android-phone/',
};

/** Each kind of work, or of device, with its words, in the order the words list them. */
export const kindsOf = <Items extends object>(items: Items) =>
  Object.entries(items) as [keyof Items, Items[keyof Items]][];
