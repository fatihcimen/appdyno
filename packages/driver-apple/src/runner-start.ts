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
