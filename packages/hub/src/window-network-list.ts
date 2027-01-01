import type { ViewerControl, ViewerTold } from '@appdyno/core';
import { captures } from '@appdyno/ops';
import type { paneCapture } from './window-network-capture.js';
import type { paneHar } from './window-network-har.js';
import type { keptRequests, Listed } from './window-network-keep.js';
import { marksBeside, marksOf, putMark } from './window-network-marks.js';
import { stampNow } from './window-network-save.js';
import type { networkTools } from './window-network-tools.js';

/** What stands of a list once its capture ended: its requests, counted, and nothing that held only while it ran. */
function standing(list: ViewerTold<'network'>): ViewerTold<'network'> {
  if (!list.entries || typeof list.capturing !== 'string') return list;
  const { capturing: was, own, app, entries, total, counts } = list;
  return {
    was,
    ...(own && { own }),
    ...(app && { app }),
    entries,
    ...(total !== undefined && { total }),
    ...(counts !== undefined && { counts }),
  };
}

/** How a capture ended, where another ended it: who, and whether its headers and bodies went with it. */
const how = ({ endedBy, lost }: ViewerTold<'network'>) => ({
  ...(endedBy && { endedBy }),
  ...(lost && { lost }),
});

/**
 * The list of requests as the pane is told it: with those a person keeps, with the project's scenarios, and past the
 * stop of a capture this window stopped. And what a person does with the list: some of it kept or saved, the rest cleared.
 */
export function paneList(
  serial: string,
  tell: (m: ViewerTold<'network'>) => void,
  tools: ReturnType<typeof networkTools>,
  har: ReturnType<typeof paneHar>,
  keeps: ReturnType<typeof keptRequests>,
  scenarios: { said(): Partial<ViewerTold<'network'>> },
  /** What the window keeps for the next capture of what its person set, told while none runs. */
  settings: () => Partial<ViewerTold<'network'>>,
  clean: (text: string) => string,
) {
  /** The list last told of a capture, told again once it ended as the pane shows again, or as a HAR over it closes. */
  let left: ViewerTold<'network'> = {};
  const live = (m: ViewerTold<'network'>) => {
    // a capture that runs is no longer the one kept past its stop: one there now, not a read of it told late
    const runs = typeof m.capturing === 'string';
    if (runs && captures.read(serial)) tools.forget();
    if (runs && m.since !== left.since) left = {};
    if (m.entries) left = m;
    // how it ended is told with its list again, as the window shows once more
    else if (m.was) left = { ...standing(left), ...how(m) };
    const kept = m.capturing === false ? tools.kept() : undefined;
    // an end said as it comes, with what it was the end of, is of the list the pane has
    const again = m.capturing === false && !m.entries && (kept !== undefined || !m.was);
    const list = {
      ...(again && standing(left)),
      ...m,
      ...(kept && { kept: true, bodies: kept.bodies }),
      ...(m.capturing === false && settings()),
    };
    const told = list.entries
      ? { ...list, ...keeps.beside(list.entries as Listed[]), ...marksBeside(marksOf(serial)) }
      : list;
    // the project's scenarios with each list and where none runs, and the one whose rules hold
    const offers = m.entries !== undefined || m.capturing === false;
    if (!har.isOpen()) tell(offers ? { ...told, ...scenarios.said() } : told);
  };

  return {
    live,
    controls: (capture: ReturnType<typeof paneCapture>) => ({
      networkSave: ({ file, ids }: ViewerControl<'networkSave'>) => {
        const to = { stamp: stampNow(), file };
        if (!ids) return tools.save(to);
        return har.isOpen() ? har.saveSome(to, ids) : tools.saveSome(to, ids);
      },
      networkPin: async ({ ids, on }: ViewerControl<'networkPin'>) => {
        if (har.isOpen()) {
          har.keep(ids, on);
          return;
        }
        await keeps.set(ids, on);
        tell(keeps.said());
      },
      networkMark: (m: ViewerControl<'networkMark'>) => {
        if (har.isOpen()) har.mark(m);
        else tell(putMark(marksOf(serial), m, clean));
        return Promise.resolve();
      },
      // what a person kept stays in the list; a stopped capture that has none goes with its list
      networkClear: async () => {
        const rest = keeps.clear();
        if (captures.read(serial)) await capture.clear();
        else if (tools.kept() && keeps.any()) {
          await capture.clear();
          live({ ...left, ...rest });
        } else {
          left = {};
          tools.forget();
          await capture.look();
        }
      },
    }),
  };
}
