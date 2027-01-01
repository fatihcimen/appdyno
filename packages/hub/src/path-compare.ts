import { resolve } from 'node:path';
import type { Device, PathAsk } from '@appdyno/core';
import { ToolError } from '@appdyno/ops';
import type { goalSteps } from './goal-steps.js';
import {
  asked,
  buildOn,
  COMPARES,
  goesOn,
  keptBuild,
  readBuild,
  refusalOf,
} from './path-builds.js';
import type { OpenPath, PathId } from './path-checks.js';
import { pathOn, type lookOf } from './path-state.js';

/** What a slowdown is measured by, a flow by its whole path. */
export const measureOf = (m: PathAsk) =>
  m.measure?.endsWith('.flow') ? resolve(m.measure) : m.measure;

/**
 * Two builds installed and measured one after the other, each from its file, or the old one as the device has it: both
 * read before anything is installed, as one this device cannot take would be refused minutes later. One that stopped
 * once the old build was measured goes on from there, where nothing it was held to changed since.
 */
export const comparing =
  (o: {
    steps: ReturnType<typeof goalSteps>;
    deviceOf: (serial: string) => Device;
    look: (serial: string) => ReturnType<typeof lookOf>;
    openAs: (
      m: PathAsk & { path: PathId },
      perf?: string,
      builds?: NonNullable<OpenPath['builds']>,
    ) => Promise<PathId | undefined>;
  }) =>
  (m: PathAsk & { builds: NonNullable<PathAsk['builds']> }) => {
    const { serial } = m;
    const files = asked(m.builds);
    const stoppedAt = o.steps.now(serial).failed?.step;
    return o.steps.begin(serial, [files.old ? 'before' : 'measure-before'], async () => {
      const device = o.deviceOf(serial);
      const [old, next] = await Promise.all([
        files.old ? readBuild(device, files.old) : buildOn(device, m.app),
        readBuild(device, files.new),
      ]);
      const builds = { old: keptBuild(old), new: keptBuild(next) };
      const why = refusalOf(old, next, m.app);
      if (why) throw new ToolError(why, 'INVALID_ARGUMENT');
      const on = pathOn(serial);
      const was = on?.path === 'check_slowdown' ? on : undefined;
      const want = { app: m.app, measure: measureOf(m), builds };
      const installed = m.app ? await o.look(serial).installed?.(m.app) : undefined;
      if (goesOn(was, want, stoppedAt, installed))
        return { ids: COMPARES.slice(COMPARES.indexOf('install')) };
      if (was) await o.steps.close(serial);
      const other = await o.openAs({ ...m, path: 'check_slowdown' }, was?.perf, builds);
      return { other, ids: COMPARES.filter((id) => id !== 'before' || files.old) };
    });
  };
