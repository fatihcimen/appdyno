import {
  heldOf,
  HOLD_MOST_MS,
  holdLonger,
  must,
  type Device,
  type NetworkEntry,
  type ViewerControl,
} from '@appdyno/core';
import { captures, cleanHeaders, redactNetwork, ruleLine, wayOf, type Policy } from '@appdyno/ops';
import type { Change } from './window-network-kept.js';
import { NO_REQUEST } from './window-network-shows.js';

export const NOT_HELD = 'That request is no longer paused';
export const OWN_HOST =
  'A paused request goes only to its own host. A rule with to= sends requests elsewhere.';
export const HIDDEN_SENT = 'Hidden values cannot be sent. Turn on Show Real Values to edit them.';
export const NOT_URL = 'That address is not a URL';
export const FILE_BODY = 'An edited body cannot start with @. The editor accepts text only.';
export const NOT_HEADER = 'Each header is a line of its own, as Name: value';
export const SAME_NAME = 'Two headers have the same name. Only one of them can be sent.';
export const NO_VALUE = 'A header with no value cannot be sent. Give it a value or remove it.';
export const EMPTIED = 'The method and the status cannot be empty';
export const HELD_MOST = 'A request is paused for 10 minutes at most';

/** What hides a value in what a window is shown, which a person's edit must not send for one. */
const HIDDEN = '•••';

type Called = { answer: { ok: boolean; text: string }; data: Record<string, unknown> | undefined };

/** A held request as a window's editor shows it: the request's address, and the held side's status, headers and body. */
export type HeldForm = {
  id: number;
  at: 'request' | 'answer';
  method: string;
  url: string;
  status?: number;
  headers: { name: string; value: string }[];
  body?: string;
  size: number;
  until: number;
  /** The latest it can be held to, however often a person asks for longer. */
  most: number;
  /** Shown as it was sent, as a person asked: what comes back edited from it says so too. */
  real?: true;
};

/** What a person's editor holds as they let it go: each field as its text, the headers a line each. */
export type HeldEdit = Pick<
  ViewerControl<'networkRelease'>,
  'method' | 'url' | 'status' | 'headers' | 'body'
>;

/** Refused as a person is told: the pane says it as it is. */
const said = (text: string) => Object.assign(new Error(text), { said: true });

/** What a person typed, refused where a hidden value stands in it: sent, it would be its three dots. */
const sent = (text: string) => {
  if (text.includes(HIDDEN)) throw said(HIDDEN_SENT);
  return text;
};

/**
 * The headers of an editor, a line each; a line that is none is refused, and an empty one is none. So is a second one of
 * a name, as a request here has each name once, and the first would go without a word.
 */
const headersOf = (text: string) => {
  const names = new Set<string>();
  return text
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => {
      const colon = l.indexOf(':');
      const name = l.slice(0, Math.max(colon, 0)).trim();
      if (!name) throw said(NOT_HEADER);
      if (names.has(name.toLowerCase())) throw said(SAME_NAME);
      names.add(name.toLowerCase());
      return { name, value: l.slice(colon + 1).trim() };
    });
};

/** A header as an edit has it: with no value, the edit would take it out. */
const headerWord = ({ name, value }: { name: string; value: string }) => {
  if (!value) throw said(NO_VALUE);
  return `${name}: ${sent(value)}`;
};

/** A body as an edit has it: typed, it must never become the command line's instruction to read a file. */
const bodyWord = (body: string) => {
  if (body.startsWith('@')) throw said(FILE_BODY);
  return `body=${sent(body)}`;
};

/** The op's words for a request a person wrote from nothing: its address, its method, and what else they gave. */
export function newWords(form: Omit<ViewerControl<'networkNew'>, 'op' | 'name'>): string[] {
  const url = sent(form.url.trim());
  if (!URL.canParse(url) || !/^https?:$/.test(new URL(url).protocol)) throw said(NOT_URL);
  const method = form.method.trim().toUpperCase();
  if (!method) throw said(EMPTIED);
  return [
    `url=${url}`,
    `method=${method}`,
    ...headersOf(form.headers ?? '').map(headerWord),
    ...(form.body ? [bodyWord(form.body)] : []),
  ];
}

/**
 * The op's edits that make what a person's editor holds of what it was shown: each part that differs, a header given
 * no line taken out. A value still hidden is refused where it would be sent, as are an address on another host, a
 * field emptied, and a line that is no header: passed over, it would send what the editor does not show.
 */
export function editWords(shown: HeldForm, form: HeldEdit): string[] {
  const words: string[] = [];
  const method = form.method?.trim().toUpperCase();
  const status = form.status?.trim();
  if (method === '' || status === '') throw said(EMPTIED);
  if (method && method !== shown.method) words.push(`method=${method}`);
  const url = form.url?.trim();
  if (url !== undefined && url !== shown.url) {
    if (!URL.canParse(sent(url))) throw said(NOT_URL);
    const to = new URL(url);
    if (to.origin !== new URL(shown.url).origin) throw said(OWN_HOST);
    words.push(`path=${to.pathname}${to.search}`);
  }
  if (status && Number(status) !== shown.status) words.push(`status=${status}`);
  if (form.headers !== undefined) {
    const lines = headersOf(form.headers);
    const was = (name: string) =>
      shown.headers.find((h) => h.name.toLowerCase() === name.toLowerCase());
    for (const h of lines) if (was(h.name)?.value !== h.value) words.push(headerWord(h));
    for (const h of shown.headers)
      if (!lines.some((l) => l.name.toLowerCase() === h.name.toLowerCase()))
        words.push(`${h.name}:`);
  }
  if (form.body !== undefined && form.body !== (shown.body ?? '')) words.push(bodyWord(form.body));
  return words;
}

/**
 * What a person does with a request a rule holds, in the Network pane: sees it in its parts, lets it go as it was or
 * edited, or fails it, by the op an agent lets one go with; and makes a rule that holds requests like one listed. What
 * it is shown is cleaned unless the person asked for real values, which reach this window alone.
 */
export function heldControls(
  device: Device,
  policy: Policy,
  tell: (m: Record<string, unknown>) => void,
  answer: (m: Record<string, unknown>) => void,
  op: (args: Record<string, unknown>) => Promise<Called>,
  o: {
    /** The list read again, as what is held has changed. */
    refresh: () => Promise<void>;
    /** A rule added by the op an agent adds one with, and what the pane then says. */
    rule: (args: Change & { action: 'mock' }, done: string) => Promise<void>;
  },
) {
  const clean = (text: string) => redactNetwork(policy, text);

  /** The request of that id with what its holder keeps of it, while it is held. */
  const heldNow = async (id: number) => {
    const c = captures.read(device.serial);
    const way = wayOf({ device }, c);
    if (!c?.handle || !way) return undefined;
    const e = (await way.read(c.handle)).entries.find((x) => x.id === id);
    const held = e?.holding && heldOf(String(c.handle.dir), e.holding.key);
    return e && held && { e, held };
  };

  /** A held request's parts as the editor shows them: cleaned, unless a person asked for what was sent. */
  const formOf = async (id: number, real: boolean): Promise<HeldForm | undefined> => {
    const now = await heldNow(id);
    if (!now) return undefined;
    const show = real ? (text: string) => text : clean;
    const most = now.held.at + HOLD_MOST_MS;
    const { held } = now;
    const side = held.phase === 'answer' ? must(held.answer, 'its answer') : held.request;
    return {
      id,
      at: held.phase,
      method: held.request.method,
      url: show(held.request.url),
      ...(held.answer && { status: held.answer.status }),
      headers: cleanHeaders(show, side.headers),
      ...(side.body !== undefined && { body: show(side.body) }),
      size: side.size,
      until: held.until,
      most,
      ...(real && { real }),
    };
  };

  return {
    networkHeld: async ({ id, real }: ViewerControl<'networkHeld'>) => {
      const form = await formOf(id, real === true);
      if (form) tell({ held: form });
      else answer({ ok: false, text: NOT_HELD });
    },

    networkRelease: async (m: ViewerControl<'networkRelease'>) => {
      // answered with the request's own id, which the editor waiting on it takes as its answer, and no other
      const own = (a: Record<string, unknown>) => answer({ ...a, id: m.id });
      const shown = await formOf(m.id, m.real === true);
      if (!shown) {
        own({ ok: false, text: NOT_HELD });
        return;
      }
      let edit: string[];
      try {
        edit = m.fail ? [`fail=${m.fail}`] : editWords(shown, m);
      } catch (e) {
        own({ ok: false, text: (e as Error).message });
        return;
      }
      const { answer: told } = await op({ action: 'release', id: m.id, edit });
      own(
        told.ok
          ? {
              ok: true,
              text: m.fail ? 'Failed it' : edit.length > 0 ? 'Continued, edited' : 'Continued',
            }
          : told,
      );
      await o.refresh();
    },

    // held `ms` longer than it would be, never past the longest: by its holder, which says its new time in the list
    networkHoldLonger: async ({ id, ms }: ViewerControl<'networkHoldLonger'>) => {
      const now = await heldNow(id);
      const dir = captures.read(device.serial)?.handle?.dir;
      if (!now || dir === undefined || !(ms > 0)) {
        answer({ ok: false, text: NOT_HELD });
        return;
      }
      const asked = Math.max(now.held.until, Date.now()) + Math.min(ms, HOLD_MOST_MS);
      const longer = await holdLonger(String(dir), now.held.key, asked);
      // the countdown says it was: a word only where it was not, or not as long as asked
      if (longer.done !== 'taken') answer({ ok: false, text: NOT_HELD });
      else if (longer.until < asked) answer({ ok: true, text: HELD_MOST });
      await o.refresh();
    },

    networkHoldFrom: async ({ id, answer: atAnswer }: ViewerControl<'networkHoldFrom'>) => {
      const c = captures.read(device.serial);
      const way = wayOf({ device }, c);
      const e: NetworkEntry | undefined =
        c?.handle && way ? (await way.read(c.handle)).entries.find((x) => x.id === id) : undefined;
      if (!e?.url || !URL.canParse(e.url)) {
        answer({ ok: false, text: NO_REQUEST });
        return;
      }
      const url = new URL(e.url);
      const line = ruleLine(
        [
          JSON.stringify(`${url.host}${url.pathname}`),
          ...(e.method ? [`method=${e.method}`] : []),
          atAnswer ? 'hold=answer' : 'hold',
        ].join(' '),
      );
      await o.rule(
        { action: 'mock', add: true, rules: [line] },
        atAnswer ? 'Pausing answers like this' : 'Pausing requests like this',
      );
    },
  };
}
