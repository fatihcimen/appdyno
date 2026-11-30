import { join } from 'node:path';
import { readState, stateDir, updateState, type Evaluated } from '@appdyno/core';
import { againstBaseline, baselineOf, type Policy } from '@appdyno/ops';
import { z } from 'zod';

const Baselines = z.record(z.string(), z.string());
const baselinesFile = () => join(stateDir(), 'a11y-baselines.json');

/** The baseline file a person chose in the Accessibility pane for an app, kept from one window to the next. */
export const baselineFor = (app: string | undefined) =>
  app ? readState(baselinesFile(), Baselines)?.[app] : undefined;

export const chooseBaseline = (app: string, file: string) =>
  updateState(baselinesFile(), Baselines, (now = {}) => ({ ...now, [app]: file }));

/**
 * A window's scan against the baseline chosen for its app, as `check_screen` with `baseline` judges it, the file read
 * through the same policy; with why not, where the file cannot be read. With none chosen, the scan as it was.
 */
export function judgedByBaseline(judged: Evaluated, app: string | undefined, policy: Policy) {
  const file = baselineFor(app);
  if (!file) return { scan: judged.scan };
  try {
    return { scan: againstBaseline(judged, baselineOf(policy, file, false), false, policy), file };
  } catch (e) {
    return { scan: judged.scan, file, why: (e as Error).message };
  }
}
