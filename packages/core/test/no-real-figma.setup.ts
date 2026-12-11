import { figmaWays } from '../src/design/figma-given.js';

/**
 * Runs in every worker of a unit test run, before any test: Figma's token is read from the person's own Keychain and
 * sent over the network, neither of which a test reaches. A test that reads a link gives its own fakes; one that
 * forgets is refused here, and never asks `security` or Figma.
 */
figmaWays({
  tool: () => Promise.reject(new Error('a test asks no real Keychain for a Figma token')),
  fetch: () => Promise.reject(new Error('a test reaches no network')),
  wait: () => Promise.resolve(),
});

/** Figma's API, its site, and the host its pictures are drawn on. */
const FIGMA = /(^|\.)figma\.com$|^figma-alpha-api\./i;
const real = globalThis.fetch;
/**
 * And `fetch` itself, for a test that gives ways of its own and no fetch among them: a call to Figma is refused
 * whatever made it, and any other goes where it went.
 */
globalThis.fetch = (input: string | URL | Request, init?: RequestInit) => {
  const link = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  return URL.canParse(link) && FIGMA.test(new URL(link).hostname)
    ? Promise.reject(new Error('a test reaches no Figma'))
    : real(input, init);
};
