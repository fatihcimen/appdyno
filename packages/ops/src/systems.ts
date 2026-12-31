import { AsyncResource } from 'node:async_hooks';
import {
  doneInTime,
  inCall,
  reportProgress,
  type VirtualCatalog,
  type VirtualDevices,
  nextStep,
} from '@appdyno/core';
import { approveDownload } from './approval.js';
import type { ServerContext } from './context.js';
import { makeEmulator } from './emulator-create.js';
import { checkCreate } from './policy.js';
import { reply, ToolError } from './tool.js';

type System = VirtualCatalog['systems'][number];
type Found = { maker: VirtualDevices; system: System; made: VirtualCatalog };

const gb = (bytes: number) => (bytes / 1e9).toFixed(1);
const PLATFORM = { simulator: 'iOS', emulator: 'Android' } as const;
/** A name no model has: an Android image's, or an iOS runtime's by its version. */
const SYSTEM_NAME = /^(system-images;|android-|ios[ -]\d)/i;
const FROM = { simulator: 'Apple', emulator: 'Google' } as const;

/**
 * A system as a call names it, short: an iOS runtime here by its id after CoreSimulator's prefix (iOS-27-2), one to
 * download by its name (iOS 26.4), an Android image without its folder's word and this Mac's processor
 * (android-36;google_apis).
 */
export function handleOf(kind: VirtualDevices['kind'], s: System) {
  if (kind === 'emulator')
    return s.id.replace(/^system-images;/, '').replace(/;(arm64-v8a|x86_64)$/, '');
  return s.fetch ? s.name : s.id.replace(/^com\.apple\.CoreSimulator\.SimRuntime\./, '');
}

/** Each driver's catalog, with what can be downloaded where `downloads`; a driver that cannot say, with why. */
async function catalogs(ctx: ServerContext, downloads: boolean) {
  const makers = ctx.providers.flatMap((p) => (p.virtual?.catalog ? [p.virtual] : []));
  return Promise.all(
    makers.map(async (maker) => {
      try {
        return { maker, made: await maker.catalog?.(downloads) };
      } catch (e) {
        return { maker, why: e instanceof Error ? e.message : String(e) };
      }
    }),
  );
}

/**
 * The system `name` names, of any driver: by its id, its short name, or its name where only one has it; of several by
 * one name, the one that runs the most models, as iOS 27.2 does beside the runtime of one model's own.
 */
export async function systemNamed(
  ctx: ServerContext,
  name: string,
  downloads: boolean,
): Promise<Found | undefined> {
  const said = name.trim().toLowerCase();
  const all = (await catalogs(ctx, downloads)).flatMap(({ maker, made }) =>
    made ? made.systems.map((system) => ({ maker, system, made })) : [],
  );
  const exact = all.find(
    (f) =>
      f.system.id.toLowerCase() === said || handleOf(f.maker.kind, f.system).toLowerCase() === said,
  );
  return (
    exact ??
    all
      .filter((f) => f.system.name.toLowerCase() === said)
      .sort((a, b) => (b.system.models?.length ?? 0) - (a.system.models?.length ?? 0))[0]
  );
}

/**
 * `manage_simulator systems`: each platform's free disk, then its systems here with the disk each takes, then those it
 * can download with the size of each; `name` keeps those whose platform or short name holds it.
 */
export async function listSystems(ctx: ServerContext, name?: string) {
  const want = name?.trim().toLowerCase();
  const lines: string[] = [];
  const systems: {
    kind: VirtualDevices['kind'];
    id: string;
    name: string;
    bytes?: number;
    download?: number;
  }[] = [];
  for (const { maker, made, why } of await catalogs(ctx, true)) {
    const platform = PLATFORM[maker.kind];
    const kept = (made?.systems ?? []).filter(
      (s) =>
        !want ||
        platform.toLowerCase().includes(want) ||
        handleOf(maker.kind, s).toLowerCase().includes(want),
    );
    if (want && kept.length === 0 && !platform.toLowerCase().includes(want)) continue;
    const item = (s: System) => {
      const bytes = s.fetch?.bytes ?? s.bytes;
      return `${handleOf(maker.kind, s)}${bytes === undefined ? '' : ` ${gb(bytes)}`}`;
    };
    const here = kept.filter((s) => !s.fetch);
    const toGet = kept.filter((s) => s.fetch);
    lines.push(
      `${platform}${made?.free === undefined ? '' : `, ${gb(made.free)} GB free on this Mac`}:`,
      ...(why ? [`  ${why}`] : []),
      ...(here.length > 0 ? [`  here (GB): ${here.map(item).join(', ')}`] : []),
      ...(toGet.length > 0 ? [`  to download (GB): ${toGet.map(item).join(', ')}`] : []),
      ...(made?.unread ? [`  not listed: ${made.unread}`] : []),
    );
    systems.push(
      ...kept.map((s) => ({
        kind: maker.kind,
        id: s.id,
        name: handleOf(maker.kind, s),
        ...(s.bytes !== undefined && { bytes: s.bytes }),
        ...(s.fetch && { download: s.fetch.bytes }),
      })),
    );
  }
  const t = lines.join('\n') || 'no driver here makes a simulator or an emulator';
  return reply(t, { done: t, systems });
}

/** A download going on in this process, read by the calls that ask for it until one takes how it ended. */
type Job = {
  started: number;
  said: string;
  done?: number;
  work: Promise<void>;
  /** Tells the call waiting for it now how far it is, in that call's own scope. */
  tell?: (said: string, done?: number) => void;
};

const jobs = new Map<string, Job>();

/**
 * Downloads `system` in a scope of its own, away from the call that began it: no client's cancel, deadline or end
 * stops it, and how far it is goes to whichever call waits for it.
 */
function begin(maker: VirtualDevices, system: System, label: string): Job {
  const job: Job = { started: Date.now(), said: `downloading ${label}`, work: Promise.resolve() };
  const fetch = maker.fetchSystem?.bind(maker);
  if (!fetch) throw new ToolError(`this Mac's ${maker.kind}s download nothing`, 'UNSUPPORTED');
  job.work = inCall(
    {
      progress: (said, done) => {
        job.said = said;
        job.done = done;
        job.tell?.(said, done);
      },
    },
    () => fetch(system.id),
  );
  // how it ended is the answer of the call that takes it
  job.work.catch(() => undefined);
  return job;
}

/** The calls that make a device of a system and that download one, as whoever asked makes them. */
const making = (name: string) => nextStep('manage_simulator', { action: 'create', name });
const downloading = (name: string) => nextStep('manage_simulator', { action: 'download', name });

/**
 * `manage_simulator download`: what `name` names, from Apple or Google, once the person says yes to its size; answered
 * by the time the client waits for, with how far it is, and the same call made again reads on, asking nothing twice.
 */
export async function downloadSystem(ctx: ServerContext, name: string | undefined) {
  if (!name)
    throw new ToolError(
      'download needs name: one of systems',
      'INVALID_ARGUMENT',
      'manage_simulator systems lists them',
    );
  const found = await systemNamed(ctx, name, true);
  if (!found)
    throw new ToolError(
      `no system ${name} on this Mac or to download`,
      'NOT_FOUND',
      'manage_simulator systems lists them, by the names it takes',
    );
  const { maker, system } = found;
  const handle = handleOf(maker.kind, system);
  const key = `${maker.kind} ${system.id}`;
  let job = jobs.get(key);
  if (!job) {
    const { fetch } = system;
    if (!fetch) {
      const t = `${handle} is on this Mac: ${making(handle)} makes one of it`;
      return reply(t, { done: t });
    }
    const free = found.made.free;
    await approveDownload(ctx.policy, {
      action: 'download',
      what: `${fetch.parts.join(' and ')} (${gb(fetch.bytes)} GB${free === undefined ? '' : `, of this Mac's ${gb(free)} GB free`})`,
      from: FROM[maker.kind],
      terms: fetch.terms,
    });
    job = begin(maker, system, handle);
    jobs.set(key, job);
  }
  job.tell = AsyncResource.bind((said: string, done?: number) => reportProgress(said, done));
  const ended = await doneInTime(job.work);
  job.tell = undefined;
  if (!ended) {
    const t = `still ${job.said}: ${downloading(handle)} again says how far it is`;
    return reply(t, {
      done: t,
      downloading: { said: job.said, ...(job.done !== undefined && { done: job.done }) },
    });
  }
  jobs.delete(key);
  await job.work;
  const t = `downloaded ${handle} in ${String(Math.round((Date.now() - job.started) / 1000))} s: ${making(handle)} makes one of it`;
  return reply(t, { done: t });
}

/**
 * What `manage_simulator create` makes of a system here named instead of a model: a Pixel 7 of an Android image, the
 * newest iPhone an iOS runtime runs. None where `name` names no system; one not here is downloaded first, by download.
 */
export async function madeOfSystem(ctx: ServerContext, name: string) {
  // a name that reads as a system and is not here is looked for among those to download, to say so
  const found =
    (await systemNamed(ctx, name, false)) ??
    (SYSTEM_NAME.test(name) ? await systemNamed(ctx, name, true) : undefined);
  if (!found) return undefined;
  const { maker, system, made } = found;
  const handle = handleOf(maker.kind, system);
  if (system.fetch)
    throw new ToolError(
      `${handle} is not on this Mac`,
      'NOT_FOUND',
      `${downloading(handle)} downloads it first, then create makes one of it`,
    );
  if (maker.kind === 'emulator') return makeEmulator(ctx, system.id);
  checkCreate(ctx.policy);
  // a runtime lists the models it runs newest first
  const model = system.models
    ?.map((id) => made.models.find((m) => m.id === id))
    .find((m) => m?.name.startsWith('iPhone'));
  if (!model || !maker.create)
    throw new ToolError(
      `${handle} runs no iPhone this Mac can make`,
      'UNSUPPORTED',
      'name a model instead',
    );
  const label = `${model.name} on ${system.name}`;
  reportProgress(`creating a ${label}`);
  return { maker, id: await maker.create({ name: '', model: model.id, system: system.id }), label };
}
