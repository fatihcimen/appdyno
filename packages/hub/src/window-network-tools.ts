import { copyFileSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { stateDir, type Device, type NetworkDetail, type NetworkEntry } from '@appdyno/core';
import { jsonOf } from '@appdyno/flows';
import {
  captures,
  cleanHeaders,
  wayOf,
  detailLines,
  openHar,
  redactNetwork,
  ruleFromRequest,
  ruleLine,
  shapeOf,
  whatDiffers,
  type HarFile,
  type Policy,
} from '@appdyno/ops';

import { copyAs, type CopyForm } from './window-network-copy.js';
import { ruleFields } from './window-network-rules.js';

export const NO_REQUEST = 'That request is no longer in the capture';
export const SAVED = 'HAR saved';
export const NOT_KEPT =
  'Compare reads their headers and bodies, which were not kept. Start a capture that keeps them';
export const TOO_LONG =
  'Its answer is too long for a rule here. Save it to a file and use body=@file';
/** A rule's line holds this much: an answer past it goes in a file, where this window's server has a folder for one. */
const MAX_RULE = 4_000;

/** A request whole; one a stopped capture kept has its phases as its HAR holds them. */
export type Whole = { entry: NetworkEntry; detail: NetworkDetail | undefined; timings?: object };
type Called = { answer: { ok: boolean; text: string }; data: Record<string, unknown> | undefined };

/**
 * A capture this window stopped, kept as the HAR its stop wrote, as clean as an agent's: whether it kept headers and
 * bodies, each request as the list had it, which a HAR holds less of, and its place in the file, by its id.
 */
function keptCapture(serial: string) {
  const keptFile = join(stateDir(), 'exports', `kept ${serial.replace(/[^\w.-]/g, '_')}.har`);
  let kept:
    | {
        bodies: boolean;
        file: HarFile | undefined;
        listed: Map<number, NetworkEntry>;
        places: Map<number, number>;
      }
    | undefined;
  return {
    keptFile,
    /** One of its requests whole: its line as the list had it, with the phases its HAR holds where that had none. */
    whole: async (id: number): Promise<Whole | undefined> => {
      const at = kept?.places.get(id);
      const one = at === undefined ? undefined : await kept?.file?.whole(at);
      const listed = kept?.listed.get(id);
      return (
        one &&
        (listed?.timings
          ? { entry: listed, detail: one.detail }
          : { entry: listed ?? { ...one.entry, id }, detail: one.detail, timings: one.timings })
      );
    },
    /** What the stop wrote to `keptFile`, kept with the list it told: its requests stay whole, and Save HAR saves them. */
    keep: async (data: Record<string, unknown>, entries: NetworkEntry[], bodies: boolean) => {
      if (!data.saved) return;
      const file = await openHar(keptFile).catch(() => undefined);
      kept = {
        bodies,
        file,
        listed: new Map(entries.flatMap((e) => (e.id === undefined ? [] : [[e.id, e] as const]))),
        places: new Map(
          (file?.ids ?? []).flatMap((id, at) =>
            typeof id === 'number' ? [[id, at] as const] : [],
          ),
        ),
      };
    },
    /** The file it is kept in, and the id of the request at each place there, where it has headers and bodies. */
    keptSearch: () => (kept?.bodies ? { file: keptFile, ids: kept.file?.ids ?? [] } : undefined),
    /** Whether a stopped capture is kept, and with its headers and bodies. */
    kept: () => kept && { bodies: kept.bodies },
    /**
     * What was kept goes, its file too, which a stop that could not read its log may have left: another capture began,
     * the list was cleared, or the window closed.
     */
    forget: () => {
      kept = undefined;
      rmSync(keptFile, { force: true });
    },
  };
}

/** A file moved, or copied and removed where it goes to another disk, which a rename cannot reach. */
const moveFile = (from: string, to: string) => {
  try {
    renameSync(from, to);
  } catch {
    copyFileSync(from, to);
    rmSync(from, { force: true });
  }
};

/** A request's line as a window shows it: its address, its query with it, and why it failed, which may quote it. */
export const shownEntry = (e: NetworkEntry, show: (text: string) => string): NetworkEntry => ({
  ...e,
  ...(e.url && { url: show(e.url) }),
  ...(e.error && { error: show(e.error) }),
});

/** What a body that is JSON is made of, as an agent's `shape` says it; none of a body that is not. */
const shapes = (d: NetworkDetail) => {
  const [sent, got] = [jsonOf(d.requestBody), jsonOf(d.responseBody)];
  return {
    ...(sent && { requestShape: shapeOf(sent.value) }),
    ...(got && { responseShape: shapeOf(got.value) }),
  };
};

/**
 * Two requests compared as the op's `diff=` compares them, in parts for a window. The one made first is what was, by
 * their times where a file lists them in another order.
 */
function compared(
  was: Whole & { id: number },
  now: Whole & { id: number },
  show: (text: string) => string,
): Record<string, unknown> {
  const madeAt = ({ entry }: Whole) => Date.parse(entry.at ?? '');
  if (madeAt(now) < madeAt(was)) return compared(now, was, show);
  const [e, f] = [shownEntry(was.entry, show), shownEntry(now.entry, show)];
  return {
    id: now.id,
    diff: was.id,
    was: e,
    now: f,
    ...whatDiffers({ e, d: was.detail }, { e: f, d: now.detail }, show),
  };
}

/**
 * One request in its parts, for a window to set out and name in its own language: what the list says of it, what
 * the session measured, and its headers and bodies where they were kept, cleaned as its lines are.
 */
const parts = (e: NetworkEntry, d: NetworkDetail | undefined, show: (text: string) => string) => ({
  request: {
    ...(e.method && { method: e.method }),
    ...(e.url && { url: e.url }),
    ...(e.status !== undefined && { status: e.status }),
    ...(e.ms !== undefined && { ms: e.ms }),
    ...(e.bytes !== undefined && { bytes: e.bytes }),
    ...(e.error && { error: e.error }),
    // the transport's own number for it, by which the window tells a request that reached no server
    ...(e.code !== undefined && { code: e.code }),
    ...(e.how && { how: e.how }),
    ...(e.unset && { unset: e.unset }),
    ...(e.to && { to: e.to }),
    ...(e.inFlight && { inFlight: true }),
    ...(e.kind && { kind: e.kind, messages: e.messages ?? { in: 0, out: 0 } }),
  },
  ...(e.timings && { timings: e.timings }),
  kept: d !== undefined,
  ...(d && {
    requestHeaders: cleanHeaders(show, d.requestHeaders),
    responseHeaders: cleanHeaders(show, d.responseHeaders),
    ...(d.requestBody !== undefined && { requestBody: show(d.requestBody) }),
    ...(d.requestBodySize !== undefined && { requestBodySize: d.requestBodySize }),
    ...(d.responseBody !== undefined && { responseBody: show(d.responseBody) }),
    ...(d.responseBodySize !== undefined && { responseBodySize: d.responseBodySize }),
    // a picture is a person's to see, drawn in their window alone
    ...(d.requestImage !== undefined && { requestImage: d.requestImage }),
    ...(d.responseImage !== undefined && { responseImage: d.responseImage }),
    // a JSON body's keys and their types, as `read` `shape` gives an agent them: of the body as it was, with no value
    ...shapes(d),
  }),
  // a socket's or a stream's messages, before it ends as after
  ...(d?.messages && {
    messages: d.messages.map((m) => ({
      ...m,
      ...(m.text !== undefined && { text: show(m.text) }),
    })),
  }),
});

/**
 * What a person does with one request in the Network pane beyond reading the list: see it whole, copy it as a command,
 * make a rule of its answer, and keep the capture as a file. All of it is read from the capture an agent reads.
 *
 * `real` is a person's choice in the window, held there and nowhere else: with it a request's headers and bodies are
 * shown and copied as they were sent. It reaches only this window. What an agent gets is the op's answer, which is
 * cleaned whatever a window shows; a rule made here is cleaned too, as an agent lists the rules.
 */
/** A rule's line that answers a request's address as the server did: its status, its type and its body, cleaned. */
function mockLine({ entry, detail }: Whole, clean: (text: string) => string) {
  const url = new URL(entry.url ?? '');
  const type = Object.entries(detail?.responseHeaders ?? {}).find(([name]) =>
    /^content-type$/i.test(name),
  )?.[1];
  return [
    JSON.stringify(`${url.host}${url.pathname}`),
    ...(entry.method && entry.method !== 'GET' ? [`method=${entry.method}`] : []),
    `status=${entry.status ?? 200}`,
    ...(type ? [`type=${JSON.stringify(type)}`] : []),
    ...(detail?.responseBody === undefined
      ? []
      : [`body=${JSON.stringify(clean(detail.responseBody))}`]),
  ].join(' ');
}

export function networkTools(
  device: Device,
  policy: Policy,
  tell: (m: Record<string, unknown>) => void,
  answer: (m: Record<string, unknown>) => void,
  op: (args: Record<string, unknown>) => Promise<Called>,
) {
  const clean = (text: string) => redactNetwork(policy, text);
  const as = (real: boolean) => (real ? (text: string) => text : clean);
  const stopped = keptCapture(device.serial);

  const whole = async (id: number): Promise<Whole | undefined> => {
    const c = captures.read(device.serial);
    // appdyno's proxy's capture is read from its folder, as the probe's
    const way = wayOf({ device }, c);
    if (!c?.handle || !way) return stopped.whole(id);
    const entry = (await way.read(c.handle)).entries.find((e) => e.id === id);
    return entry && { entry, detail: await way.detail?.(c.handle, id) };
  };
  /** Runs `then` on the request of that id, or says it is gone. */
  const withRequest = async (id: number, then: (w: Whole) => void) => {
    const w = await whole(id);
    if (w) then(w);
    else answer({ ok: false, text: NO_REQUEST });
  };

  /**
   * A HAR for a person, where they chose in a save panel or on their Desktop by its name of that time, moved or copied
   * there, with what the pane then says.
   */
  const deliver = (
    o: { stamp: string; file?: string | undefined },
    from: string,
    said: string,
    move: boolean,
  ) => {
    const desktop = join(homedir(), 'Desktop');
    const file = o.file ?? join(desktop, `appdyno network ${o.stamp}.har`);
    if (!o.file) mkdirSync(desktop, { recursive: true });
    if (move) moveFile(from, file);
    else copyFileSync(from, file);
    answer({ ok: true, text: o.file ? SAVED : said, file });
  };

  /** Where the op writes a HAR for a person, and what moves it where it goes once the op said it was written. */
  const har = (stamp: string, file?: string) => {
    const made = join(stateDir(), 'exports', `appdyno network ${stamp}.har`);
    return {
      made,
      keep: (data: Record<string, unknown>, said: string) => {
        if (!data.saved) return false;
        deliver({ stamp, file }, made, said, true);
        return true;
      },
    };
  };

  /** A rule made of a request's answer, with its parts for a window's fields. */
  const told = (rule: string) => tell({ rule, fields: ruleFields(rule) });

  /** One request whole, as the op's lines have it, with what its source adds: cleaned, unless the person asked otherwise. */
  const showWhole = (
    id: number,
    { entry, detail }: Whole,
    real: boolean,
    more: Record<string, unknown> = {},
  ) => {
    const show = as(real);
    const shown = shownEntry(entry, show);
    tell({
      detail: {
        id,
        lines: detailLines(shown, detail, show),
        ...parts(shown, detail, show),
        ...more,
      },
    });
  };

  /** What differs between two requests whole, or why it cannot be said. */
  const showCompared = (id: number, diff: number, was: Whole, now: Whole, real: boolean) => {
    if (!was.detail || !now.detail) answer({ ok: false, text: NOT_KEPT });
    else tell({ compare: compared({ id: diff, ...was }, { id, ...now }, as(real)) });
  };

  return {
    detail: (id: number, real = false) =>
      withRequest(id, (w) => showWhole(id, w, real, w.timings ? { timings: w.timings } : {})),
    /** A request read elsewhere than the capture, a HAR file's, shown as one of the capture's is. */
    showWhole,

    /** The request as code that makes it again, in the form asked, its parts as the window shows them. */
    copy: (id: number, form: CopyForm, real = false) =>
      withRequest(id, ({ entry, detail }) => {
        const show = as(real);
        tell({
          copy: copyAs(form, {
            method: entry.method ?? 'GET',
            url: show(entry.url ?? ''),
            headers: cleanHeaders(show, detail?.requestHeaders ?? {}),
            ...(detail?.requestBody !== undefined && { body: show(detail.requestBody) }),
          }),
        });
      }),

    /**
     * What differs between two requests, the earlier first, as an agent's `read` `diff=` finds it and their headers with
     * it: each value hidden unless the person asked otherwise.
     */
    compare: async (id: number, diff: number, real = false) => {
      const [was, now] = await Promise.all([whole(diff), whole(id)]);
      if (!was || !now) answer({ ok: false, text: NO_REQUEST });
      else showCompared(id, diff, was, now, real);
    },
    /** Two requests read elsewhere than the capture, a HAR file's, compared as two of the capture's are. */
    showCompared,

    /** A rule that answers the request's address as the server did, as its line, for the person to set or change. */
    mockFrom: (id: number) =>
      withRequest(id, ({ entry, detail }) => {
        const line = mockLine({ entry, detail }, clean);
        if (line.length <= MAX_RULE) {
          told(ruleLine(line));
          return;
        }
        // too long for a line: in a file, as an agent's rule of the same request has it, where this may write one
        try {
          told(ruleFromRequest(policy, entry, detail, clean, true).lines[0] ?? '');
        } catch {
          answer({ ok: false, text: TOO_LONG });
        }
      }),

    har,
    keptFile: stopped.keptFile,
    keep: stopped.keep,
    kept: stopped.kept,
    keptSearch: stopped.keptSearch,
    forget: stopped.forget,

    /**
     * A socket's or a stream's messages by the op an agent reads them with, `words` choosing among them as its
     * `contains` does: the latest the op gives, cleaned as an agent's.
     */
    async messages(id: number, words?: string) {
      const contains = words?.trim();
      const { answer: said, data } = await op({
        action: 'read',
        id,
        ...(contains && { contains }),
      });
      if (!data) {
        answer(said);
        return;
      }
      tell({
        messages: {
          id,
          list: data.messages ?? [],
          matched: data.matched ?? 0,
          kept: data.kept ?? 0,
          ...(contains && { words: contains }),
        },
      });
    },

    /**
     * The capture as a HAR where the person chose, or on the Desktop, by the op's own export: as clean as an agent's.
     * One stopped, as it was kept.
     */
    async save(stamp: string, o: { file?: string | undefined; said?: string } = {}) {
      const said = o.said ?? 'Saved to the Desktop';
      if (!captures.read(device.serial) && stopped.kept()) {
        deliver({ stamp, file: o.file }, stopped.keptFile, said, false);
        return;
      }
      const { made, keep } = har(stamp, o.file);
      const { answer: told, data } = await op({ action: 'read', save: made, overwrite: true });
      if (data?.saved) keep(data, said);
      else answer(told);
    },
  };
}
