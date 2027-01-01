import type { ActivityLine, OpName } from '@appdyno/ops';
import type { ErrorCode } from '@appdyno/protocol';

/** The calls the Activity pane never lists, as `NOT_ACTIVITY` keeps them out of the file it reads. */
type Listed = Exclude<OpName, 'show_mirror' | 'ask_person' | 'list_devices'>;

/** What a call can be aimed at, by the argument that says so. */
type Aim = 'element' | 'key' | 'app';

/**
 * What a call was to do, for one that failed and so did not do it: by itself (`plain`), and at what it was aimed at,
 * whose name the window puts in the `%@`. "Failed: Tap" left a person to guess what became of it, and in Turkish read
 * as an order to tap. A tool added has no line here and fails the build.
 */
export const CALL_WORDS: Record<Listed, { plain: string } & Partial<Record<Aim, string>>> = {
  use_device: { plain: 'Could not choose the device' },
  manage_simulator: { plain: 'Could not manage a simulator' },
  set_device: { plain: 'Could not change a setting', app: 'Could not change a setting of %@' },
  read_screen: { plain: 'Could not read the screen', element: 'Could not read “%@”' },
  take_screenshot: { plain: 'Could not take a screenshot' },
  check_element: { plain: 'Could not check an element', element: 'Could not check “%@”' },
  check_screen: { plain: 'Could not check the screen' },
  tap_screen: { plain: 'Could not tap', element: 'Could not tap “%@”' },
  swipe_screen: { plain: 'Could not swipe', element: 'Could not swipe “%@”' },
  type_text: { plain: 'Could not type', element: 'Could not type into “%@”' },
  press_key: { plain: 'Could not press a key', key: 'Could not press %@' },
  run_steps: { plain: 'Could not finish the steps' },
  answer_alert: { plain: 'Could not answer an alert' },
  launch_app: { plain: 'Could not open the app', app: 'Could not open %@' },
  manage_app: { plain: 'Could not manage the app', app: 'Could not manage %@' },
  transfer_files: { plain: 'Could not move files', app: 'Could not move files of %@' },
  open_link: { plain: 'Could not open a link' },
  send_push: { plain: 'Could not send a push', app: 'Could not send a push to %@' },
  read_logs: { plain: 'Could not read the logs', app: 'Could not read the logs of %@' },
  capture_network: {
    plain: 'Could not use the network capture',
    app: 'Could not use the network capture of %@',
  },
  inspect_app: {
    plain: 'Could not inspect the app',
    element: 'Could not inspect “%@”',
    app: 'Could not inspect %@',
  },
  record_session: { plain: 'Could not use the session recording', app: 'Could not record %@' },
  measure_performance: { plain: 'Could not measure performance', app: 'Could not measure %@' },
  compare_performance: {
    plain: 'Could not compare performance',
    app: 'Could not compare the performance of %@',
  },
  run_flow: { plain: 'Could not finish the flow' },
  debug_app: { plain: 'Could not debug the app', app: 'Could not debug %@' },
};

/** The same of a tool this version does not have, by its name: an appdyno of another version drives the device too. */
export const CALL_UNNAMED = 'Could not run “%@”';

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
  AGENT_UNAVAILABLE: "Appdyno's helper on the device did not answer",
  AGENT_CONFLICT: 'Another testing tool was driving the device',
  AGENT_VERSION_MISMATCH: "Appdyno's helper on the device was of another version",
  UNSUPPORTED: 'Not possible on this device',
  PERMISSION_REQUIRED: 'A permission was needed',
  NOT_FOUND: 'Not found',
  NO_FOCUS: 'No field had the keyboard',
  APP_NOT_RUNNING: 'The app was not running',
  POLICY_DENIED: "Not allowed by the server's settings",
  INVALID_ARGUMENT: 'Asked for something it cannot do',
  STALE: 'The screen had changed',
  SCREEN_OFF: 'The screen was off',
  INTERNAL: 'Failed inside Appdyno',
  AMBIGUOUS: 'More than one element matched',
  CHECK_FAILED: 'The check did not hold',
  BUILD_FAILED: 'The build failed',
  DEVICE_CLAIMED: 'Another program was using the device',
  DEVICE_LOCKED: 'The device was locked',
  OFFLINE: 'The network could not be reached',
  APP_STOPPED: 'The app was stopped in a debugger',
};

/** The same of an element: a file, an app and a request are not looked for on the screen. */
export const NOT_ON_SCREEN = 'Not on the screen';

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

/** A call in a person's words. */
type Said = { said: string; on?: string; failure?: string };

/** What a call was aimed at, where a person named it: an element's words, an app, a key. Never typed text. */
function aimsOf(args: unknown): Partial<Record<Aim, string>> {
  const a = (args ?? {}) as {
    selector?: { text?: unknown; id?: unknown };
    app?: unknown;
    key?: unknown;
  };
  const named = (one: unknown) => (typeof one === 'string' && one ? one : undefined);
  const [element, key, app] = [a.selector?.text ?? a.selector?.id, a.key, a.app].map(named);
  return { ...(element && { element }), ...(key && { key }), ...(app && { app }) };
}

/** What a call that failed could not do, at what where its words have a place for it, and why. */
function couldNot(tool: string, args: unknown, code = ''): Said {
  const why = (REFUSAL_WORDS as Record<string, string | undefined>)[code];
  const failure = why && { failure: why };
  const words = (CALL_WORDS as Record<string, (typeof CALL_WORDS)[Listed] | undefined>)[tool];
  if (!words) return { said: CALL_UNNAMED, on: tool, ...failure };
  const aims = aimsOf(args);
  const aim = (['element', 'key', 'app'] as const).find((a) => aims[a] && words[a]);
  const [said, on] = aim ? [words[aim], aims[aim]] : [];
  if (!said || !on) return { said: words.plain, ...failure };
  if (aim === 'element' && code === 'NOT_FOUND') return { said, on, failure: NOT_ON_SCREEN };
  return { said, on, ...failure };
}

/** What a call that worked did, in the tool's own words where they read as a person's, and at what where they do not. */
function did(tool: string, args: unknown, done: string | undefined): Said {
  // a call's line is its first: what follows is said to the agent
  const spoken = spokenDone(done?.split('\n')[0]);
  if (spoken && SPOKEN.test(spoken)) return { said: spoken };
  const said =
    (DONE_WORDS as Record<string, string | undefined>)[tool] ?? tool.replaceAll('_', ' ');
  const { element, app, key } = aimsOf(args);
  const on = element ?? app ?? key;
  return { said, ...(on && { on }) };
}

/** The same as a replay's step says it. */
const APP_CLOSED = 'The app closed';

/** A call its app ended under did what it was for: that, and what became of the app. */
function diedOf(tool: string, args: unknown, done: string | undefined): Said {
  const spoken = spokenDone(done?.split('\n')[0]);
  if (spoken && SPOKEN.test(spoken)) return { said: spoken, failure: APP_CLOSED };
  return { ...couldNot(tool, args), failure: APP_CLOSED };
}

/**
 * One call as the Activity pane reads it: what it did or could not do, at what (`on`), and why it failed (`failure`) by
 * its code alone. No args, which hold what was typed.
 */
export const callOf = ({
  at,
  tool,
  ms,
  ok,
  args,
  done,
  client,
  code,
  died,
  touched,
}: ActivityLine) => ({
  at,
  ms,
  ok,
  ...(ok ? did(tool, args, done) : died ? diedOf(tool, args, done) : couldNot(tool, args, code)),
  ...(client && { client }),
  ...(touched && { touched }),
});
