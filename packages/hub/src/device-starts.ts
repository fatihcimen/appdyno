import { statusOrder, stoppable, type VirtualDevices, type WindowControl } from '@appdyno/core';
import { type ServerContext, ToolError } from '@appdyno/ops';
import type { WindowSession } from './controls.js';

/** The driver a virtual device belongs to. */
export async function ownerOf(ctx: ServerContext, id: string) {
  for (const { virtual } of ctx.providers) {
    if (!virtual) continue;
    const found = await virtual.startable().catch(() => []);
    if (found.some((d) => d.id === id)) return virtual;
  }
  throw new ToolError(`no such device: ${id}`, 'NOT_FOUND');
}

type Start = { stop: AbortController; ended: Promise<void>; by?: VirtualDevices };

/**
 * The starts of virtual devices under way, by each device's id, which the window's Stop ends: the device is then shut
 * down by the driver that started it, whatever its start left of it, and is no device half started.
 */
export function deviceStarts() {
  const under = new Map<string, Start>();
  return {
    /** `id` started by the driver `owner` finds, after all it does first: a stop of it is no failure. */
    start(id: string, owner: () => Promise<VirtualDevices>) {
      const stop = new AbortController();
      const start: Start = { stop, ended: Promise.resolve() };
      under.set(id, start);
      start.ended = (async () => {
        try {
          await stoppable(stop.signal, async () => {
            start.by = await owner();
            await start.by.boot(id);
          });
        } catch (e) {
          if (!stop.signal.aborted) throw e;
        } finally {
          if (under.get(id) === start) under.delete(id);
        }
      })();
      return start.ended;
    },

    /**
     * `id` shut down, its start ended first where one is under way: a simulator's boot cut short may still be on its
     * way, and an emulator still starting is no serial yet, which only its driver can end.
     */
    async stop(id: string, owner: () => Promise<VirtualDevices>) {
      const start = under.get(id);
      start?.stop.abort();
      await start?.ended.catch(() => undefined);
      await (start?.by ?? (await owner())).shutdown(id);
    },
  };
}

/**
 * A device's own window's Shut Down, and its card's Start once it is, as the hub's: the same messages and the same start
 * and stop, by the id the window holds, which is its serial. What fails is said in the window, and after a start the
 * card again, its Start back; a phone, which no driver starts or shuts down, is no device to do it to.
 */
export function windowPower(
  ctx: ServerContext,
  session: () => Pick<WindowSession, 'tell' | 'status'>,
) {
  const starts = deviceStarts();
  let starting = false;
  const failed = (e: unknown) => {
    session().tell({ op: 'note', text: e instanceof Error ? e.message : String(e) });
  };
  return {
    onWindow(m: WindowControl): boolean {
      if (m.op !== 'hub' || (m.action !== 'stop' && m.action !== 'start')) return false;
      const owner = () => ownerOf(ctx, m.id);
      if (m.action === 'stop') {
        starts.stop(m.id, owner).catch(failed);
        return true;
      }
      // a second click while it starts asks for nothing more
      if (starting) return true;
      starting = true;
      starts
        .start(m.id, owner)
        .catch((e: unknown) => {
          failed(e);
          const { status, tell } = session();
          if (status.state === 'waiting') tell(statusOrder(status));
        })
        .finally(() => (starting = false));
      return true;
    },
  };
}
