import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { stateDir, type Device, type NetworkEntry } from '@appdyno/core';
import {
  captures,
  cleanHeaders,
  wayOf,
  openHar,
  shownEntry,
  type HarFile,
  type Policy,
} from '@appdyno/ops';

import { capturedApart } from './window-network-apart.js';
import { copyAs, type CopyForm } from './window-network-copy.js';
import { mockLine, setLine } from './window-network-mock.js';
import { ruleFields } from './window-network-rules.js';

export const NO_REQUEST = 'That request is no longer in the capture';

type Called = {
  answer: { ok: boolean; text: string };
  data: Record<string, unknown> | undefined;
  code?: string | undefined;
};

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
    /** One of its requests as a list has it; and where some of them are in its file, all of them or none. */
    entry: (id: number) => {
      const at = kept?.places.get(id);
      return kept?.listed.get(id) ?? (at === undefined ? undefined : kept?.file?.entries[at]);
    },
    placesOf: (ids: readonly number[]) => {
      const places = ids.flatMap((id) => kept?.places.get(id) ?? []);
      return places.length === ids.length ? places : undefined;
    },
    /** The file it is kept in, and the id of the request at each place there, where it has headers and bodies. */
    keptSearch: () => (kept?.bodies ? { file: keptFile, ids: kept.file?.ids ?? [] } : undefined),
    /** The requests of the capture that is kept, as its list had them. */
    keptEntries: () => (kept ? [...kept.listed.values()] : undefined),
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
  const { clean, as, showWhole, showCompared } = networkShows(policy, tell, answer);
  const stopped = keptCapture(device.serial);
  const saves = networkSaves(policy, answer);

  const whole = async (id: number): Promise<Whole | undefined> => {
    const c = captures.read(device.serial);
    // appdyno's proxy's capture is read from its folder, as the probe's
    const way = wayOf({ device }, c);
    if (!c?.handle || !way) return stopped.whole(id);
    const entry = (await way.read(c.handle)).entries.find((e) => e.id === id);
    return entry && { entry, detail: await way.detail?.(c.handle, id) };
  };
  /** The requests of those ids as the list has them, each with what tells it from the others of the capture. */
  const entries = async (ids: readonly number[]) => {
    const c = captures.read(device.serial);
    const all = c?.handle
      ? ((await wayOf({ device }, c)?.read(c.handle))?.entries ?? []).map((e, i) => ({
          ...e,
          id: e.id ?? i,
        }))
      : ids.flatMap((id) => {
          const e = stopped.entry(id);
          return e ? [{ ...e, id }] : [];
        });
    const of = all.map((e) => shownEntry(e, clean));
    return capturedApart(device.serial, c, { entries: of }).entries.filter(
      (e) => e.id !== undefined && ids.includes(e.id),
    );
  };
  /** Runs `then` on the request of that id, or says it is gone. */
  const withRequest = async (id: number, then: (w: Whole) => void) => {
    const w = await whole(id);
    if (w) then(w);
    else answer({ ok: false, text: NO_REQUEST });
  };

  /** Where the op writes a HAR for a person, and what moves it where it goes once the op said it was written. */
  const har = (stamp: string, file?: string) => {
    const made = saves.madeAt(stamp);
    return {
      made,
      keep: (data: Record<string, unknown>, said: string) => {
        if (!data.saved) return false;
        saves.deliver({ stamp, file }, made, file ? SAVED : said, true);
        return true;
      },
    };
  };

  /** One request whole, as the op's lines have it, with what its source adds: cleaned, unless the person asked otherwise. */
  return {
    /** One request whole, of the capture that runs or of the one kept; none where it is gone. */
    whole,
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

    /**
     * A rule that answers the request's address as the server did, as its line, for the person to set or change; with
     * `set`, a path into its JSON, one that lets the server answer and changes that value alone.
     */
    mockFrom: (id: number, set?: string) =>
      withRequest(id, ({ entry, detail }) => {
        if (set !== undefined) {
          told(ruleLine(setLine({ entry, detail }, set, clean)));
          return;
        }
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
    keptEntries: stopped.keptEntries,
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
    async save(to: SaveTo, text = 'Saved to the Desktop') {
      const said = to.file ? SAVED : text;
      if (!captures.read(device.serial) && stopped.kept()) {
        saves.deliver(to, stopped.keptFile, said, false);
        return;
      }
      const { made, keep } = har(to.stamp, to.file);
      const { answer: told, data } = await op({ action: 'read', save: made, overwrite: true });
      if (data?.saved) keep(data, said);
      else answer(told);
    },

    /** A few of its requests as a HAR of their own, by their ids. */
    async saveSome(to: SaveTo, ids: readonly number[]) {
      if (!captures.read(device.serial) && stopped.kept()) {
        const places = stopped.placesOf(ids);
        if (places) await saves.someOf(stopped.keptFile, places, to);
        else answer({ ok: false, text: NO_REQUEST });
        return;
      }
      if (!saves.named(ids)) return;
      const made = saves.madeAt(to.stamp);
      const {
        answer: told,
        data,
        code,
      } = await op({ action: 'read', ids, save: made, overwrite: true });
      if (data?.saved) await saves.some(to, made, ids.length);
      else answer(code === 'NOT_FOUND' ? { ok: false, text: NO_REQUEST } : told);
    },
  };
}
