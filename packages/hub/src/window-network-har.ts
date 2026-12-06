import { statSync } from 'node:fs';
import { basename } from 'node:path';
import type { ViewerTold } from '@appdyno/core';
import { harEntries, harRequest, redactNetwork, type Policy } from '@appdyno/ops';
import { NO_REQUEST, type networkTools } from './window-network-tools.js';

export const HAR_OPENED = 'The HAR file is open';
export const HAR_EMPTY = 'That HAR file holds no request';
export const HAR_UNREAD = 'That file could not be read as a HAR';
export const HAR_CHANGED = 'The HAR file changed since it was opened. Open it again';

/**
 * A HAR file a person opened in the Network pane, read there in the list and the card a capture's requests have, and
 * nothing more: no rule, no request sent again, nothing made of it. The file is the person's, anywhere on this Mac, and
 * is read here as the Device pane reads a certificate a person picked; an agent reads the same requests with
 * `capture_network` `read` `har`, from where a tool reads. Each request goes by its place in the file from 0, cleaned
 * as an agent's is, and the file must stay as it was opened: one changed meanwhile is opened again, not misread.
 */
export function paneHar(
  policy: Policy,
  tell: (m: ViewerTold<'network'>) => void,
  answer: (m: Record<string, unknown>) => void,
  tools: Pick<ReturnType<typeof networkTools>, 'showWhole'>,
) {
  let open: { file: string; stamp: string } | undefined;
  /** What says a file is as it was: its size and when it changed; none where it is gone. */
  const stampOf = (file: string) => {
    const s = statSync(file, { throwIfNoEntry: false });
    return s ? `${s.size} ${s.mtimeMs}` : undefined;
  };
  const clean = (text: string) => redactNetwork(policy, text);

  return {
    isOpen: () => open !== undefined,

    /**
     * The file's requests in the list, by their place in it, in place of the capture's, which the pane is told nothing
     * of meanwhile: what it was last told of it stands, its Stop question with it.
     */
    async show(file: string) {
      const stamp = stampOf(file);
      const entries =
        stamp === undefined ? undefined : await harEntries(file).catch(() => undefined);
      if (stamp === undefined || !entries) {
        answer({ ok: false, text: HAR_UNREAD });
        return;
      }
      if (entries.length === 0) {
        answer({ ok: false, text: HAR_EMPTY });
        return;
      }
      open = { file, stamp };
      answer({ ok: true, text: HAR_OPENED });
      tell({
        har: basename(file),
        entries: entries.map((e, id) => ({ ...e, id, ...(e.url && { url: clean(e.url) }) })),
        total: entries.length,
      });
    },

    /** One of its requests whole, its headers, bodies and phases as the file has them. */
    async detail(id: number, real = false) {
      if (!open) return;
      if (stampOf(open.file) !== open.stamp) {
        answer({ ok: false, text: HAR_CHANGED });
        return;
      }
      const one = await harRequest(open.file, id);
      if (!one) {
        answer({ ok: false, text: NO_REQUEST });
        return;
      }
      tools.showWhole(id, one, real, { har: true, ...(one.timings && { timings: one.timings }) });
    },

    close: () => {
      open = undefined;
    },
  };
}
