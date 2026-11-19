import {
  hostCan,
  kindOf,
  lastCallText,
  must,
  needsMac,
  osName,
  poolDevices,
  ORIENTATIONS as ROTATIONS,
  orientationOf,
  rotationOf,
  type ListedDevice,
  type Screen,
} from '@appdyno/core';
import { z } from 'zod';
import type { Answers } from './answers.js';
import type { ServerContext } from './context.js';
import { DeviceOut, DevicesOut, ActionOut, DoneOut } from './schemas.js';
import { deviceNamed } from './device-names.js';
import { isPoolName, waitingFor } from './pool.js';
import { endLocation, fixLocation, locationNow, placeOf, turning } from './settings.js';
import type { Session } from './session.js';
import { Read } from './step-schemas.js';
import { ACT, defineOp, definePart, READ, reply, ToolError } from './tool.js';

/** Shapes, a quarter turn each, in the order of a phone's own rotations, which a tablet wide as it stands has at others. */

/** The orientation the screen stands in: by its quarter turns where the device says them, else by its shape. */
async function orientationNow(s: Session) {
  const now = await s.standing();
  if (now.rotation !== undefined)
    return `orientation: ${orientationOf(now.rotation, s.device.platform, s.device.hello?.screen)}`;
  return now.w > now.h
    ? 'orientation: landscape_left or landscape_right: the screen is wide, and this device does not say which way'
    : 'orientation: portrait or upside_down: the screen is tall, and this device does not say which way';
}

/** The app's window as a turn leaves it: wide in landscape, tall else, with something on it. */
const turnedTo = (wide: boolean) => (x: Screen) =>
  !!x.window && x.window.w > x.window.h === wide && x.list.length > 0;

/** Who holds a device, as list_devices gives it: its last call where it keeps one. */
const holderOf = (h: NonNullable<ReturnType<ServerContext['heldBy']>>) => ({
  pid: h.pid,
  tool: h.tool,
  since: h.since,
  ...(h.lastCall && { lastCall: h.lastCall }),
});

export function deviceOps(ctx: ServerContext, { info, changing, afterChange }: Answers) {
  return [
    definePart({
      name: 'list_devices',
      input: z.object({}).strict(),
      output: DevicesOut,
      annotations: READ,
      run: async () => {
        const pool = new Map(poolDevices().map((d) => [d.serial, d.platform]));
        const row = async (d: ListedDevice) => {
          const h = ctx.heldBy(d.serial);
          const pooled = pool.get(d.serial);
          const allowed = ctx.allowed(d.serial);
          // a block is read on the device itself, and a device this server may not drive is asked nothing
          const blocked = allowed ? await ctx.blockOf(d) : undefined;
          const selected = d.serial === ctx.selection;
          const held = ctx.holdings.held(d.serial);
          return {
            ...d,
            kind: kindOf(d),
            allowed,
            selected,
            ...(held && !selected && { held: true }),
            ...(held?.as && { as: held.as }),
            ...(h && { heldBy: holderOf(h) }),
            ...(pooled && { pool: { waiting: waitingFor(pooled) } }),
            ...(blocked && { blocked }),
          };
        };
        // each driver's blocks are read once that driver has listed, not once the slowest has
        const devices = (
          await Promise.all(ctx.providers.map(async (p) => Promise.all((await p.list()).map(row))))
        ).flat();
        const lines =
          devices.length > 0
            ? devices.map(
                (d) =>
                  `${d.serial} ${d.state} ${d.model ?? ''} (${d.kind}${d.pool ? `, pool${d.pool.waiting ? `, ${d.pool.waiting} waiting` : ''}` : ''})${d.allowed ? '' : ' (not allowed on this server)'}${d.selected ? ' ← selected' : d.held ? ' ← held' : ''}${d.as ? ` as ${d.as}` : ''}${d.heldBy ? ` (held by pid ${d.heldBy.pid}, ${d.heldBy.tool}, since ${d.heldBy.since}${lastCallText(d.heldBy)})` : ''}${d.blocked ? `: ${d.blocked.title}. ${d.blocked.fix}` : ''}`,
              )
            : [
                hostCan('iOS')
                  ? 'no device connected, and no simulator booted'
                  : 'no device connected',
              ];
        // elsewhere than a Mac no iOS device is listed, and the answer says why, once
        const elsewhere = hostCan('iOS') ? [] : [needsMac('iOS')];
        return reply([...lines, ...elsewhere].join('\n'), { devices });
      },
    }),
    defineOp({
      name: 'use_device',
      title: 'Use device',
      description:
        "Select the device later calls drive, by a serial list_devices gives, or pool:ios or pool:android: a free pool device, waited for; app: the app id under test. Not needed with one device connected. as: a name to hold it by, beside the selected one (up to 4), for a tool's device. A device another process holds is refused, naming it; share: true drives it anyway. Returns what is selected.",
      input: z
        .object({
          device: z.string().max(64),
          as: z
            .string()
            .regex(/^[A-Za-z][\w.-]{0,31}$/, {
              error: 'a short name: a letter, then letters, digits, ., - or _',
            })
            .optional(),
          app: z.string().max(200).optional(),
          share: z.boolean().optional(),
        })
        .strict(),
      output: DeviceOut,
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
      run: async ({ device, as, app, share }) => {
        const asked =
          ctx.holdings.heldSerial(device) ??
          (isPoolName(device) ? device : await deviceNamed(ctx, device));
        ctx.holdings.roomFor(asked, as);
        const s = as ? await ctx.hold(as, asked, app, share) : await ctx.use(asked, app, share);
        const serial = s.device.serial;
        const selected = serial === ctx.selection;
        const left = ctx.leftovers.get(serial);
        const queuedMs = ctx.queued.get(serial);
        const note = left
          ? [
              ...(left.restored.length > 0
                ? [`; restored what an ended session left changed: ${left.restored.join(', ')}`]
                : []),
              ...left.failed.map((f) => `; could not restore ${f}`),
            ].join('')
          : '';
        // a device already open may have turned since its hello, and one that lost its agent says it again on this way
        const now = await s.device.screenNow?.().catch(() => undefined);
        const h = must(s.device.hello, "the agent's hello");
        const screen = now ?? h.screen;
        return reply(
          `${selected ? 'selected' : 'held'} ${serial === device ? device : `${device} (${serial})`}${as ? ` as ${as}` : ''}: ${h.model}, ${osName(s.device.platform, h.osVersion)}, screen ${screen.w}x${screen.h}` +
            `${s.device.lastStartWasCold ? ' (agent started)' : ''}${s.appId ? `; app ${s.appId}` : ''}${queuedMs && queuedMs >= 1_000 ? `; waited ${Math.round(queuedMs / 1_000)} s in line` : ''}${note}`,
          {
            ...info(s),
            screen,
            agentStarted: s.device.lastStartWasCold,
            ...(s.appId && { app: s.appId }),
            ...(queuedMs !== undefined && { queuedMs }),
            ...(as && { as, selected }),
          },
        );
      },
    }),
    definePart({
      name: 'device_info',
      input: z.object({}).strict(),
      output: DeviceOut,
      annotations: READ,
      run: async () => {
        const s = await ctx.session();
        const h = must(s.device.hello, "the agent's hello");
        const screen = await s.standing();
        const fg = await s.device.foreground();
        return reply(
          [
            `${s.device.serial}: ${h.model}, ${osName(s.device.platform, h.osVersion)}${h.sdk !== undefined ? ` (SDK ${h.sdk})` : ''}`,
            `screen ${screen.w}x${screen.h}, density ${screen.density}${screen.rotation === undefined ? '' : `, rotation ${screen.rotation}`}`,
            `agent ${h.agentVersion}, protocol ${h.protocol.major}`,
            `foreground: ${fg ?? 'unknown'}`,
          ].join('\n'),
          { ...info(s), screen, ...(fg && { foreground: fg }) },
        );
      },
    }),
    definePart({
      name: 'set_orientation',
      input: z.object({ orientation: z.enum(ROTATIONS).optional(), read: Read }).strict(),
      output: ActionOut,
      annotations: ACT,
      run: async ({ orientation, read }) => {
        const s = await ctx.session();
        if (orientation === undefined) {
          const done = await orientationNow(s);
          return reply(done, { done, screen: 'none' as const, warnings: [] });
        }
        const named = ROTATIONS.indexOf(orientation);
        const rotation = rotationOf(orientation, s.device.platform, s.device.hello?.screen);
        const wide = named % 2 === 1;
        // a window of that shape already, as upside down, has no turn to wait for
        const before =
          s.fresh ??
          (await s.device.tree().then(
            (t) => s.screenOf(t),
            () => undefined,
          ));
        const was = before?.window;
        const turned = await changing(s, () =>
          turning(s, (kept) => s.device.setOrientation(rotation, kept)),
        );
        const otherwise = `the window stayed ${wide ? 'tall' : 'wide'}: the app may keep to one orientation`;
        // the turn is of what is in front, as a home screen: the app, back in front, was seen to take its own
        const front = before?.foreground;
        const by =
          s.appId && front && front !== s.appId
            ? `, while ${front} is in front: ${s.appId} may come back turned its own way`
            : '';
        return afterChange(
          s,
          turned.was,
          `orientation: ${orientation}${by}`,
          read,
          undefined,
          was && was.w > was.h === wide ? undefined : { met: turnedTo(wide), otherwise },
        );
      },
    }),
    definePart({
      name: 'set_location',
      input: z
        .object({
          lat: z.number().min(-90).max(90).optional(),
          lon: z.number().min(-180).max(180).optional(),
          clear: z.boolean().optional(),
        })
        .strict(),
      output: DoneOut,
      annotations: ACT,
      run: async ({ lat, lon, clear }) => {
        const s = await ctx.session();
        if (!clear && lat === undefined && lon === undefined) {
          const done = locationNow(s);
          return reply(done, { done });
        }
        if (clear) {
          await endLocation(s);
          return reply('the location is the real one', { done: 'the location is the real one' });
        }
        if (lat === undefined || lon === undefined)
          throw new ToolError('give lat and lon, or clear: true', 'INVALID_ARGUMENT');
        // written down as a condition: it ends with the session, and at restore
        await fixLocation(s, lat, lon);
        const done = `location: ${placeOf(lat, lon)}`;
        return reply(done, { done });
      },
    }),
  ];
}
