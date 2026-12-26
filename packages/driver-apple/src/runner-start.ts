import { join } from 'node:path';
import { ownerIn, pause, reportProgress, stateDir } from '@appdyno/core';

/** A first start installs the runner (on a phone, UI automation may wait for an approval): allow for it. */
export const START_MS = 180_000;
/**
 * What a start that has got on to launching the runner has from then: one killed there at its time, on a Mac at load
 * 40 to 370, was started again from nothing, seven times.
 */
export const ON_ITS_WAY_MS = 90_000;

/** The file a runner's start holds on its device, whichever process starts it: one start at a time. */
export const startFile = (udid: string) => join(stateDir(), `ios-${udid}.starting`);

/**
 * Once no runner is starting on `udid`, by this process or another, for as long as a start may take. The trace tool
 * begun 0.5 to 1 s into a runner's start hung before it recorded, 2 times of 3 on an iOS 27.2 simulator; begun before
 * the start, or 1.5 s and more into it, it recorded, 6 of 6. A phone waits the same, untried there.
 */
export async function runnerStarted(udid: string) {
  const ends = Date.now() + START_MS + ON_ITS_WAY_MS;
  if (ownerIn(startFile(udid))) reportProgress('waiting for the iOS runner to start');
  while (ownerIn(startFile(udid)) && Date.now() < ends) await pause(250);
}

/**
 * Where a runner's start has got to, by the last milestone of xcodebuild's log: the runner's own first line once it is
 * launched (`Runner-Runner[pid:tid] Running tests...`), its test suite once it runs. xcodebuild names where it writes its
 * result bundle at its very start, and no milestone of a launch.
 */
export function startPhase(log: string): string {
  if (/Test Suite .* started|Test Case .* started/.test(log))
    return 'the runner is running: waiting for its port to answer';
  if (/Running tests\.\.\.|Testing started/.test(log))
    return 'xcodebuild started testing: the runner is launching';
  return 'xcodebuild is preparing the device (installing the runner)';
}

/** What the phone says of a free team's runner until a person trusts its developer there, once. */
const UNTRUSTED =
  /not been explicitly trusted|Untrusted Developer|Developer App Certificate is not trusted/i;
export const TRUST_HINT =
  'on the phone: Settings, General, VPN & Device Management, the developer, Trust; then ask again';

/** What a person is told of a runner that did not start: the trust it waits for, else the log's last lines. */
export const startHint = (log: string) =>
  UNTRUSTED.test(log)
    ? TRUST_HINT
    : log.trim().split('\n').slice(-6).join(' ').slice(0, 500) || undefined;
