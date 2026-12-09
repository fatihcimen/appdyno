import type { SecretTool } from '../passcode-store.js';

/**
 * What reaches Figma and its token, where it is not this process's own: the system's secret tool, `fetch`, and how a
 * wait is waited. A file that imports nothing: a test run's setup gives ways that refuse, so that no test asks the
 * person's Keychain or the network, and a test gives its fakes.
 */
export type FigmaWays = {
  tool?: SecretTool;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  wait?: (ms: number) => Promise<void>;
};

let given: FigmaWays = {};

/** Gives these ways in place of the system's; the ones given before, to put back. */
export function figmaWays(next: FigmaWays) {
  const was = given;
  given = next;
  return was;
}

/** The ways given, if any were. */
export const figmaGiven = () => given;
