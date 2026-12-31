import {
  hostCan,
  kindOf,
  lastCallText,
  listAll,
  must,
  needsMac,
  noneListed,
  osName,
  poolDevices,
  LYING,
  ORIENTATIONS as ROTATIONS,
  orientationOf,
  rotationOf,
  type ListedDevice,
  type Screen,
  asArgs,
} from '@appdyno/core';
import { z } from 'zod';
import type { Answers } from './answers.js';
import { listOffered, NO_SESSION } from './cloud.js';
import { passcodeMark } from './passcode.js';
import type { Policy } from './policy.js';
import type { ServerContext } from './context.js';
import { DeviceOut, DevicesOut, ActionOut, DoneOut } from './schemas.js';
import { waitingFor } from './pool.js';
import { playRoute, readRoute } from './route.js';
import { endLocation, fixLocation, locationNow, placeOf } from './location-fixed.js';
import { readCondition, setCondition, turning } from './conditions-change.js';
import type { Session } from './session.js';
import { Read } from './step-schemas.js';
import { ACT, defineOp, definePart, READ, refused, reply, ToolError } from './tool.js';

/** Shapes, a quarter turn each, in the order of a phone's own rotations, which a tablet wide as it stands has at others. */

/** The orientation the screen stands in: by its quarter turns where the device says them, else by its shape. */
async function orientationNow(s: Session) {
  const now = await s.standing();
  // a device that says it lies flat, as a simulator does, where its screen does not show it
  const flat = await readCondition(s, 'orientation').catch(() => '');
  const lying = LYING.find((f) => f === flat);
  const stands =
    now.rotation === undefined
      ? now.w > now.h
        ? 'wide'
        : 'tall'
      : orientationOf(now.rotation, s.device.platform, s.device.hello?.screen);
  if (lying) return `orientation: ${lying}, the screen ${stands}`;
  if (now.rotation !== undefined)
    return `orientation: ${orientationOf(now.rotation, s.device.platform, s.device.hello?.screen)}`;
  return now.w > now.h
    ? 'orientation: landscape_left or landscape_right: the screen is wide, and this device does not say which way'
    : 'orientation: portrait or upside_down: the screen is tall, and this device does not say which way';
}

/** A real phone may take a turn and keep an app that turns upright: an iPhone19,4 folded shut did, its lock off. */
const KEPT_UPRIGHT =
  ', or the phone keeps it upright though it took the turn, as an iPhone folded shut did on its cover screen';

/** The app's window as a turn leaves it: wide in landscape, tall else, with something on it. */
const turnedTo = (wide: boolean) => (x: Screen) =>
  !!x.window && x.window.w > x.window.h === wide && x.list.length > 0;

/** Who holds a device, as list_devices gives it: its last call where it keeps one. None where nobody does. */
const holderOf = (h: ReturnType<ServerContext['heldBy']>) =>
  h && {
    heldBy: {
      pid: h.pid,
      tool: h.tool,
      since: h.since,
      ...(h.lastCall && { lastCall: h.lastCall }),
    },
  };

/** Lays a device flat, written down first as a turn is and put back as one, its screen left as it stood. */
async function lieFlat(s: Session, flat: (typeof LYING)[number]) {
  const { also, now } = await setCondition(s, 'orientation', flat);
  s.acted();
  const done = [`orientation: ${now}, the screen as it stood`, also].filter(Boolean).join('; ');
  return reply(done, { done, screen: 'none' as const, warnings: [] });
}

/** An answer that is what was done. */
const said = (done: string) => reply(done, { done });

/** A device's lines, then a phone's own readiness as doctor reads it: one that cannot be read leaves it out. */
async function withReadiness(s: Session, lines: string[]) {
  const ready = (await s.device.readiness?.().catch(() => undefined)) ?? [];
  return [
    ...lines,
    ...ready.map((c) => `${c.name}: ${c.detail}${c.fix ? ` (fix: ${c.fix})` : ''}`),
  ].join('\n');
}

/**
 * A route's first point fixed now, as any place is, and the rest played at their times while this process lives: a
 * command line's ends with its command, so it fixes the first point alone and says so.
 */
async function fixRoute(s: Session, policy: Policy, file: string) {
  const { name, points, timed } = readRoute(policy, file);
  const [first] = points;
  const last = points.at(-1);
  if (!first || !last) throw new ToolError(`${file}: no point`, 'INVALID_ARGUMENT');
  const route = `route ${name}, ${points.length} points`;
  const alone = `${placeOf(first.lat, first.lon)}, the first point of ${route}`;
  await fixLocation(s, first.lat, first.lon, s.owner ? route : alone);
  const from = `from ${placeOf(first.lat, first.lon)}`;
  if (!s.owner)
    return `location: ${alone}: a command line ends with its command, so it plays no route; a server, a flow or a library does`;
  playRoute(s, points, (p, still) =>
    s.conditions.run(async () => {
      if (still()) await s.device.setLocation(p.lat, p.lon);
    }),
  );
  const pace = timed ? '' : ', a point a second, as the file gives no times';
  return `location: ${route} over ${Math.round(last.at / 1000)} s${pace}, ${from} to ${placeOf(last.lat, last.lon)}; it stops at none, restore or the session's end`;
}

/** A location with one of its two numbers. */
const halfPlace = () =>
  new ToolError(`give lat and lon, or ${asArgs({ clear: true })}`, 'INVALID_ARGUMENT');

/** A line for each device this server may drive, and how many more there are. */
function listedLines(devices: z.infer<typeof DevicesOut>['devices'], notAllowed: number) {
  const lines = devices.map(
    (d) =>
      `${d.serial} ${d.state} ${d.model ?? ''} (${d.kind}${d.port ? ` on ${d.port}` : ''}${d.drive ? `, drive: ${d.drive}` : ''}${d.pool ? `, pool${d.pool.waiting ? `, ${d.pool.waiting} waiting` : ''}` : ''})${d.selected ? ' ← selected' : d.held ? ' ← held' : ''}${d.as ? ` as ${d.as}` : ''}${d.heldBy ? ` (held by pid ${d.heldBy.pid}, ${d.heldBy.tool}, since ${d.heldBy.since}${lastCallText(d.heldBy)})` : ''}${d.passcode ? ', passcode saved' : ''}${d.blocked ? `: ${d.blocked.title}. ${d.blocked.fix}` : ''}`,
  );
  if (notAllowed > 0)
    return [
      ...(lines.length ? lines : ['no device this server may drive is connected']),
      `${notAllowed} more, not allowed on this server`,
    ];
  if (lines.length) return lines;
  return [hostCan('iOS') ? 'no device connected, and no simulator booted' : 'no device connected'];
}

export function deviceOps(ctx: ServerContext, { info, changing, afterChange }: Answers) {
  return [
    definePart({
      name: 'list_devices',
      input: z.object({ cloud: z.string().max(100).optional() }).strict(),
      output: DevicesOut,
      annotations: READ,
      run: async ({ cloud }) => {
        if (cloud !== undefined) return listOffered(ctx, cloud);
        const pool = new Map(poolDevices().map((d) => [d.serial, d.platform]));
        const row = async (d: ListedDevice) => {
          const pooled = pool.get(d.serial);
          const allowed = ctx.allowed(d.serial);
          // a block is read on the device itself, and a device this server may not drive is asked nothing
          const blocked = allowed ? await ctx.blockOf(d) : undefined;
          const selected = d.serial === ctx.selection;
          const held = ctx.holdings.held(d.serial);
          // a person's name for it is in its model already, which says it once
          const { name: _, ...listed } = d;
          return {
            ...listed,
            kind: kindOf(d),
            allowed,
            selected,
            ...(held && !selected && { held: true }),
            ...(held?.as && { as: held.as }),
            ...holderOf(ctx.heldBy(d.serial)),
            ...(pooled && { pool: { waiting: waitingFor(pooled) } }),
            ...(blocked && { blocked }),
            ...(allowed && (await passcodeMark(ctx.providers, d.serial))),
          };
        };
        // each driver's blocks are read once that driver has listed, not once the slowest has
        const { listed, failed } = await listAll(ctx.providers, row).catch(refused);
        if (!listed.length && failed.length) return refused(noneListed(failed));
        // a shared Mac's other devices are other people's: that there are some is all a call here needs
        const devices = listed.filter((d) => d.allowed);
        const notAllowed = listed.length - devices.length;
        const lines = listedLines(devices, notAllowed);
        // elsewhere than a Mac no iOS device is listed, and the answer says why, once
        const elsewhere = hostCan('iOS') ? [] : [needsMac('iOS')];
        const unread = failed.map((f) => `${f.message}${f.hint ? ` (fix: ${f.hint})` : ''}`);
        return reply([...lines, ...unread, ...elsewhere].join('\n'), {
          devices,
          ...(notAllowed > 0 && { notAllowed }),
        });
      },
    }),
    defineOp({
      name: 'use_device',
      title: 'Use device',
      description:
        "Select the device later calls drive, and the app under test; with one connected no call is needed. as names a second to hold beside it, for any tool's device. Serials: list_devices. One another process holds is refused unless share. Returns its model, OS and screen.",
      words: {
        device: 'a serial, or pool:ios or pool:android: a free pool device, waited for',
        as: 'a name to hold it by, beside the selected one: a letter first',
        app: 'the app under test, for later calls that name none',
        share: 'drive it though another process holds it',
      },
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
        const asked = await ctx.holdings.asked(device, as);
        const s = as ? await ctx.hold(as, asked, app, share) : await ctx.use(asked, app, share);
        const serial = s.device.serial;
        const selected = serial === ctx.selection;
        // what the session's start put back is said once, in the answer of the call that started it
        const queuedMs = ctx.queued.get(serial);
        // a device already open may have turned since its hello, and one that lost its agent says it again on this way
        const now = await s.device.screenNow?.().catch(() => undefined);
        const h = must(s.device.hello, "the agent's hello");
        const screen = now ?? h.screen;
        return reply(
          `${selected ? 'selected' : 'held'} ${serial === device ? device : `${device} (${serial})`}${as ? ` as ${as}` : ''}: ${h.model}, ${osName(s.device.platform, h.osVersion)}, ${s.device.cloud && !s.device.agentUp ? NO_SESSION : `screen ${screen.w}x${screen.h}`}` +
            `${s.device.lastStartWasCold ? ' (agent started)' : ''}${s.meantApp ? `; app ${s.meantApp}` : ''}${queuedMs && queuedMs >= 1_000 ? `; waited ${Math.round(queuedMs / 1_000)} s in line` : ''}`,
          {
            ...info(s),
            screen,
            agentStarted: s.device.lastStartWasCold,
            ...(s.meantApp && { app: s.meantApp }),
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
          await withReadiness(s, [
            `${s.device.serial}: ${h.model}, ${osName(s.device.platform, h.osVersion)}${h.sdk !== undefined ? ` (SDK ${h.sdk})` : ''}`,
            `screen ${screen.w}x${screen.h}, density ${screen.density}${screen.rotation === undefined ? '' : `, rotation ${screen.rotation}`}`,
            `agent ${h.agentVersion}, protocol ${h.protocol.major}`,
            `foreground: ${fg ?? 'unknown'}`,
          ]),
          { ...info(s), screen, ...(fg && { foreground: fg }) },
        );
      },
    }),
    definePart({
      name: 'set_orientation',
      input: z
        .object({ orientation: z.enum([...ROTATIONS, ...LYING]).optional(), read: Read })
        .strict(),
      output: ActionOut,
      annotations: ACT,
      run: async ({ orientation, read }) => {
        const s = await ctx.session();
        if (orientation === undefined) {
          const done = await orientationNow(s);
          return reply(done, { done, screen: 'none' as const, warnings: [] });
        }
        if (orientation === 'face_up' || orientation === 'face_down')
          return lieFlat(s, orientation);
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
        const otherwise = `the window stayed ${wide ? 'tall' : 'wide'}: the app may keep to one orientation${wide && !s.device.virtual ? KEPT_UPRIGHT : ''}`;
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
          route: z.string().max(1_000).optional(),
        })
        .strict(),
      output: DoneOut,
      annotations: ACT,
      run: async ({ lat, lon, clear, route }) => {
        const s = await ctx.session();
        if (route !== undefined) return said(await fixRoute(s, ctx.policy, route));
        if (!clear && lat === undefined && lon === undefined) return said(locationNow(s));
        if (clear) {
          await endLocation(s);
          return said('the location is the real one');
        }
        if (lat === undefined || lon === undefined) throw halfPlace();
        // written down as a condition: it ends with the session, and at restore
        await fixLocation(s, lat, lon);
        return said(`location: ${placeOf(lat, lon)}`);
      },
    }),
  ];
}
