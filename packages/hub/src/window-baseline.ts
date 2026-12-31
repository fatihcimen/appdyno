import { existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { readState, stateDir, updateState, type Evaluated } from '@appdyno/core';
import { againstBaseline, baselineOf, ownReach, ToolError, type Policy } from '@appdyno/ops';
import { z } from 'zod';

const Baselines = z.record(z.string(), z.string());
const baselinesFile = () => join(stateDir(), 'a11y-baselines.json');

/**
 * The baseline file a person chose in the Accessibility pane for an app, kept from one window to the next. Only the
 * window's open panel sets it: no agent's call does.
 */
export const baselineFor = (app: string | undefined) =>
  app ? readState(baselinesFile(), Baselines)?.[app] : undefined;

export const chooseBaseline = (app: string, file: string) =>
  updateState(baselinesFile(), Baselines, (now = {}) => ({ ...now, [app]: file }));

/** A path's real one, by the nearest folder of it that is there: a file not written yet has none of its own. */
const realOf = (p: string): string => {
  try {
    return realpathSync(p);
  } catch {
    return dirname(p) === p ? p : join(realOf(dirname(p)), basename(p));
  }
};

/**
 * A file the person picked in the window as an app's baseline, which the window reads and writes where it is, as their
 * own command line would: a JSON file, and none in appdyno's own state folder, whichever folder of it, by its name or by
 * what a link leads to. A Mac's disk takes a name in any case, so the names are compared in one.
 */
export function theirBaseline(file: string) {
  if (!file.endsWith('.json'))
    throw new ToolError(`${file}: a baseline file is a .json file`, 'INVALID_ARGUMENT');
  const within = (p: string, dir: string) => {
    const r = relative(dir.toLowerCase(), p.toLowerCase());
    return !r.startsWith('..') && !isAbsolute(r);
  };
  const state = stateDir();
  const path = resolve(file);
  if ([path, realOf(path)].some((p) => within(p, state) || within(p, realOf(state))))
    throw new ToolError(
      `${path} is in appdyno's own state folder, where no baseline file is kept`,
      'POLICY_DENIED',
    );
  return file;
}

/**
 * A window's scan against the baseline chosen for its app, as `check_screen` with `baseline` judges it, the file read
 * where it is, as the person picked it; with why not, where it cannot be read. With none chosen, the scan as it was.
 */
export function judgedByBaseline(judged: Evaluated, app: string | undefined, policy: Policy) {
  const file = baselineFor(app);
  if (!file) return { scan: judged.scan };
  try {
    const base = baselineOf(ownReach(policy), theirBaseline(file), false);
    return { scan: againstBaseline(judged, base, false, policy), file };
  } catch (e) {
    return { scan: judged.scan, file, why: (e as Error).message };
  }
}

export const CHANGED_SINCE = 'The baseline file was changed since, and stays as it is';
const textOf = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : undefined);

/**
 * A baseline file as it stands before it is written: called once it is, it gives what puts it back so, or takes it away
 * where there was none. One that was changed since by another hand is theirs, and stays.
 */
export function beforeWrite(file: string) {
  const was = textOf(file);
  return () => {
    const wrote = textOf(file);
    return () => {
      if (textOf(file) !== wrote) throw new Error(CHANGED_SINCE);
      if (was === undefined) rmSync(file, { force: true });
      else writeFileSync(file, was);
    };
  };
}
