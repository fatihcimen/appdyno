import type { Device, NetworkColumn, ViewerControl, ViewerTold } from '@appdyno/core';
import { captureDetail, captures, cellOf, wayOf } from '@appdyno/ops';
import type { Whole } from './window-network-shows.js';

/** How many columns of a person's own a list has, and how many requests are read for them at once. */
const MOST_COLUMNS = 12;
export const AT_ONCE = 200;

/** Some requests whole, by their ids: none of one that is gone. */
export type Wholes = (ids: readonly number[]) => Promise<Map<number, Whole>>;

/** One after another, each by itself, as a file is read. */
async function oneByOne(ids: readonly number[], whole: (id: number) => Promise<Whole | undefined>) {
  const found = new Map<number, Whole>();
  for (const id of ids) {
    const one = await whole(id);
    if (one) found.set(id, one);
  }
  return found;
}

/** Those of a device's capture, many at once where its way reads many so; `stopped`, one of a capture that ended. */
export const wholesOf =
  (device: Device, stopped: (id: number) => Promise<Whole | undefined>): Wholes =>
  async (ids) => {
    const c = captures.read(device.serial);
    const way = wayOf({ device }, c);
    if (!c?.handle || !way) return oneByOne(ids, stopped);
    const asked = new Set(ids);
    const listed = (await way.read(c.handle)).entries.filter((e) => asked.has(e.id ?? -1));
    const detail = captureDetail({ device }, c);
    const many = await detail.many(listed.map((e) => e.id ?? 0));
    const found = new Map<number, Whole>();
    for (const entry of listed) {
      const id = entry.id ?? 0;
      found.set(id, { entry, detail: many ? many.get(id) : await detail(id) });
    }
    return found;
  };

/** Those of the file that is open now, while it `stands` as it was opened: one changed meanwhile gives none. */
export const wholesOfFile =
  <F extends { whole: (id: number) => Promise<Whole | undefined> }>(
    open: () => F | undefined,
    stands: (of: F) => boolean,
  ): Wholes =>
  async (ids) => {
    const of = open();
    if (!of) return new Map();
    const found = await oneByOne(ids, async (id) =>
      open() === of ? of.whole(id).catch(() => undefined) : undefined,
    );
    return stands(of) ? found : new Map();
  };

/**
 * What requests have in the columns a person added to their list, as the window asks for those it lists: each id asked
 * is answered, so that one which is gone is not asked for again.
 */
export const cellControls = (
  tell: (m: ViewerTold<'network'>) => void,
  wholes: Wholes,
  clean: (text: string) => string,
) => ({
  networkCells: async (m: ViewerControl<'networkCells'>) => {
    const columns: NetworkColumn[] = m.columns.slice(0, MOST_COLUMNS);
    const ids = m.ids.slice(0, AT_ONCE);
    const found = await wholes(ids);
    const of = ids.map((id) => {
      const w = found.get(id);
      return [id, columns.map((c) => (w && cellOf(c, w.entry, w.detail, clean)) ?? null)] as const;
    });
    tell({ cells: { columns, of: Object.fromEntries(of) } });
  },
});
