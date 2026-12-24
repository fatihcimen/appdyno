import type { NetworkDetail } from '@appdyno/core';
import { wayOf, type Capture } from './network-capture.js';
import type { Session } from './session.js';

/** A request's headers and bodies by its id; `many`, many at once where the way reads many so, each read once. */
export type Detail = ((id: number) => Promise<NetworkDetail | undefined>) & {
  many?: (ids: number[]) => Promise<Map<number, NetworkDetail>> | undefined;
};

/** The headers and bodies a capture's way keeps of its requests: none of a capture that has gone. */
export const captureDetail = (s: Pick<Session, 'device'>, c: Capture | undefined) =>
  Object.assign(
    async (id: number) => (c?.handle ? await wayOf(s, c)?.detail?.(c.handle, id) : undefined),
    {
      many: (ids: number[]) => {
        const way = c?.handle ? wayOf(s, c) : undefined;
        return c?.handle && way && 'detailMany' in way
          ? way.detailMany?.(c.handle, ids)
          : undefined;
      },
    },
  ) satisfies Detail;
