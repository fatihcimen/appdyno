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
