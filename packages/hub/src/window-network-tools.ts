import { copyFileSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { stateDir, type Device, type NetworkDetail, type NetworkEntry } from '@appdyno/core';
import {
  captures,
  cleanHeaders,
  wayOf,
  detailLines,
  harIds,
  harRequest,
  redactNetwork,
  ruleFromRequest,
  ruleLine,
  type Policy,
} from '@appdyno/ops';

import { ruleFields } from './window-network-rules.js';

export const NO_REQUEST = 'That request is no longer in the capture';
export const TOO_LONG =
  'Its answer is too long for a rule here. Save it to a file and use body=@file';
/** A rule's line holds this much: an answer past it goes in a file, where this window's server has a folder for one. */
const MAX_RULE = 4_000;

/** A request whole; one a stopped capture kept has its phases as its HAR holds them. */
type Whole = { entry: NetworkEntry; detail: NetworkDetail | undefined; timings?: object };
type Called = { answer: { ok: boolean; text: string }; data: Record<string, unknown> | undefined };

/**
 * A capture this window stopped, kept as the HAR its stop wrote, as clean as an agent's: whether it kept headers and
 * bodies, each request as the list had it, which a HAR holds less of, and its place in the file, by its id.
 */
function keptCapture(serial: string) {
  const keptFile = join(stateDir(), 'exports', `kept ${serial.replace(/[^\w.-]/g, '_')}.har`);
  let kept:
    { bodies: boolean; listed: Map<number, NetworkEntry>; places: Map<number, number> } | undefined;
  return {
    keptFile,
    /** One of its requests whole: its line as the list had it, with the phases its HAR holds where that had none. */
    whole: async (id: number): Promise<Whole | undefined> => {
      const at = kept?.places.get(id);
      const one = at === undefined ? undefined : await harRequest(keptFile, at);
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
      const ids = await harIds(keptFile).catch(() => []);
      kept = {
        bodies,
        listed: new Map(entries.flatMap((e) => (e.id === undefined ? [] : [[e.id, e] as const]))),
        places: new Map(
          ids.flatMap((id, at) => (typeof id === 'number' ? [[id, at] as const] : [])),
        ),
      };
    },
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
  }),
  // a socket's or a stream's messages, before it ends as after
  ...(d?.messages && {
    messages: d.messages.map((m) => ({
      ...m,
      ...(m.text !== undefined && { text: show(m.text) }),
    })),
  }),
});

/** A word of a shell, whatever it holds. */
const quoted = (s: string) => `'${s.replaceAll("'", "'\\''")}'`;

/**
 * What a person does with one request in the Network pane beyond reading the list: see it whole, copy it as a command,
 * make a rule of its answer, and keep the capture as a file. All of it is read from the capture an agent reads.
 *
 * `real` is a person's choice in the window, held there and nowhere else: with it a request's headers and bodies are
 * shown and copied as they were sent. It reaches only this window. What an agent gets is the op's answer, which is
 * cleaned whatever a window shows; a rule made here is cleaned too, as an agent lists the rules.
 */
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

  /** A HAR for a person, on their Desktop by its name of that time, moved or copied there, with what the pane then says. */
  const toDesktop = (stamp: string, from: string, said: string, move: boolean) => {
    const file = join(homedir(), 'Desktop', `appdyno network ${stamp}.har`);
    mkdirSync(join(homedir(), 'Desktop'), { recursive: true });
    if (move) renameSync(from, file);
    else copyFileSync(from, file);
    answer({ ok: true, text: said, file });
  };

  /** Where the op writes a HAR for a person, and what moves it to their Desktop once the op said it was written. */
  const har = (stamp: string) => {
    const made = join(stateDir(), 'exports', `appdyno network ${stamp}.har`);
    return {
      made,
      keep: (data: Record<string, unknown>, said: string) => {
        if (!data.saved) return false;
        toDesktop(stamp, made, said, true);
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
    const shown = { ...entry, ...(entry.url && { url: show(entry.url) }) };
    tell({
      detail: {
        id,
        lines: detailLines(shown, detail, show),
        ...parts(shown, detail, show),
        ...more,
      },
    });
  };

  return {
    detail: (id: number, real = false) =>
      withRequest(id, (w) => showWhole(id, w, real, w.timings ? { timings: w.timings } : {})),
    /** A request read elsewhere than the capture, a HAR file's, shown as one of the capture's is. */
    showWhole,

    /** The request as a command that makes it again. */
    curl: (id: number, real = false) =>
      withRequest(id, ({ entry, detail }) => {
        const show = as(real);
        const headers = cleanHeaders(show, detail?.requestHeaders ?? {});
        tell({
          curl: [
            `curl -X ${entry.method ?? 'GET'} ${quoted(show(entry.url ?? ''))}`,
            ...headers.map((h) => `-H ${quoted(`${h.name}: ${h.value}`)}`),
            ...(detail?.requestBody === undefined
              ? []
              : [`--data-raw ${quoted(show(detail.requestBody))}`]),
          ].join(' '),
        });
      }),

    /** A rule that answers the request's address as the server did, as its line, for the person to set or change. */
    mockFrom: (id: number) =>
      withRequest(id, ({ entry, detail }) => {
        const url = new URL(entry.url ?? '');
        const type = Object.entries(detail?.responseHeaders ?? {}).find(([name]) =>
          /^content-type$/i.test(name),
        )?.[1];
        const line = [
          JSON.stringify(`${url.host}${url.pathname}`),
          ...(entry.method && entry.method !== 'GET' ? [`method=${entry.method}`] : []),
          `status=${entry.status ?? 200}`,
          ...(type ? [`type=${JSON.stringify(type)}`] : []),
          ...(detail?.responseBody === undefined
            ? []
            : [`body=${JSON.stringify(clean(detail.responseBody))}`]),
        ].join(' ');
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

    /** The capture as a HAR on the Desktop, by the op's own export: as clean as an agent's. One stopped, as it was kept. */
    async save(stamp: string, said = 'Saved to the Desktop') {
      if (!captures.read(device.serial) && stopped.kept()) {
        toDesktop(stamp, stopped.keptFile, said, false);
        return;
      }
      const { made, keep } = har(stamp);
      const { answer: told, data } = await op({ action: 'read', save: made, overwrite: true });
      if (data?.saved) keep(data, said);
      else answer(told);
    },
  };
}
