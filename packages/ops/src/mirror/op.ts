import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  callDeadline,
  hostCan,
  must,
  NEEDS,
  needsMac,
  pause,
  reportProgress,
  isAlive,
} from '@appdyno/core';
import { z } from 'zod';
import { servicesOf } from '../cloud.js';
import type { ServerContext } from '../context.js';
import { MirrorOut } from '../schemas.js';
import { ACT, defineOp, reply, ToolError } from '../tool.js';
import {
  bringForward,
  liveMirror,
  liveMirrors,
  mirrorLog,
  type MirrorFile,
} from '../mirror-state.js';
import { leaveToPerson } from './takeover.js';

/** A first use compiles the viewer: 25 s was measured at load 270. */
const OPEN_MS = 180_000;
/** A window ends its stream and proves it: a loaded Mac took over 10 s. */
const CLOSE_MS = 30_000;
const POLL_MS = 100;

const ago = (ms: number) => `${Math.round((Date.now() - ms) / 1000)} s ago`;

function line({ serial, pid, status: s }: MirrorFile): string {
  const words =
    s.state === 'waiting'
      ? `waiting: ${NEEDS[s.need].title}. ${NEEDS[s.need].fix}`
      : s.state === 'reconnecting'
        ? `reconnecting, try ${s.attempt}`
        : s.state;
  const touched = s.touchedAt ? `, a person touched it ${ago(s.touchedAt)}` : '';
  const note = s.note ? `; ${s.note}` : '';
  return `${serial}: ${words}${s.picture ? `, ${s.picture.w}x${s.picture.h} ${s.picture.codec}` : ''}${touched} (pid ${pid})${note}`;
}

function statsLine(f: MirrorFile): string {
  const n = f.status.stats;
  if (!n) return `${f.serial}: no numbers yet`;
  // the viewer's own numbers, read from its file: one it left out reads as it always has
  const of = (k: string) => String(n[k]);
  const none = '– (none counted)';
  const capture =
    n.captureP50 === undefined ? none : `p50 ${n.captureP50}, p95 ${of('captureP95')} ms`;
  const decode = n.decodeP95 === undefined ? none : `p95 ${n.decodeP95} ms`;
  return `${f.serial}: ${of('shown')} frames/s shown of ${of('arrived')} arrived, ${of('dropped')} dropped, ${of('mbps')} Mbit/s; capture to arrival ${capture}; decode ${decode}; ${of('source')} ${of('mode')} ${of('w')}x${of('h')}; viewer ${of('cpu')}% of a core, ${of('rssMb')} MB`;
}

const asData = (f: MirrorFile) => ({ serial: f.serial, pid: f.pid, ...f.status });

/** The parent's last word, from the file it logs to. */
function lastWord(serial: string): string {
  try {
    return readFileSync(mirrorLog(serial), 'utf8').trim().split('\n').pop() ?? '';
  } catch {
    return '';
  }
}

/** Windows this process is opening, by device, each by whether its process ended: a call made again waits for it. */
const opening = new Map<string, () => boolean>();

/**
 * A window of the device's own, as a person opens one, its input waiting for a person's click: once it is past
 * connecting, as a word told before then would reach no window. Refused where no window can start, as on a Mac with no
 * screen to open one on; `TIMEOUT` past `withinMs` or its client's time, the window going on opening, and one asked for
 * again meanwhile is waited for, not opened twice.
 */
export async function openWindow(
  ctx: ServerContext,
  serial: string,
  quality = 'auto',
  wifi = false,
  withinMs = OPEN_MS,
) {
  if (servicesOf(ctx.providers, serial))
    throw new ToolError(
      `no window opens on ${serial}: a device service sends no picture as it changes`,
      'UNSUPPORTED',
      "take_screenshot has its screen now, and the session's page at the service its video",
    );
  if (!hostCan('window')) throw new ToolError(needsMac('window'), 'UNSUPPORTED');
  const command = ctx.options.mirrorCommand;
  if (!command)
    throw new ToolError(
      'this host cannot start a window',
      'UNSUPPORTED',
      'appdyno mirror, in a terminal',
    );
  const ended = opening.get(serial) ?? started(serial, command, quality, wifi);
  reportProgress(`opening a window on ${serial}`);
  const answerBy = callDeadline();
  const end = Math.min(Date.now() + Math.min(OPEN_MS, withinMs), answerBy);
  while (Date.now() < end && !ended()) {
    const f = liveMirror(serial);
    if (f && f.status.state !== 'connecting') {
      opening.delete(serial);
      return f;
    }
    await pause(POLL_MS);
  }
  if (!ended() && Date.now() >= answerBy)
    throw new ToolError(
      `a window on ${serial} is still opening, as a first one builds its viewer`,
      'TIMEOUT',
      'show_mirror open again waits on for it, and opens no other',
    );
  throw new ToolError(
    `no window on ${serial}: ${lastWord(serial) || 'the viewer did not say why'}`,
    ended() ? 'UNSUPPORTED' : 'TIMEOUT',
    'show_mirror status says what stands in its way, and the fix',
  );
}

/** The window's process started for `serial`, kept as opening until it ends: whether it has. */
function started(serial: string, command: string[], quality: string, wifi: boolean) {
  const log = mirrorLog(serial);
  mkdirSync(dirname(log), { recursive: true, mode: 0o700 });
  const out = openSync(log, 'w', 0o600);
  const child = spawn(
    must(command[0], "the window's command"),
    [
      ...command.slice(1),
      '--device',
      serial,
      '--input-on-click',
      '--quality',
      quality,
      ...(wifi ? ['--wifi'] : []),
    ],
    { detached: true, stdio: ['ignore', out, out] },
  );
  closeSync(out);
  child.unref();
  let ended = false;
  const done = () => ended;
  const end = () => {
    ended = true;
    if (opening.get(serial) === done) opening.delete(serial);
  };
  child.on('exit', end);
  child.on('error', end);
  opening.set(serial, done);
  return done;
}

export function mirrorOps(ctx: ServerContext) {
  const open = async (quality: string, wifi: boolean) => {
    const serial = await ctx.defaultSerial();
    ctx.checkDevice(serial);
    const running = liveMirror(serial);
    if (running) {
      bringForward(running);
      return reply(`${line(running)}; brought forward`, {
        done: 'already open',
        mirrors: [asData(running)],
      });
    }
    const f = await openWindow(ctx, serial, quality, wifi);
    return reply(line(f), { done: 'open', mirrors: [asData(f)] });
  };

  const close = async () => {
    const named = await ctx.defaultSerial().catch(() => undefined);
    const open = liveMirrors().filter((m) => ctx.allowed(m.serial));
    const f = named
      ? open.find((m) => m.serial === named)
      : open.length === 1
        ? open[0]
        : undefined;
    if (!f)
      throw new ToolError(
        open.length > 0
          ? `no mirror to close here; open on ${open.map((m) => m.serial).join(', ')}`
          : 'no mirror is open',
        'NOT_FOUND',
      );
    leaveToPerson(f.serial);
    if (f.hub) {
      const t = `left open: ${f.serial} shows in the hub's window, which holds other devices too and is a person's to close`;
      return reply(t, { done: t, mirrors: [asData(f)] });
    }
    // only its own parent, as the file names it with its start time
    process.kill(f.pid, 'SIGTERM');
    const end = Date.now() + CLOSE_MS;
    while (isAlive(f) && Date.now() < end) await pause(POLL_MS);
    if (isAlive(f)) throw new ToolError(`the mirror of ${f.serial} did not end`, 'TIMEOUT');
    const t = `closed the mirror of ${f.serial}`;
    return reply(t, { done: t, mirrors: [] });
  };

  return [
    defineOp({
      name: 'show_mirror',
      title: 'Live window',
      description:
        "Open a live screen mirror window on this Mac, for your person to watch and touch. It shows you nothing: read_screen, take_screenshot; to film: record_session. It stays until close. Returns each window's state, what blocks it and the fix.",
      words: {
        action: 'close: end it; status: the windows open; stats: their true frame rates',
        quality: 'of the picture: auto, a size the device keeps up with',
      },
      input: z
        .object({
          action: z.enum(['open', 'close', 'status', 'stats']),
          quality: z.enum(['auto', 'high', 'standard']).default('auto'),
          wifi: z.boolean().default(false).describe('an iPhone paired for Wi-Fi'),
        })
        .strict(),
      output: MirrorOut,
      annotations: ACT,
      run: async ({ action, quality, wifi }) => {
        // no window opens here, so none is there to close or read
        if (!hostCan('window')) throw new ToolError(needsMac('window'), 'UNSUPPORTED');
        if (action === 'open') return open(quality, wifi);
        if (action === 'close') return close();
        const mirrors = liveMirrors().filter((f) => ctx.allowed(f.serial));
        if (mirrors.length === 0) return reply('no mirror is open', { done: 'none', mirrors: [] });
        return reply(mirrors.map(action === 'stats' ? statsLine : line).join('\n'), {
          done: `${mirrors.length} open`,
          mirrors: mirrors.map(asData),
        });
      },
    }),
  ];
}
