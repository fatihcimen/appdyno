import { listAll } from '@appdyno/core';
import { POOL_PREFIX, poolStatus, type ServerContext } from '@appdyno/ops';

/**
 * What the Pool of the hub's Tools shows: the pool as `pool status --json` says it; what this Mac can copy for the first
 * device of a kind, shut down and no copy of the pool's; and the devices that run, for lanes a person names. Only what
 * this hub may drive.
 */
export async function hubPool(ctx: ServerContext) {
  const [status, found, listed] = await Promise.all([
    poolStatus(ctx),
    Promise.all(
      ctx.providers.flatMap(({ virtual: v }) =>
        v
          ? [
              v.startable().then(
                (ds) => ds.map((d) => ({ ...d, platform: v.platform })),
                () => [],
              ),
            ]
          : [],
      ),
    ),
    // a driver that could not list leaves what the others can copy and run
    listAll(ctx.providers).then((all) => all.listed),
  ]);
  const virtual = found.flat();
  const ours = new Set(status.devices.map((d) => d.serial));
  return {
    ...status,
    bases: virtual
      .filter(
        (d) =>
          d.state === 'stopped' &&
          !ours.has(d.id) &&
          !d.name.startsWith(POOL_PREFIX) &&
          ctx.allowed(d.id),
      )
      .map(({ id, name, platform }) => ({ id, name, platform })),
    running: listed
      .filter((d) => d.ready && ctx.allowed(d.serial))
      .map((d) => ({
        serial: d.serial,
        name: virtual.find((v) => v.serial === d.serial)?.name ?? d.model ?? d.serial,
      })),
  };
}
