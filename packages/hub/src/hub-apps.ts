import type { Device, ViewerOrder, ViewerSaid } from '@appdyno/core';
import type { ServerContext } from '@appdyno/ops';
import { frontApp, testRunner } from './controls.js';
import type { HubServices } from './hub.js';

/**
 * The apps of a device as the App menu of Tests lists them, read as its page asks: the one in front, where it is a
 * person's own, then theirs, then the rest that has a name, which a phone takes seconds to list and which comes by
 * itself after. Nothing waits for it, and asks that come while one is read are that one's. The device is let go of once
 * they are read: a connection kept would keep an Android's one UI automation from a measure or another runner.
 */
export function hubApps(
  deviceOf: (serial: string) => Device,
  tell: (m: Record<string, unknown>) => void,
) {
  const reading = new Map<string, Promise<void>>();
  const named = (a: { id: string; name?: string }) => ({
    id: a.id,
    ...(a.name && { name: a.name }),
  });

  const read = async (serial: string) => {
    let device: Device | undefined;
    try {
      device = deviceOf(serial);
      const rest = device.apps.listApps(true).catch(() => []);
      const { app, mine, apps } = await frontApp(device);
      const said = { of: serial, ...(mine && { front: app }), own: apps.map(named) };
      let over = false as boolean;
      // told by itself first only where the rest is not there yet
      const all = rest.finally(() => (over = true));
      await Promise.race([all, new Promise((done) => setTimeout(done, 0))]);
      if (!over) tell({ apps: { ...said, more: true } });
      const own = new Set(apps.map((a) => a.id));
      const listed = (await all).filter((a) => a.name && !own.has(a.id) && !testRunner(a));
      tell({ apps: { ...said, listed: listed.map(named) } });
    } catch {
      tell({ apps: { of: serial, unread: true } });
    } finally {
      device?.close(true);
    }
  };

  return (serial: string) => {
    const under = reading.get(serial);
    if (under) return under;
    const now = read(serial).finally(() => reading.delete(serial));
    reading.set(serial, now);
    return now;
  };
}

/**
 * What a place of the window asks: a device's apps are the hub's own to read, and all else is its services'. A measure
 * around a person's own tests has its device let go of first, as their runner may need it whole.
 */
export function hubPlaces(
  ctx: ServerContext,
  services: HubServices | undefined,
  send: (m: ViewerOrder) => void,
  room: { free: (serial: string) => unknown },
) {
  const say = (said: Record<string, unknown>) => {
    send({ op: 'clients', ...said });
  };
  const apps = hubApps((serial) => ctx.deviceFor(serial), say);
  return (m: Extract<ViewerSaid<'hub'>, { action: 'clients' }>) => {
    if (m.do === 'apps') return apps(m.device ?? '');
    if (m.do === 'run' && m.name === 'measure' && !m.stop && m.device)
      return Promise.all([room.free(m.device), services?.act(m, say)]);
    return services?.act(m, say);
  };
}
