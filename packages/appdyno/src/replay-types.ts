// The types of a replay from code, `connect`'s `replay`: what it takes and what it answers, in a file of their own.

/** One step of a replay, before its action and after the screen settled. */
export type StepEvent =
  | { phase: 'before'; n: number; total: number; step: { action: string; line: number } }
  | {
      phase: 'after';
      n: number;
      total: number;
      step: { action: string; line: number };
      /** `step`: its line of the file, never a value. `ms`: all of the step. */
      result: { step: string; ms: number; settledMs?: number };
    };

/** An `AbortSignal`, by what a call needs of it: these types stand without a library that declares one. */
export type StopSignal = {
  readonly aborted: boolean;
  addEventListener(type: 'abort', listener: () => void): void;
};

export type ReplayOptions = {
  /** The step to begin at, from 1. */
  from?: number;
  params?: Record<string, string>;
  /** Around each step's action, awaited. A throw ends the run with its error. */
  onStep?: (e: StepEvent) => void | Promise<void>;
  /** Where a failure leaves its screenshot and tree. */
  evidence?: string;
  /** Stops the run as it stops a call: `dispatched` is `true` once a step's action was done. */
  signal?: StopSignal;
  /**
   * Held devices, by their names in `connect`'s `devices` or their serials: the flow runs on each at the same time, and
   * the result holds each one's run in its `devices`.
   */
  devices?: string[];
};

/** A step of a replay that ran to its end. `skipped`: why it did not run, where it is another platform's. */
export type ReplayStep = {
  n: number;
  step: string;
  ms: number;
  settledMs?: number;
  skipped?: string;
};

/** A step that failed. `phase`: of the setup or of the teardown; none: of the flow's own steps. */
export type ReplayFailure = {
  n: number;
  step: string;
  message: string;
  code?: string;
  hint?: string;
  phase?: 'setup' | 'teardown';
};

export type ReplayResult = {
  /** The setup and the flow's own steps passed, and the teardown cleaned up: a run a next one can start after. */
  passed: boolean;
  /**
   * The teardown failed, so the next run starts from what it left. Where the flow's own steps passed, this is all
   * that keeps `passed` false, and `failure` is absent: `teardown.failed` says why.
   */
  teardownFailed?: true;
  /** The flow's own steps that ran to their end. */
  steps: ReplayStep[];
  /** The setup's, where the flow has one. */
  setup?: ReplayStep[];
  /** The first failure of the setup or of the flow's own steps, which ended them. */
  failure?: ReplayFailure;
  /** What the teardown did, where the flow has one: every step of it ran, and each that failed is here. */
  teardown?: { ok: boolean; steps: ReplayStep[]; failed: ReplayFailure[] };
  /**
   * What the replay could not clean up after its steps, a line each, as the mock rules they added: `passed` is then
   * false, as the next run starts from what it left.
   */
  cleanup?: string[];
  /**
   * With `devices`: each device's run by the name it was given. `passed` is then every one's, `failure` the first that
   * failed, its message led by its device's name, and `steps` each device's own, there.
   */
  devices?: Record<string, ReplayResult>;
};
