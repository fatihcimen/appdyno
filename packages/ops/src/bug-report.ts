import { mkdirSync, writeFileSync } from 'node:fs';
import { arch, homedir, release } from 'node:os';
import { join, resolve } from 'node:path';
import { hostName, kindOf, stateDir } from '@appdyno/core';
import { z } from 'zod';
import { activitySince, type ActivityLine } from './activity.js';
import type { ServerContext } from './context.js';
import { deviceLog } from './device-log.js';
import { checkLine, doctor } from './doctor.js';
import { redactLog } from './policy.js';
import { definePart, reply, SAVES } from './tool.js';
import { inside } from './writes.js';

const ISSUES = 'https://github.com/fatihcimen/appdyno/issues/new';
/** The calls a report holds, the newest last. */
const CALLS = 20;
/** What became of the devices, as many lines as an issue is still read with. */
const TURNS = 40;
/** Under what every browser takes in its address bar, with room to spare. */
export const MAX_LINK = 2_000;

/** A UUID, as a simulator's id, and an iPhone's UDID: whatever else names a device is taken by its serial. */
const IDS = [
  /\b[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}\b/g,
  /\b[0-9A-Fa-f]{8}-[0-9A-Fa-f]{16}\b/g,
];

/**
 * A text as a report may hold it: secrets hidden as a log's are, every device's serial and id named `<device>`, a name
 * a person gave a device `<name>`, a path under a home folder as `~`, and what a hint quotes, which may be screen text
 * or an argument, left out.
 */
export function scrub(text: string, ctx: ServerContext, serials: string[], names: string[] = []) {
  let t = redactLog(ctx.policy, text);
  for (const serial of serials.filter((x) => x.length >= 4)) t = t.split(serial).join('<device>');
  // a name as a whole word: a short one, as A1, is in other words too
  for (const name of names)
    t = t.replace(
      new RegExp(`(?<!\\w)${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\w)`, 'g'),
      '<name>',
    );
  for (const id of IDS) t = t.replace(id, '<device>');
  return t
    .split(homedir())
    .join('~')
    .replace(/\/(Users|home)\/[^/\s'"]+/g, '~')
    .replace(/"[^"\n]*"|“[^”\n]*”/g, '"…"');
}

/** A call as a report holds it: when, which tool, how long, and how it ended, by its code and hint alone. */
const callLine = (c: ActivityLine) =>
  `- ${new Date(c.at).toISOString().slice(11, 19)} ${c.tool} ${c.ms} ms: ${c.ok ? 'ok' : (c.code ?? 'failed')}${c.hint ? ` (hint: ${c.hint.slice(0, 200)})` : ''}`;

/** The device in use: its kind, model and system, where a session has it, else as the drivers list it. */
async function deviceLines(ctx: ServerContext, serial: string | undefined) {
  if (!serial) return ['- none chosen'];
  const hello = ctx.openSession?.device.hello;
  const listed = await ctx
    .devices()
    .then((all) => all.find((d) => d.serial === serial))
    .catch(() => undefined);
  const kind = listed ? kindOf(listed) : 'device';
  if (hello) return [`- ${hello.platform} ${kind}: ${hello.model}, OS ${hello.osVersion}`];
  return [`- ${kind}: ${listed?.model ?? 'not listed now'}`];
}

/** What became of the devices, each by a number and its kind: a serial is a person's, and one that left has it too. */
function turnLines(log: ReturnType<typeof deviceLog>) {
  const order = [...new Set(log.flatMap((l) => l.serial ?? []))];
  const named = (serial?: string) => {
    if (!serial) return 'this Mac';
    const name = `device ${order.indexOf(serial) + 1}`;
    if (serial.startsWith('emulator-')) return `${name} (emulator)`;
    return /^[0-9A-F]{8}(-[0-9A-F]{4}){3}-/i.test(serial) ? `${name} (simulator)` : name;
  };
  return log.map(
    ({ at, serial, said }) =>
      `- ${new Date(at).toISOString().slice(5, 19).replace('T', ' ')} ${named(serial)}: ${said}`,
  );
}

/** The report's Markdown and the title its issue would take. */
async function bugReport(ctx: ServerContext) {
  const serial = ctx.selected;
  const calls = serial ? activitySince(serial, 0).slice(-CALLS) : [];
  const failed = calls.findLast((c) => !c.ok);
  // as the hub asks it: with a device named, doctor starts its agent and reads its screen, and a report touches no device
  const checks = await doctor({ providers: ctx.providers }).catch((e: unknown) => [
    { name: 'doctor', ok: false, detail: e instanceof Error ? e.message : String(e) },
  ]);
  const listed = await ctx.devices().catch(() => []);
  const turns = deviceLog(TURNS);
  const serials = [
    ...new Set([
      ...(serial ? [serial] : []),
      ...listed.flatMap((d) => [d.serial, d.sameAs ?? '']),
      ...turns.flatMap((l) => l.serial ?? []),
    ]),
  ];
  const version = ctx.options.version ?? 'unknown';
  const title = failed
    ? `${failed.tool} answers ${failed.code ?? 'an error'}`
    : `A problem with appdyno ${version}`;
  const body = [
    '# appdyno problem report',
    '',
    `Written ${new Date().toISOString()}. Nothing was sent: read it, take out what you would not share, then paste it into the issue.`,
    '',
    '## Versions',
    `- appdyno ${version}, Node ${process.versions.node}`,
    `- host: ${hostName()} on ${arch()}, kernel ${release()}`,
    ...(ctx.openSession?.device.hello
      ? [`- agent ${ctx.openSession.device.hello.agentVersion}`]
      : []),
    '',
    '## Device',
    ...(await deviceLines(ctx, serial)),
    '',
    `## The last calls, by name: no arguments, no screen text`,
    ...(calls.length > 0 ? calls.map(callLine) : ['- none on this device']),
    '',
    '## What became of the devices',
    ...(turns.length > 0 ? turnLines(turns) : ['- no window has shown one']),
    '',
    '## appdyno doctor',
    '```',
    ...checks.map(checkLine),
    '```',
    '',
  ].join('\n');
  const names = listed.flatMap((d) => (d.name ? [d.name] : []));
  return { title: scrub(title, ctx, serials, names), body: scrub(body, ctx, serials, names) };
}

/** `record_session` `kind: bug`: a report of the versions, the device, the last calls and doctor, kept as a file. */
export function bugOps(ctx: ServerContext) {
  return [
    definePart({
      name: 'bug',
      input: z
        .object({ action: z.enum(['write']), dir: z.string().max(1_000).optional() })
        .strict(),
      output: z.object({ done: z.string(), file: z.string(), link: z.string() }),
      annotations: SAVES,
      run: async ({ dir }) => {
        const { title, body } = await bugReport(ctx);
        const to = resolve(
          (dir ? inside(ctx.policy, dir) : undefined) ?? join(stateDir(), 'bug-reports'),
        );
        mkdirSync(to, { recursive: true, mode: 0o700 });
        const file = join(to, `appdyno-bug-${new Date().toISOString().replace(/\W/g, '')}.md`);
        writeFileSync(file, body, { mode: 0o600 });
        const link = `${ISSUES}?template=bug_report.yml&title=${encodeURIComponent(title)}`;
        const done = `wrote ${file}\nnothing was sent: read it, then open ${link} and paste what you choose to share`;
        return reply(done, { done, file, link });
      },
    }),
  ];
}
