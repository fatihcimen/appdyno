import type { LogsAnswer } from './device-logs.js';
import type { FrameMarks } from './frames.js';

/** A source that runs from its start until `stop`, which answers with what it gave. */
export type Following<T> = { stop(): Promise<T> };

/**
 * What a device gives of an app with nothing of this tool's on it: no agent, no runner, no probe in the app, and no
 * claim, so that another test runner can have the device meanwhile. Each is read from this Mac alone.
 */
export type PassiveSource = {
  /** Its wall clock now, in ms since the epoch, by a read that starts nothing on the device. */
  wallClock(): Promise<number>;
  /** The model and OS version an agent's hello would give. */
  about(): Promise<{ model: string; osVersion: string }>;
  /**
   * The frames the app draws from now until stopped, and the input that reaches it where the device says so. An app
   * not running yet is followed from when it starts.
   */
  frames(app: string): Promise<Following<FrameMarks | { why: string }>>;
  /** The app's log from now until stopped, every process of it, each line with its time. */
  log(app: string): Promise<Following<LogsAnswer>>;
  /** Its memory in KB, read with nothing asked of the app, where the device's own measure would have the app answer. */
  memoryKb?: (app: string) => Promise<number>;
};
