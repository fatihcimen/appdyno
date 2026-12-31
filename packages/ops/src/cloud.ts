import { listAll, type DeviceProvider, type OfferedDevice } from '@appdyno/core';
import type { installApp } from './app-install.js';
import type { ServerContext } from './context.js';
import { byPerson, type Policy } from './policy.js';
import type { Session } from './session.js';
import { reply, ToolError } from './tool.js';
import { hintSaid } from './listed.js';

type Installed = Awaited<ReturnType<typeof installApp>>;

/** The device services behind a serial, where it names a phone of one. */
export const servicesOf = (providers: DeviceProvider[], serial: string) =>
  providers.findLast((p) => p.handles(serial))?.cloud;

/** A phone of a device service costs money by the minute: a server drives one only where the person who started it said so. */
export function checkCloud(policy: Policy, providers: DeviceProvider[], serial: string) {
  if (policy.allowCloud || !servicesOf(providers, serial)) return;
  throw new ToolError(
    `${serial} is a phone of a device service, billed by the minute, and this process may use none`,
    'POLICY_DENIED',
    `appdyno test takes one by its name; ${byPerson('with --allow-cloud (APPDYNO_ALLOW_CLOUD=1)')}`,
  );
}

/** The most an answer lists: a service has hundreds, and more words find the one meant. */
const MOST = 40;

/** What the services with keys here offer, by words in its name, version or platform. */
export async function offeredBy(providers: DeviceProvider[], words: string) {
  const all = await Promise.all(providers.flatMap((p) => p.cloud?.offered(words) ?? []));
  return all.flat();
}

/** Each on a line, as many as an answer holds. */
export function offeredLines(found: OfferedDevice[], words: string, most = MOST) {
  if (found.length === 0) return [`none offered by the words ${words}`];
  const more = found.length - most;
  return [
    ...found
      .slice(0, most)
      .map((d) => `${d.id} (${d.platform}${d.busy ? ', each one in use now' : ''})`),
    ...(more > 0 ? [`and ${more} more: give more words, as a model or a version`] : []),
  ];
}

/** `list_devices` `cloud`: what is offered, as `use_device` takes it. */
export async function listOffered(ctx: ServerContext, words: string) {
  const found = await offeredBy(ctx.providers, words);
  const allowed = ctx.policy.allowCloud
    ? []
    : [`this server may use none of them: ${byPerson('with --allow-cloud')}`];
  return reply([...offeredLines(found, words), ...allowed].join('\n'), {
    devices: [],
    offered: found.slice(0, MOST),
  });
}

/** What `use_device` says of a phone of a service that has no session yet: nothing is known of its screen, or paid for. */
export const NO_SESSION =
  'no session runs on it and nothing is billed yet: manage_app install with the build starts one';

/** `manage_app install` on such a phone: what its session costs and what ends it, said once as it begins. */
export function billed({ device }: Session, r: Installed): Installed {
  const { cloud } = device;
  if (!cloud?.session || 'builds' in r.data) return r;
  const done = `${r.data.done}\n${cloud.service} bills this session by the minute: ${hintSaid('manage_simulator shutdown')} with this device ends it, as do the end of this work and ${cloud.idleMinutes} minutes without a call`;
  return reply(done, { ...r.data, done });
}

/** `manage_simulator shutdown` of such a phone: given back, so that its minutes end now and not with the work. */
export async function giveBack(ctx: ServerContext, said: string) {
  const serial = ctx.holdings.heldSerial(said) ?? said;
  if (!servicesOf(ctx.providers, serial)) return undefined;
  const { listed } = await listAll(ctx.providers.filter((p) => p.cloud));
  const ran = listed.some((d) => d.serial === serial);
  const failed = (await ctx.forget(serial))?.failed ?? [];
  if (failed.length > 0) throw new ToolError(`${serial}: ${failed.join('; ')}`, 'TIMEOUT');
  const t = ran
    ? `${serial} was given back to its service: its session is over and nothing is billed from here on`
    : `no session of this process runs on ${serial}: there was nothing to end`;
  return reply(t, { done: t, serial });
}
