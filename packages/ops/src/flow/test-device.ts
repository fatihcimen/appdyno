import { basename } from 'node:path';
import { PLATFORMS, type Platform } from '@appdyno/protocol';
import type { RunCase } from '@appdyno/flows';
import { installApp } from '../app-install.js';
import type { ServerContext } from '../context.js';
import { redact } from '../policy.js';
import { notInCloud } from '../runner-only.js';
import type { Session } from '../session.js';
import { ToolError } from '../tool.js';
import { openLane } from './lane.js';
import type { TestOptions } from './test-run.js';

type Log = (line: string) => void;

/** The packages `manage_app install` takes on each platform. */
const BUILDS: Record<Platform, RegExp> = {
  android: /\.(apk|aab|apks)\/?$/,
  ios: /\.(app|ipa|zip|xcarchive)\/?$/,
};

/**
 * Refused before a run begins: two builds for one platform, of which a device would take either, and what is no build,
 * as a folder, for which an install answers with the builds in it and puts none on the device.
 */
export function checkBuilds(builds: string[]) {
  const no = builds.find((b) => !PLATFORMS.some((p) => BUILDS[p].test(b)));
  if (no !== undefined)
    throw new ToolError(
      `--install ${no} is no build`,
      'INVALID_ARGUMENT',
      'give the .apk, .aab, .apks, .app, .ipa, .zip or .xcarchive itself',
    );
  for (const platform of PLATFORMS) {
    const [first, second] = builds.filter((b) => BUILDS[platform].test(b));
    if (first && second)
      throw new ToolError(
        `--install names two builds for ${platform}, ${first} and ${second}: a run is of one`,
        'INVALID_ARGUMENT',
      );
  }
}

type Asked = Pick<TestOptions, 'iterations' | 'network' | 'scenarios' | 'faults'>;

/** What a run asks of all its files that a phone of a device service never does: refused before a session is paid for. */
function checkAsked(s: Session, o: Asked) {
  const flag = o.iterations
    ? 'measure'
    : o.network
      ? `${o.network}-network`
      : o.scenarios
        ? 'scenarios'
        : o.faults !== undefined && 'faults';
  const refused = flag && notInCloud(s, `--${flag} is not for this phone`);
  if (refused) throw refused;
}

/** The run's build on its device, by the same operation as `manage_app install`; where it goes to another company, said before it does. */
async function installBuild(ctx: ServerContext, s: Session, builds: string[], log: Log) {
  const { serial, platform, cloud } = s.device;
  const path = builds.find((b) => BUILDS[platform].test(b));
  if (!path)
    throw new ToolError(
      `no build for ${platform} was given to install on ${serial}${cloud ? ', which has no app of yours until one is' : ''}`,
      'INVALID_ARGUMENT',
      'add --install with one: a run takes a build of each platform',
    );
  log(
    `installing ${basename(path)} on ${serial}${cloud ? `: it is sent to ${cloud.service}, whose session is billed by the minute` : ''}`,
  );
  const { data } = await installApp(ctx.policy, s, { path });
  for (const line of data.done.split('\n')) log(`  ${line}`);
}

/** A run's device, opened, with the run's build on it: what kept either from being done fails the device's files. */
export async function openDevice(
  ctx: ServerContext,
  { lane, install = [], ...asked }: Pick<TestOptions, 'lane' | 'install'> & Asked,
  device: string | undefined,
  log: Log,
): Promise<{ s?: Session; openError?: Error }> {
  try {
    const s = await (lane ? openLane(ctx, device) : device ? ctx.use(device) : ctx.session());
    checkAsked(s, asked);
    if (install.length > 0 || s.device.cloud) await installBuild(ctx, s, install, log);
    return { s };
  } catch (e) {
    return { openError: e as Error };
  }
}

/**
 * A phone of a device service after its files: its session marked as they came out, on the page the service has of it,
 * and given back at once, as another device's files would be billed on it too.
 */
export async function giveBackAfter(ctx: ServerContext, s: Session, cases: RunCase[], log: Log) {
  const { cloud, serial } = s.device;
  if (!cloud) return;
  const bad = cases.filter(
    (c) =>
      c.device === serial &&
      ((c.outcome !== 'passed' && c.outcome !== 'flaky') || c.teardown?.ok === false),
  );
  const why = bad.map((c) => {
    const message = c.attempts.at(-1)?.failure?.message ?? c.why ?? c.teardown?.failed[0];
    return `${c.label}: ${message ?? c.outcome}`;
  });
  const reason = redact(ctx.policy, why.join('; ')) || 'every file passed';
  await cloud
    .verdict(bad.length === 0, reason)
    .catch((e: unknown) => log(`  ${cloud.service} was not told how it came out: ${String(e)}`));
  const failed = (await ctx.forget(serial))?.failed ?? [];
  log(
    failed.length > 0
      ? `  ${failed.join('; ')}`
      : `  given back to ${cloud.service}: nothing is billed from here on`,
  );
}
