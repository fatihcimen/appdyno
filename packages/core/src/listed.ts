import { DeviceError } from '@appdyno/protocol';
import type { DeviceProvider, ListedDevice } from './device.js';

/**
 * A driver's failure to list, in a sentence that names what it lists, with one thing to do: all it said is its cause.
 * `label` is how the driver's tool begins what it says, which a sentence that names the devices has no use for.
 */
export function unlisted(what: string, e: unknown, fix: string, label: string): DeviceError {
  const { code, hint } = e instanceof DeviceError ? e : new DeviceError('INTERNAL', '');
  if (e instanceof DeviceError && code === 'CANCELLED') return e;
  const said = e instanceof Error ? e.message : String(e);
  const why =
    (said.startsWith(label) ? said.slice(label.length) : said)
      .trim()
      .split('\n')[0]
      ?.slice(0, 200)
      .replace(/\.$/, '') ?? '';
  return new DeviceError(code, `${what} could not be listed: ${why}`, hint ?? fix, { cause: e });
}

/**
 * What each driver lists, each device as `row` has it, and the refusal of each driver that could not: one that fails
 * takes no other's devices with it. A call its client gave up ends here. `unread`: why the driver a serial is of could
 * not list, where it could not. Only where it could is a device that is not listed one that has left.
 */
export async function listAll<T = ListedDevice>(
  providers: Pick<DeviceProvider, 'list' | 'handles'>[],
  row: (d: ListedDevice) => T | Promise<T> = (d) => d as T,
) {
  const failures = new Map<(typeof providers)[number], DeviceError>();
  const each = await Promise.all(
    providers.map(async (p) => {
      let own: ListedDevice[] = [];
      try {
        own = await p.list();
      } catch (e) {
        const why =
          e instanceof DeviceError ? e : new DeviceError('INTERNAL', (e as Error).message);
        if (why.code === 'CANCELLED') throw e;
        failures.set(p, why);
      }
      return Promise.all(own.map(row));
    }),
  );
  return {
    listed: each.flat(),
    failed: providers.flatMap((p) => failures.get(p) ?? []),
    unread: (serial: string) => {
      const owner = providers.findLast((p) => p.handles(serial));
      return owner && failures.get(owner);
    },
  };
}

/** The refusal where no device is listed and a driver could not say: that none is there was never read. */
export function noneListed(failed: DeviceError[]): DeviceError {
  const [first, other] = failed;
  if (first && !other) return first;
  return new DeviceError(
    first?.code ?? 'INTERNAL',
    failed.map((f) => f.message).join('. '),
    failed.flatMap((f) => f.hint ?? []).join('; '),
  );
}
