import type { FlowStep } from '@appdyno/flows';

// How a tool is treated by its name where calls are kept or replayed: registry.ts holds each list to the tools there
// are, so a tool renamed or gone fails the build, and a new one is placed by reading this one file.

const NOT_A_STEP_NAMES = ['run_steps', 'run_flow'] as const;
const NOT_ACTIVITY_NAMES = ['show_mirror', 'ask_person', 'list_devices'] as const;
const NOT_STEP_NAMES = [
  'record_session',
  'list_devices',
  'manage_simulator',
  'show_mirror',
  'ask_person',
] as const;
const NOT_ACTION_NAMES = [...NOT_STEP_NAMES, 'use_device', 'run_flow'] as const;
const BY_STEP_NAMES = ['tap_screen', 'type_text', 'run_steps'] as const;
const MOVES_THE_APP_NAMES = [
  ...BY_STEP_NAMES,
  'swipe_screen',
  'press_key',
  'answer_alert',
  'launch_app',
  'open_link',
  'send_push',
  'set_device',
  'run_flow',
] as const;
const BESIDE_A_PERSON_NAMES = [
  'use_device',
  'record_session',
  'show_mirror',
  'ask_person',
  'manage_simulator',
] as const;
const NO_DEVICE_NAMES = ['use_device', 'list_devices', 'manage_simulator'] as const;

/** Every name of the lists here, for registry.ts to hold to the tools there are. */
export const KIND_NAMES = [
  ...NOT_A_STEP_NAMES,
  ...NOT_ACTIVITY_NAMES,
  ...NOT_ACTION_NAMES,
  ...BY_STEP_NAMES,
  ...MOVES_THE_APP_NAMES,
  ...BESIDE_A_PERSON_NAMES,
  ...NO_DEVICE_NAMES,
] as const;

/** What cannot be a step of `run_steps`: `run_steps` in itself, and a flow's own sequence. */
export const NOT_A_STEP: ReadonlySet<string> = new Set(NOT_A_STEP_NAMES);

/** Calls that are not an agent acting on the device: no line of the activity a person watches. */
export const NOT_ACTIVITY: ReadonlySet<string> = new Set(NOT_ACTIVITY_NAMES);

/** Calls after which an app may ask its server for something: the others look, or change what no app is told of. */
export const MOVES_THE_APP: ReadonlySet<string> = new Set(MOVES_THE_APP_NAMES);

const NOT_STEPS: ReadonlySet<string> = new Set(NOT_STEP_NAMES);

/** Calls that say nothing about the app: no step of a report. A video's start and its stop are steps of one. */
export const notAStepOfAReport = (name: string, args: unknown) =>
  NOT_STEPS.has(name) &&
  !(name === 'record_session' && (args as { kind?: unknown } | undefined)?.kind === 'video');

/** No action of a flow, as they pick the device, film it or run the recording; nor is what a report leaves out. */
export const NOT_ACTIONS: ReadonlySet<string> = new Set(NOT_ACTION_NAMES);

/**
 * Tools a person who took the device over does not hold up, as they touch nothing on it. manage_simulator names its own
 * device, and waits for that one's person before it is shut down.
 */
export const BESIDE_A_PERSON: ReadonlySet<string> = new Set(BESIDE_A_PERSON_NAMES);

/**
 * Tools that take no `device`: use_device names its own, list_devices lists every one, and manage_simulator names
 * the one it starts or stops with `name`, which may be none a session holds.
 */
export const NO_DEVICE: ReadonlySet<string> = new Set(NO_DEVICE_NAMES);

/** Every step these run passes the recorder's `through`; swipe_screen and press_key have a way each that is no step. */
export const BY_STEP: ReadonlySet<string> = new Set(BY_STEP_NAMES);

/**
 * Steps of a flow that end on a settled screen with no time from the device (no lookup before, or several actions):
 * all of the step is the time.
 */
export const WHOLE_STEP: ReadonlySet<FlowStep['action']> = new Set<FlowStep['action']>([
  'launch',
  'open_link',
  'scroll_to',
]);
