import type { ActivityLine, OpName } from '@appdyno/ops';
import type { ErrorCode } from '@appdyno/protocol';

/** The calls the Activity pane never lists, as `NOT_ACTIVITY` keeps them out of the file it reads. */
type Listed = Exclude<OpName, 'show_mirror' | 'ask_person' | 'list_devices'>;

/**
 * Each tool that acts on a device, named as a person would ask for it, for a call that failed and so did not do it: a
 * tool added has no line here and fails the build.
 */
export const CALL_WORDS: Record<Listed, string> = {
  use_device: 'Choose the device',
  manage_simulator: 'Manage a simulator',
  set_device: 'Change a setting',
  read_screen: 'Reading the screen',
  take_screenshot: 'Take a screenshot',
  check_element: 'Check an element',
  check_screen: 'Check the screen',
  tap_screen: 'Tap',
  swipe_screen: 'Swipe',
  type_text: 'Type text',
  press_key: 'Press a key',
  run_steps: 'Run steps',
  answer_alert: 'Answer an alert',
  launch_app: 'Launch an app',
  manage_app: 'Manage an app',
  transfer_files: 'Move files',
  open_link: 'Open a link',
  send_push: 'Send a push',
  read_logs: 'Reading the logs',
  capture_network: 'Capture network traffic',
  inspect_app: 'Inspect the app',
  record_session: 'Record the session',
  measure_performance: 'Measure performance',
  compare_performance: 'Compare performance',
  run_flow: 'Run a flow',
  debug_app: 'Debug the app',
};

/** What a call that worked did, where the tool's answer says it in no words of a person's. */
export const DONE_WORDS: Record<Listed, string> = {
  use_device: 'Chose the device',
  manage_simulator: 'Managed a simulator',
  set_device: 'Changed a setting',
  read_screen: 'Read the screen',
  take_screenshot: 'Took a screenshot',
  check_element: 'Checked an element',
  check_screen: 'Checked the screen',
  tap_screen: 'Tapped the screen',
  swipe_screen: 'Swiped the screen',
  type_text: 'Typed text',
  press_key: 'Pressed a key',
  run_steps: 'Ran steps',
  answer_alert: 'Answered an alert',
  launch_app: 'Launched an app',
  manage_app: 'Managed an app',
  transfer_files: 'Moved files',
  open_link: 'Opened a link',
  send_push: 'Sent a push',
  read_logs: 'Read the logs',
  capture_network: 'Used the network capture',
  inspect_app: 'Inspected the app',
  record_session: 'Used the session recording',
  measure_performance: 'Measured performance',
  compare_performance: 'Compared performance',
  run_flow: 'Ran a flow',
  debug_app: 'Used the debugger',
};

/** What a person did in this window itself, said to them: the act a request came after may be their own. */
export const OWN_WORDS = {
  tapped: 'You tapped',
  swiped: 'You swiped',
  typed: 'You typed',
  pressed: 'You pressed a key',
} as const;

/** Why a call failed, by its code alone: its message may quote the screen, and its hint is said to an agent. */
export const REFUSAL_WORDS: Record<ErrorCode, string> = {
  TIMEOUT: 'Took too long',
  CANCELLED: 'Stopped before it ended',
  DEVICE_GONE: 'The device went away',
  AGENT_UNAVAILABLE: 'The device agent did not answer',
  AGENT_CONFLICT: 'Another testing tool was driving the device',
  AGENT_VERSION_MISMATCH: 'The device agent was of another version',
  UNSUPPORTED: 'Not possible on this device',
  PERMISSION_REQUIRED: 'A permission was needed',
  NOT_FOUND: 'Not found on the screen',
  NO_FOCUS: 'No field had the keyboard',
  APP_NOT_RUNNING: 'The app was not running',
  POLICY_DENIED: "Not allowed by the server's settings",
  INVALID_ARGUMENT: 'Asked for something it cannot do',
  STALE: 'The screen had changed',
  SCREEN_OFF: 'The screen was off',
  INTERNAL: 'Failed inside appdyno',
  AMBIGUOUS: 'More than one element matched',
  CHECK_FAILED: 'The check did not hold',
  BUILD_FAILED: 'The build failed',
  DEVICE_CLAIMED: 'Another program was using the device',
  DEVICE_LOCKED: 'The device was locked',
  OFFLINE: 'The network could not be reached',
  APP_STOPPED: 'The app was stopped in a debugger',
};

/** What a tool says it did that reads as a person's line, each with its row in the window's words. */
const SPOKEN =
  /^(Tapped|Long-pressed|Double-tapped|Dragged|Swiped|Typed \d+ characters|Pressed|Opened|Launched|Started|Restarted|Brought)\b/;

/** The apps a restore's line names, once each: `the view probe in dev.app; the frame probe in dev.app` is `dev.app`. */
const appsIn = (held: string) =>
  [...new Set(held.split('; ').map((h) => h.replace(/^the \w+ probe in /, '')))].join(', ');

/** What a tool said it did, as a person reads it: `tapped @k3f9 "Sign in"` is `Tapped Sign in`, `swiped (up)` `Swiped up`. */
export const spokenDone = (done: string | undefined) => {
  if (!done) return undefined;
  const plain = done
    .replace(/(?:@[a-z0-9]{1,10}(?:-\d{1,3})?|\b[a-z]?\d+) "((?:[^"\\]|\\.)*)"/g, '$1')
    .replace(/^swiped \((up|down|left|right)\)$/, 'swiped $1')
    // what a typing or a key press adds of how it was read back is the agent's
    .replace(/^typed \((\d+) characters?[^)]*\).*$/, 'typed $1 characters')
    .replace(/^(pressed \S+)(?: \d+ times)? \(.*$/, '$1')
    // which app the agent's calls mean from here on is the agent's
    .replace(/; later calls (?:still )?mean \S+$/, '')
    .replace(/^brought (\S+) to the front, on the screen it was on$/, 'brought $1 to the front')
    .replace(/^restarted (\S+), which was running$/, 'restarted $1')
    // the tool that answers a system alert is the agent's: a person answers it on the screen, where it stands
    .replace(/: answer it with answer_alert$/, '')
    // a check with settings and a restore put each back as they go, which a person's word for is Restore
    .replace(/: put back$/, ': restored')
    .replace(/: could not put back /, ': could not restore ')
    .replace(/^putting back /, 'restoring ')
    // a change goes back at its session's end, or by what the Device pane calls Restore All
    .replace(/\bput back when this session ends\b/g, 'restored when this session ends')
    .replace(/\b(or by|stays until) restore\b/g, '$1 Restore All')
    // what a restore leaves in an app is in-app capture to a person, and a capture's Stop is the Network pane's
    .replace(
      /^let go of (.+): a probe stays in its app until the app next starts$/m,
      (_, held: string) =>
        `later launches of ${appsIn(held)} go without in-app capture: it stays in an app until the app next starts`,
    )
    .replace(
      /^kept the network probe in (\S+), whose capture still runs: capture_network stop ends it$/m,
      'kept in-app capture in $1 while its network capture runs: Stop in the Network pane ends it',
    );
  return plain.charAt(0).toUpperCase() + plain.slice(1);
};

/** What the target of a call was, where a person named it: an element's words, an app, a key. Never typed text. */
function aimedAt(args: unknown) {
  const a = (args ?? {}) as {
    selector?: { text?: unknown; id?: unknown };
    app?: unknown;
    key?: unknown;
  };
  const on = a.selector?.text ?? a.selector?.id ?? a.app ?? a.key;
  return typeof on === 'string' && on ? on : undefined;
}

/**
 * One call as the Activity pane reads it: what it did, in the tool's own words where they read as a person's and in the
 * tool's name for it where not, what it aimed at, and why it failed (`failure`) by its code alone. No args, which hold what was typed.
 */
export const callOf = ({ at, tool, ms, ok, args, done, client, code }: ActivityLine) => {
  // a call's line is its first: what follows is said to the agent
  const spoken = spokenDone(done?.split('\n')[0]);
  const said = spoken && SPOKEN.test(spoken) ? spoken : undefined;
  const on = said ? undefined : aimedAt(args);
  const names: Record<string, string | undefined> = ok ? DONE_WORDS : CALL_WORDS;
  const failure = ok
    ? undefined
    : (REFUSAL_WORDS as Record<string, string | undefined>)[code ?? ''];
  return {
    at,
    ms,
    ok,
    said: said ?? names[tool] ?? tool.replaceAll('_', ' '),
    ...(on && { on }),
    ...(failure && { failure }),
    ...(client && { client }),
  };
};
