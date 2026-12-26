import { listAll, type ListedDevice } from '@appdyno/core';
import { deviceNamed, FOCUS_SIGNAL, type ServerContext } from '@appdyno/ops';
import { type MirrorRun, Parent } from './parent.js';

/** How often a watch looks for a device new to it, and a run of none looks again. */
const WATCH_MS = 2_000;

/** Runs the mirrors until their windows close, or the time asked for ends. The exit code. */
export async function runMirrors(ctx: ServerContext, o: MirrorRun): Promise<number> {
  const parent = new Parent(ctx, o);
  const onStop = () => void parent.stopAll('asked to stop');
  process.on('SIGINT', onStop);
  process.on('SIGTERM', onStop);
  process.on(FOCUS_SIGNAL, parent.raise);
  const refusals = new Map<string, string>();
  // a device the allow list names by another of its names, as the server that opened this window was let in by
  const open = (serial: string) =>
    (ctx.allowed(serial) ? Promise.resolve(serial) : deviceNamed(ctx, serial))
      .then((s) => parent.open(s))
      .catch((e: unknown) => {
        const why = e instanceof Error ? e.message : String(e);
        if (refusals.get(serial) !== why) o.log(`${serial}: ${why}`);
        refusals.set(serial, why);
      });
  const readyOf = (all: ListedDevice[]) =>
    all.filter((d) => d.ready && ctx.allowed(d.serial)).map((d) => d.serial);
  const serials = o.all
    ? readyOf(await ctx.devices())
    : o.serials.length
      ? o.serials
      : [await ctx.defaultSerial()];
  if (serials.length === 0 && !o.watch) o.log('no device to mirror');
  for (const serial of serials.slice(0, o.max)) await open(serial);
  if (serials.length > o.max)
    o.log(`${serials.length - o.max} more devices left out: --max ${o.max}`);

  void o.ends?.then(() => parent.stopAll('time is up'));
  const timer = o.seconds
    ? setTimeout(() => void parent.stopAll('time is up'), o.seconds * 1000)
    : undefined;
  const watching = o.watch === true && o.all === true;
  // a device is new once: a window a person closed stays closed until its device has gone and come back
  const known = new Set(serials);
  const watcher = watching
    ? setInterval(() => {
        void listAll(ctx.providers)
          .then(async ({ listed, unread }) => {
            const now = readyOf(listed);
            // one whose own driver could not say has not gone, and another driver's failure keeps none here
            for (const serial of known)
              if (!now.includes(serial) && !unread(serial)) known.delete(serial);
            for (const serial of now) {
              if (known.has(serial) || parent.sessions.has(serial)) continue;
              if (parent.sessions.size >= o.max || parent.stopping) break;
              known.add(serial);
              await open(serial);
            }
          })
          .catch(() => undefined);
      }, WATCH_MS)
    : undefined;
  try {
    // a watcher stays with no window, for the next device; anything else ends with its last one
    for (;;) {
      await Promise.all(parent.done.values());
      if (!watching || parent.stopping) break;
      await new Promise((r) => setTimeout(r, WATCH_MS));
    }
  } finally {
    clearTimeout(timer);
    clearInterval(watcher);
    process.off('SIGINT', onStop);
    process.off('SIGTERM', onStop);
    process.off(FOCUS_SIGNAL, parent.raise);
  }
  const nothingRan = serials.length === 0 ? !watching : refusals.size >= serials.length;
  return parent.failed || nothingRan ? 1 : 0;
}
