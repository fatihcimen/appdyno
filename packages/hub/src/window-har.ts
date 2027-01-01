import type { ViewerControl, ViewerMessage, ViewerOrder, ViewerSaid } from '@appdyno/core';
import { redactNetwork, type Policy } from '@appdyno/ops';
import { apiControls } from './window-network-api.js';
import { cellControls } from './window-network-cells.js';
import { paneHar } from './window-network-har.js';
import { copyControls } from './window-network-copy.js';
import { stampNow } from './window-network-save.js';
import { networkShows } from './window-network-shows.js';

/** What the window of a HAR opened with no device goes by, where a device's goes by its serial. */
export const HAR_STAGE = 'har';

/**
 * The Network window of a HAR file a person opened with no device chosen: the list, the card, the copies, the comparison and
 * the search a device's window has for the same file, and nothing that needs a device. What it is not asked by one of these
 * names it does not do.
 */
export function harWindow(policy: Policy, send: (m: ViewerOrder) => void) {
  const answer = (m: Record<string, unknown>) => {
    send({ op: 'answer', name: 'network', ...m, stage: HAR_STAGE });
  };
  const tell = (m: Record<string, unknown>) => {
    send({ op: 'network', ...m, stage: HAR_STAGE });
  };
  const har = paneHar(policy, tell, answer, networkShows(policy, tell, answer));
  const clean = (text: string) => redactNetwork(policy, text);
  const controls = {
    networkHar: ({ file }: ViewerControl<'networkHar'>) =>
      file === undefined ? har.close() : har.show(file),
    networkDetail: (m: ViewerControl<'networkDetail'>) => har.detail(m.id, m.real),
    networkCompare: (m: ViewerControl<'networkCompare'>) => har.compare(m),
    ...copyControls((id, form, real) => har.copy(id, form, real)),
    networkFind: (m: ViewerControl<'networkFind'>) => har.find(m),
    ...cellControls(tell, har.wholes, clean),
    ...apiControls(answer, har.wholes, clean),
    networkPin: (m: ViewerControl<'networkPin'>) => {
      har.keep(m.ids, m.on);
    },
    networkMark: (m: ViewerControl<'networkMark'>) => {
      har.mark(m);
    },
    // the file is saved already: a few of its requests are what there is to save
    networkSave: ({ file, ids }: ViewerControl<'networkSave'>) =>
      ids && har.saveSome({ stamp: stampNow(), file }, ids),
  };
  return {
    heard(m: ViewerMessage) {
      if (m.op !== 'control') return;
      const asked = (
        controls as Record<string, ((m: ViewerSaid<'control'>) => unknown) | undefined>
      )[m.name];
      // each in its turn, so that one sent after the file closed finds none open
      void Promise.resolve()
        .then(() => (m.name === 'networkHar' || har.isOpen() ? asked?.(m) : undefined))
        .catch((e: unknown) => {
          answer({ ok: false, text: (e as Error).message });
        });
    },
    /** The window went with its viewer: a new one has no file open. */
    end: har.close,
  };
}
