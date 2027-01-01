import type { CallScope, Device, NetworkEntry, ViewerControl } from '@appdyno/core';
import {
  captures,
  cleanHeaders,
  isPseudo,
  redactNetwork,
  sentBody,
  wayOf,
  type Policy,
} from '@appdyno/ops';
import { editWords, newWords, type HeldForm } from './window-network-hold.js';
import { NO_REQUEST } from './window-network-shows.js';

export type Called = {
  answer: { ok: boolean; text: string };
  data: Record<string, unknown> | undefined;
  code?: string | undefined;
};

/** A new request to a server the app has not called: from here this Mac would be a client for any address. */
export const notCalled = (origin: string) =>
  `The app has not called ${origin} in this capture. A new request goes only to an address it has called.`;

/** The number of the row a request sent from this Mac made, which the window chooses as the list with it comes. */
const rowOf = ({ data }: Called) => ({
  sent: (data?.entries as NetworkEntry[] | undefined)?.[0]?.id,
});

/**
 * A request of the capture sent again from this Mac, from the Network pane: as it was, or as a person edited it in the
 * card, by the op an agent sends one again with; and a new one, with only what they wrote. Its editor is shown it
 * cleaned unless the person asked for real values; what is sent is what the person changed, on what the capture kept.
 * A method that may change what a server holds is asked of the person in this window's own question, as the op asks an
 * agent's person.
 */
export function repeatControls(
  device: Device,
  policy: Policy,
  tell: (m: Record<string, unknown>) => void,
  answer: (m: Record<string, unknown>) => void,
  send: (args: Record<string, unknown>, ask: CallScope['ask']) => Promise<Called>,
  refresh: () => Promise<void>,
  /** How the window asks its person what the op would ask them: its own question, as a goal's step asks. */
  ask: CallScope['ask'],
) {
  const clean = (text: string) => redactNetwork(policy, text);

  /** The request of that id as the editor shows it: cleaned, unless a person asked for what was sent. */
  const formOf = async (id: number, real: boolean): Promise<HeldForm | undefined> => {
    const c = captures.read(device.serial);
    const way = wayOf({ device }, c);
    if (!c?.handle || !way?.detail) return undefined;
    const e: NetworkEntry | undefined = (await way.read(c.handle)).entries.find((x) => x.id === id);
    const d = e?.url ? await way.detail(c.handle, id) : undefined;
    if (!e?.url || !d) return undefined;
    const show = real ? (text: string) => text : clean;
    // one kept in part, or sent compressed, is not a text to change: what the editor held of it would go as the whole
    const body = sentBody(d);
    return {
      id,
      at: 'request',
      method: e.method ?? 'GET',
      url: show(e.url),
      // what is no header is none to edit, and is not sent
      headers: cleanHeaders(show, d.requestHeaders).filter(({ name }) => !isPseudo(name)),
      ...(body !== undefined && { body: show(body) }),
      size: d.requestBodySize ?? 0,
      until: 0,
      most: 0,
      ...(real && { real }),
    };
  };

  return {
    networkRepeatForm: async ({ id, real }: ViewerControl<'networkRepeatForm'>) => {
      const form = await formOf(id, real === true);
      if (form) tell({ repeat: form });
      else answer({ ok: false, text: NO_REQUEST });
    },

    networkRepeat: async (m: ViewerControl<'networkRepeat'>) => {
      // as it was, with no edit and no form read for one; else what a person changed of what the editor showed
      const edited = [m.method, m.url, m.headers, m.body].some((v) => v !== undefined);
      // answered with the request's own id, which the editor waiting on it takes as its answer, and no other
      const own = (a: Record<string, unknown>) => answer({ ...a, id: m.id });
      const shown = edited ? await formOf(m.id, m.real === true) : undefined;
      if (edited && !shown) {
        own({ ok: false, text: NO_REQUEST });
        return;
      }
      let edit: string[];
      try {
        edit = shown ? editWords(shown, m) : [];
      } catch (e) {
        own({ ok: false, text: (e as Error).message });
        return;
      }
      answer({ line: 'Sending it again from this Mac' });
      const called = await send({ action: 'send', id: m.id, edit }, ask);
      const { answer: told } = called;
      own(told.ok ? { ok: true, text: 'Sent again from this Mac', ...rowOf(called) } : told);
      await refresh();
    },

    networkNew: async (m: ViewerControl<'networkNew'>) => {
      // answered as a new one's, which has no id yet: the editor waiting on it takes no other for its own
      const own = (a: Record<string, unknown>) => answer({ ...a, new: true });
      let edit: string[];
      try {
        edit = newWords(m);
      } catch (e) {
        own({ ok: false, text: (e as Error).message });
        return;
      }
      answer({ line: 'Sending it from this Mac' });
      const called = await send({ action: 'send', edit }, ask);
      const { answer: told, code } = called;
      const strange =
        code === 'POLICY_DENIED' && told.text.includes('no address this capture has seen');
      if (told.ok) own({ ok: true, text: 'Sent from this Mac', ...rowOf(called) });
      else own(strange ? { ok: false, text: notCalled(new URL(m.url.trim()).origin) } : told);
      await refresh();
    },
  };
}
