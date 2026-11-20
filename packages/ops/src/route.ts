import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { assertLatLon, stateDir } from '@appdyno/core';
import { fileInside } from './network-rules.js';
import type { Policy } from './policy.js';
import type { Session } from './session.js';
import { ToolError } from './tool.js';

/** A route's point, and when it comes, in ms from the first. */
export type RoutePoint = { lat: number; lon: number; at: number };

const MAX_BYTES = 5_000_000;
const MAX_POINTS = 20_000;
/** A route whose file gives no times comes a point a second. */
const NO_TIMES_MS = 1_000;

/**
 * Where a window keeps a copy of the route a person picked, for the op to read beside the server's folder: a person's
 * file may be anywhere, and a client names only paths in that folder.
 */
export const keptRouteDir = () => join(stateDir(), 'routes');

/**
 * A route a person picked in a window, copied where the op may read it for the time of `use`, which names it there.
 */
export async function withRouteKept<T>(file: string, use: (kept: string) => Promise<T>) {
  mkdirSync(keptRouteDir(), { recursive: true, mode: 0o700 });
  const dir = mkdtempSync(join(keptRouteDir(), 'picked-'));
  try {
    const kept = join(dir, basename(file));
    copyFileSync(file, kept);
    return await use(kept);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * The points of a GPX file, a track's first, else a route's, else its waypoints, each at its time from the first; with
 * no times, a point a second. What is no route, or times that go back, is refused by line.
 */
export function parseGpx(text: string, name = 'the file') {
  const refuse = (why: string) => new ToolError(`${name}: ${why}`, 'INVALID_ARGUMENT');
  // each element found once, by hand: a pattern that looks for an end a file never gives reads its rest again for each start
  const of = (tag: string) => {
    const points: { lat: number; lon: number; time: string | undefined }[] = [];
    const open = new RegExp(`<${tag}\\b`, 'g');
    while (open.test(text)) {
      const close = text.indexOf('>', open.lastIndex);
      if (close < 0) break;
      const attrs = text.slice(open.lastIndex, close);
      const end = attrs.endsWith('/') ? close : text.indexOf(`</${tag}>`, close);
      if (end < 0) break;
      const attr = (a: string) => new RegExp(`\\b${a}\\s*=\\s*["']([^"']*)["']`).exec(attrs)?.[1];
      const time = /<time>([^<]*)<\/time>/.exec(text.slice(close + 1, end))?.[1];
      points.push({ lat: Number(attr('lat')), lon: Number(attr('lon')), time });
      open.lastIndex = end;
    }
    return points;
  };
  const found = [of('trkpt'), of('rtept'), of('wpt')].find((p) => p.length > 0);
  if (!found) throw refuse('no point: a GPX file holds trkpt, rtept or wpt elements');
  if (found.length > MAX_POINTS) throw refuse(`more than ${MAX_POINTS} points`);
  const timed = found.every((p) => p.time !== undefined && !Number.isNaN(Date.parse(p.time)));
  const first = timed ? Date.parse(found[0]?.time ?? '') : 0;
  const points = found.map((p, i): RoutePoint => {
    try {
      assertLatLon(p.lat, p.lon);
    } catch {
      throw refuse(`point ${i + 1} has no lat and lon in range`);
    }
    const at = timed ? Date.parse(p.time ?? '') - first : i * NO_TIMES_MS;
    if (i > 0 && at < (timed ? Date.parse(found[i - 1]?.time ?? '') - first : 0))
      throw refuse(`point ${i + 1} comes before the one ahead of it`);
    return { lat: p.lat, lon: p.lon, at };
  });
  return { points, timed };
}

/** The route in a file the server may read: where a tool reads, or one a window kept. */
export function readRoute(policy: Policy, file: string) {
  const real = fileInside(policy, file, keptRouteDir());
  if (statSync(real).size > MAX_BYTES)
    throw new ToolError(`${file}: over ${MAX_BYTES / 1e6} MB`, 'INVALID_ARGUMENT');
  return { name: basename(real), ...parseGpx(readFileSync(real, 'utf8'), basename(real)) };
}

type Playing = {
  stopped: boolean;
  timer?: NodeJS.Timeout;
  /** The point it is at, of how many. */
  at: number;
  of: number;
  failed?: string;
};
const playing = new WeakMap<Session, Playing>();

/**
 * Plays a route on from its second point, each at its time: a point overdue, as a slow device makes one, is passed
 * over for the latest that is due. `put` sets one place; a route stopped meanwhile sets nothing more.
 */
export function playRoute(
  s: Session,
  points: RoutePoint[],
  put: (p: RoutePoint, still: () => boolean) => Promise<void>,
) {
  stopRoute(s);
  const play: Playing = { stopped: false, at: 0, of: points.length };
  playing.set(s, play);
  const began = Date.now();
  const next = () => {
    if (play.stopped) return;
    const due = points.findLastIndex((p, i) => i > play.at && p.at <= Date.now() - began);
    const ahead = points[play.at + 1];
    if (due < 0 && ahead) {
      play.timer = setTimeout(next, Math.max(0, ahead.at - (Date.now() - began))).unref();
      return;
    }
    const p = points[due];
    if (!p) return;
    play.at = due;
    put(p, () => !play.stopped).then(next, (e: unknown) => {
      play.failed = e instanceof Error ? e.message : String(e);
    });
  };
  next();
}

/** Where a route stands, for a read: the point it is at, or why it stopped. */
export function routeNow(s: Session) {
  const play = playing.get(s);
  if (!play) return undefined;
  const at = `point ${play.at + 1} of ${play.of}`;
  return play.failed ? `stopped at ${at}: ${play.failed}` : `at ${at}`;
}

/** The route stops where it is: before the location is put back, and before another is fixed. */
export function stopRoute(s: Session) {
  const play = playing.get(s);
  if (!play) return;
  play.stopped = true;
  clearTimeout(play.timer);
  playing.delete(s);
}
