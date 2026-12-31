import { statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  hostCan,
  needsMac,
  onLine,
  poolDevices,
  quoted,
  readState,
  reportProgress,
  stateDir,
  updateState,
  type VirtualDevices,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { z } from 'zod';
import type { Answers } from './answers.js';
import { resetPermission } from './app-answers.js';
import { installApp } from './app-install.js';
import { approve, approveBuild } from './approval.js';
import { clipboardOp } from './clipboard.js';
import { keepProject } from './builds-found.js';
import { makeEmulator } from './emulator-create.js';
import { heldText, holder } from './claims.js';
import { billed, giveBack } from './cloud.js';
import type { ServerContext } from './context.js';
import { refuseOwnInside } from './data-inside.js';
import { checkVirtual, namedVirtual, RanAs, ranAsFile, virtuals } from './device-names.js';
import { emptyFolder, refusePulled } from './pulled.js';
import { pastPerson } from './mirror/takeover.js';
import { appFor, appForGood, laterCalls } from './app-meant.js';
import { byPerson, checkCreate, checkEnv, checkLocked, type Policy } from './policy.js';
import { AppOut, VirtualOut } from './schemas.js';
import type { Session } from './session.js';
import { App, Read } from './step-schemas.js';
import { downloadSystem, listSystems, madeOfSystem } from './systems.js';
import { defineOp, definePart, DESTRUCTIVE, reply, ToolError } from './tool.js';
import { inside, readInside } from './writes.js';

/** A folder whose files go to an app, where a tool reads (`readInside`): none other of this Mac goes to a device. */
function dataFolder(policy: Policy, path: string | undefined) {
  if (!path) throw new ToolError('push needs path', 'INVALID_ARGUMENT');
  const from = readInside(policy, path);
  if (!statSync(from).isDirectory())
    throw new ToolError(`${resolve(path)} is not a folder`, 'INVALID_ARGUMENT');
  return from;
}

const Started = z.array(z.string());
const startedFile = () => join(stateDir(), 'started.json');
function appOp(ctx: ServerContext, { changing, afterChange }: Answers) {
  const { policy } = ctx;
  const appOf = (s: Session, app?: string) => appFor(policy, s, app);
  return definePart({
    name: 'app',
    input: z
      .object({
        action: z.enum([
          'list',
          'state',
          'install',
          'uninstall',
          'clear',
          'grant',
          'revoke',
          'reset_permission',
          'run_job',
          'download_data',
          'replace_data',
          'build_and_run',
        ]),
        app: App,
        path: z.string().max(1_000).optional(),
        files: z.array(z.string().max(1_000)).min(1).max(50).optional(),
        fresh: z.boolean().optional(),
        service: z.string().max(80).optional(),
        scheme: z.string().max(200).optional(),
        configuration: z.string().max(100).optional(),
        args: z.array(z.string().max(500)).max(50).optional(),
        env: z.record(z.string(), z.string().max(1_000)).optional(),
        all: z.boolean().default(false),
        read: Read,
      })
      .strict(),
    output: AppOut,
    annotations: DESTRUCTIVE,
    run: async ({
      action,
      app,
      path,
      files,
      fresh,
      service,
      scheme,
      configuration,
      args,
      env,
      all,
      read,
    }) => {
      const s = await ctx.session();
      const { apps } = s.device;
      const done = (t: string, extra: Record<string, unknown> = {}) =>
        reply(t, { done: t, ...extra });
      switch (action) {
        case 'list': {
          const list = await apps.listApps(all);
          const left = !all && apps.notListed ? [apps.notListed] : [];
          return done(
            [
              list
                .map(
                  (a) =>
                    `${a.id}${a.name ? ` ${quoted(a.name)}` : ''}${a.version ? ` ${onLine(a.version)}` : ''}`,
                )
                .join('\n') || 'no apps',
              ...left,
            ].join('\n'),
            { apps: list },
          );
        }
        case 'state': {
          const pkg = await appOf(s, app);
          const state =
            (await s.device.foreground().catch(() => undefined)) === pkg
              ? 'foreground'
              : await apps.appState(pkg);
          return done(`${pkg}: ${state}`, { state });
        }
        case 'install':
          return billed(
            s,
            await installApp(policy, s, { path, files, fresh }, (pkg) =>
              laterCalls(ctx, s, pkg, 'installed'),
            ),
          );
        case 'build_and_run': {
          if (!path) throw new ToolError('build_and_run needs path', 'INVALID_ARGUMENT');
          // an Xcode project builds for an iOS device alone
          if (!hostCan('iOS') && /\.(xcodeproj|xcworkspace)\/?$/.test(path))
            throw new ToolError(needsMac('iOS'), 'UNSUPPORTED');
          checkLocked(policy, 'manage_app build_and_run');
          checkEnv(policy, env);
          // a project's build runs its own scripts, and what it installs is not known before
          if (policy.apps.length > 0)
            throw new ToolError(
              'build_and_run is off while this server has an app allowlist',
              'POLICY_DENIED',
              byPerson('by starting it without --allow-apps'),
            );
          const project = inside(policy, path, true);
          refusePulled(project, 'appdyno builds nothing of it');
          await approveBuild(policy, s, project);
          // what it builds is offered again by an install with no path
          keepProject(project);
          reportProgress(`building ${project}`);
          const pkg = await apps.buildAndInstall({
            project,
            ...(scheme && { scheme }),
            ...(configuration && { configuration }),
          });
          reportProgress(`launching ${pkg}`);
          const { was } = await changing(s, () =>
            apps.launchWith(pkg, { ...(args && { args }), ...(env && { env }) }),
          );
          const said = `built and launched ${pkg}${laterCalls(ctx, s, pkg, 'launched')}`;
          return afterChange(s, was, said, read, pkg);
        }
        case 'grant':
        case 'revoke': {
          const pkg = await appOf(s, app);
          if (!service) throw new ToolError(`${action} needs service`, 'INVALID_ARGUMENT');
          let cost: (() => void) | undefined;
          if (action === 'revoke' || apps.grantResets)
            cost = await approve(policy, s, `manage_app ${action}`, pkg, service);
          const said = await apps.permission(pkg, action === 'grant', service);
          cost?.();
          return done(
            said ?? `${action === 'grant' ? 'granted' : 'revoked'} ${service} for ${pkg}`,
          );
        }
        case 'reset_permission':
          return done(await resetPermission(policy, s, await appOf(s, app), service));
        case 'run_job': {
          const pkg = await appOf(s, app);
          if (!apps.runJobs)
            throw new ToolError(
              "run_job is Android's: this device has no job scheduler to run an app's jobs",
              'UNSUPPORTED',
            );
          s.acted();
          return done(await apps.runJobs(pkg, service));
        }
        case 'download_data': {
          const pkg = await appOf(s, app);
          const to = emptyFolder(policy, path);
          reportProgress(`copying the data of ${pkg}`);
          await apps.downloadData(pkg, to);
          refuseOwnInside(pkg, to);
          return done(`the data of ${pkg} is in ${to}`);
        }
        case 'replace_data': {
          const pkg = await appForGood(policy, s, app, action);
          const from = dataFolder(policy, path);
          const cost = await approve(policy, s, 'transfer_files push', pkg);
          reportProgress(`replacing the data of ${pkg}`);
          await apps.replaceData(pkg, from);
          cost();
          s.acted();
          s.forgetProcess(pkg);
          return done(`the data of ${pkg} is now what ${from} holds`);
        }
        case 'uninstall':
        case 'clear': {
          const pkg = await appForGood(policy, s, app, action);
          const cost = await approve(policy, s, `manage_app ${action}`, pkg);
          await (action === 'clear' ? apps.clearData(pkg) : apps.uninstall(pkg));
          cost();
          if (action === 'uninstall') s.gone(pkg);
          s.acted();
          s.forgetProcess(pkg);
          return done(`${action === 'clear' ? 'cleared the data of' : 'uninstalled'} ${pkg}`);
        }
      }
    },
  });
}

/** Each virtual device, those of appdyno's pool after a person's own and apart: the pool's commands manage them. */
async function listVirtual(ctx: ServerContext, mine: string[]) {
  const pool = new Set(poolDevices().map((d) => d.serial));
  const all = (await virtuals(ctx)).map(({ d }) => ({
    ...d,
    startedHere: mine.includes(d.id),
    ...(pool.has(d.serial ?? d.id) && { pool: true }),
  }));
  const devices = [...all.filter((d) => !d.pool), ...all.filter((d) => d.pool)];
  const line = (d: (typeof all)[number]) =>
    `${d.id} "${d.name}" ${d.state}${d.serial && d.serial !== d.id ? ` as ${d.serial}` : ''}${d.startedHere ? ' (started by this tool)' : ''}`;
  const pooled = devices.filter((d) => d.pool).map(line);
  const t =
    [
      ...devices.filter((d) => !d.pool).map(line),
      ...(pooled.length > 0 ? ["appdyno's pool, for lanes (appdyno pool status):", ...pooled] : []),
    ].join('\n') || 'none can be started';
  return reply(t, { done: t, devices });
}

async function createVirtual(ctx: ServerContext, device: string | undefined) {
  if (!device)
    throw new ToolError('create needs name: an iOS model, or android', 'INVALID_ARGUMENT');
  const made = /^android$/i.test(device)
    ? await makeEmulator(ctx)
    : await madeOfSystem(ctx, device);
  if (made) return startMade(ctx, made.maker, made.id, made.label);
  const maker = ctx.providers.find((p) => p.virtual?.kind === 'simulator')?.virtual;
  if (!maker?.create)
    throw new ToolError(
      hostCan('iOS') ? 'this Mac has no driver that creates a simulator' : needsMac('iOS'),
      'UNSUPPORTED',
      'name: android makes an Android emulator',
    );
  checkCreate(ctx.policy);
  reportProgress(`creating a ${device}`);
  return startMade(
    ctx,
    maker,
    await maker.create({ name: device, model: device, system: '' }),
    device,
  );
}

/** One just made, booted and selected; one that does not start says how a person removes it. */
async function startMade(ctx: ServerContext, maker: VirtualDevices, id: string, device: string) {
  const removal = maker.removedBy ? `: ${maker.removedBy(id)} removes it` : '';
  try {
    reportProgress(`starting ${device}`);
    const serial = await maker.boot(id);
    // an emulator is listed by its serial once it runs
    updateState(startedFile(), Started, (ids = []) => [...ids, ...new Set([id, serial])]);
    await ctx.use(serial);
    const t = `a new ${device} is up and selected as ${serial}${removal}`;
    return reply(t, { done: t, serial });
  } catch (e) {
    // nothing here deletes a simulator: what failed says how a person removes the one it made
    throw new ToolError(
      `the new ${device} ${id} did not start: ${e instanceof Error ? e.message : String(e)}`,
      e instanceof ToolError || e instanceof DeviceError ? e.code : 'INTERNAL',
      `it stays on this Mac${removal}`,
    );
  }
}

async function bootVirtual(ctx: ServerContext, device: string | undefined) {
  if (!device)
    throw new ToolError('boot needs name: its id or name (action list)', 'INVALID_ARGUMENT');
  const x = await namedVirtual(ctx, device);
  const { d, on } = x;
  checkVirtual(ctx, x);
  reportProgress(`starting ${d.name}`);
  const wasStopped = d.state === 'stopped';
  const serial = await on.boot(d.id, x.ranAs);
  // an emulator is listed by its serial once it runs
  if (wasStopped) updateState(startedFile(), Started, (ids = []) => [...ids, d.id, serial]);
  const t = `${d.name} is up as ${serial}`;
  return reply(t, { done: t, serial });
}

async function shutDownVirtual(ctx: ServerContext, device: string | undefined, mine: string[]) {
  const targets = device
    ? [await namedVirtual(ctx, device)]
    : (await virtuals(ctx)).filter((x) => mine.includes(x.d.id) && x.d.state === 'running');
  if (targets.length === 0) {
    const t = 'none to shut down: this tool started none that still runs';
    return reply(t, { done: t });
  }
  // what a boot would refuse is refused here, all of it before any goes off: none is left off that cannot come back
  for (const x of targets) {
    const { d } = x;
    checkVirtual(ctx, x);
    if (d.bootable === false)
      throw new ToolError(
        `${d.id} runs ${d.name}, which this Mac's emulator does not list, so boot could not start it again: it stays on`,
        'NOT_FOUND',
        'start the server with ANDROID_HOME and ANDROID_AVD_HOME naming the SDK and AVD folder it runs from',
      );
    const h = holder(d.serial ?? d.id);
    if (h && h.pid !== process.pid) throw new ToolError(heldText(d.id, h), 'DEVICE_CLAIMED');
  }
  updateState(ranAsFile(), RanAs, (was = {}) => ({
    ...was,
    ...Object.fromEntries(targets.flatMap(({ d }) => (d.serial ? [[d.name, d.serial]] : []))),
  }));
  // the selected device's session and its apps' state go with it: said before, as the description says it to the model
  const selected = targets
    .filter(({ d }) => (d.serial ?? d.id) === ctx.selected)
    .map(({ d }) => d.name);
  // none of them goes from under a person who took it over
  for (const { d } of targets) await pastPerson(ctx, d.serial ?? d.id);
  const restored: string[] = [];
  const failed: string[] = [];
  for (const { d, on } of targets) {
    const loses = selected.includes(d.name)
      ? ': the session on it ends, and what its apps hold'
      : '';
    reportProgress(`shutting down ${d.name}${loses}`);
    const back = await ctx.forget(d.serial ?? d.id);
    restored.push(...(back?.restored ?? []));
    failed.push(...(back?.failed ?? []));
    await on.shutdown(d.id);
  }
  updateState(startedFile(), Started, (ids = []) =>
    ids.filter((id) => !targets.some((x) => x.d.id === id || x.d.name === id)),
  );
  const lost = selected.join(', ');
  const t = [
    `shut down ${targets.map((x) => x.d.name).join(', ')}${lost && `: the session on ${lost} ended, and what its apps held with it`}`,
    ...(restored.length > 0
      ? [`what the session changed went back first: ${restored.join('; ')}`]
      : []),
    ...(failed.length > 0 ? [`could not put back ${failed.join('; ')}`] : []),
  ].join('; ');
  return reply(t, { done: t });
}

function simulatorOp(ctx: ServerContext) {
  return defineOp({
    name: 'manage_simulator',
    title: 'Simulators and emulators',
    description:
      'Boot, shut down, create or download simulators and Android emulators, only when asked to. What runs: list_devices; to drive one: use_device. None is deleted, apps and data stay. A download is gigabytes. Returns the list or the serial.',
    words: {
      action:
        'systems: iOS runtimes and Android images, here and to download, with sizes; download again: progress; shutdown with no name: all this tool started',
      name: 'boot, shutdown: from list; create: an iOS model, android or a system; download: a system',
      device: 'an older word for name',
    },
    input: z
      .object({
        action: z.enum(['list', 'boot', 'create', 'shutdown', 'systems', 'download']),
        name: z.string().max(100).optional(),
        // what 1.4 took beside name and never acted on: taken as name, so a shutdown with it stops that one alone
        device: z.string().max(64).optional(),
      })
      .strict(),
    output: VirtualOut,
    annotations: DESTRUCTIVE,
    run: async ({ action, name, device: given }) => {
      if (name !== undefined && given !== undefined && name !== given)
        throw new ToolError(
          `name ${name} and device ${given} are two devices`,
          'INVALID_ARGUMENT',
          'give name alone',
        );
      const device = name ?? given;
      const cloud = action === 'shutdown' && device ? await giveBack(ctx, device) : undefined;
      if (cloud) return cloud;
      const mine = readState(startedFile(), Started) ?? [];
      if (action === 'list') return listVirtual(ctx, mine);
      if (action === 'create') return createVirtual(ctx, device);
      if (action === 'boot') return bootVirtual(ctx, device);
      if (action === 'systems') return listSystems(ctx, device);
      if (action === 'download') return downloadSystem(ctx, device);
      return shutDownVirtual(ctx, device, mine);
    },
  });
}

export const controlOps = (ctx: ServerContext, answers: Answers) => [
  appOp(ctx, answers),
  simulatorOp(ctx),
  clipboardOp(ctx, answers),
];
