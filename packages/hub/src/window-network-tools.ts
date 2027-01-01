import { constants, copyFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { stateDir, type Device, type NetworkEntry } from '@appdyno/core';
import {
  captures,
  wayOf,
  openHar,
  shownEntry,
  type Capture,
  type HarFile,
  type Policy,
} from '@appdyno/ops';

import { wholesOf } from './window-network-cells.js';
import { capturedApart } from './window-network-apart.js';
import { type CopyForm } from './window-network-copy.js';
import { endedMeanwhile } from './window-network-ended.js';
import { errorsIn, hitsOf, MOST_FOUND, wordsOf } from './window-network-find.js';
import type { KeptSearch } from './window-network-har.js';
import { marksOf, type Marks } from './window-network-marks.js';
import { byId, networkSaves, SAVED, stampNow, type SaveTo } from './window-network-save.js';
import { type Comparing, NO_REQUEST, networkShows, type Whole } from './window-network-shows.js';
import { undoable } from './window-undo.js';

type Called = {
  answer: { ok: boolean; text: string };
  data: Record<string, unknown> | undefined;
  code?: string | undefined;
};

/** What is known of a capture past its end: when it began, and whether it kept headers and bodies. */
type Of = Pick<Capture, 'since' | 'bodies'>;

/**
 * A capture this window stopped, kept as the HAR its stop wrote, as clean as an agent's: when it began and whether it
 * kept headers and bodies, each request as the list had it, which a HAR holds less of, and its place in the file, by its id.
 */
function keptCapture(serial: string) {
  const keptFile = join(stateDir(), 'exports', `kept ${serial.replace(/[^\w.-]/g, '_')}.har`);
  let kept:
    | {
        of: Of;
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
      // a socket still open as the capture ended is in its list, and in no HAR
      if (!one) return listed && { entry: listed, detail: undefined };
      return listed?.timings
        ? { entry: listed, detail: one.detail }
        : { entry: listed ?? { ...one.entry, id }, detail: one.detail, timings: one.timings };
    },
    /** What the stop wrote to `keptFile`, kept with the list it told: its requests stay whole, and Save HAR saves them. */
    keep: async (data: Record<string, unknown>, entries: NetworkEntry[], of: Of) => {
      if (!data.saved) return;
      const file = await openHar(keptFile).catch(() => undefined);
      kept = {
        of,
        file,
        listed: new Map(entries.flatMap((e) => (e.id === undefined ? [] : [[e.id, e] as const]))),
        places: new Map(
          (file?.ids ?? []).flatMap((id, at) =>
            typeof id === 'number' ? [[id, at] as const] : [],
          ),
        ),
      };
    },
    /** One of its requests as a list has it; and where those of some ids are in its file, none where one is not of it. */
    entry: (id: number) => {
      const at = kept?.places.get(id);
      return kept?.listed.get(id) ?? (at === undefined ? undefined : kept?.file?.entries[at]);
    },
    placesOf: (ids: readonly number[]) => {
      if (ids.some((id) => !kept?.places.has(id) && !kept?.listed.has(id))) return undefined;
      return ids.flatMap((id) => kept?.places.get(id) ?? []);
    },
    /** The file it is kept in, and the id of the request at each place there. */
    looked: () => kept && { file: keptFile, ids: kept.file?.ids ?? [] },
    /** Every request of it, as its list had it where it had it, in their order. */
    all: () => {
      const { listed, places, file } = kept ?? {};
      const past = [...(places ?? [])].flatMap(([id, at]) => {
        const e = listed?.has(id) ? undefined : file?.entries[at];
        return e ? [{ ...e, id }] : [];
      });
      return [...past, ...[...(listed ?? [])].map(([id, e]) => ({ ...e, id }))].sort(
        (a, b) => a.id - b.id,
      );
    },
    /** The requests of the capture that is kept, as its list had them. */
    keptEntries: () => (kept ? [...kept.listed.values()] : undefined),
    /** Whether a stopped capture is kept, since when it was, and whether with its headers and bodies. */
    kept: () => kept?.of,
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

/** What was pinned of the capture before the one that runs, while it can still be saved. */
function pinsAside(
  stopped: ReturnType<typeof keptCapture>,
  saves: ReturnType<typeof networkSaves>,
  marks: () => Marks,
) {
  const aside = `${stopped.keptFile}.before`;
  const endAside = () => {
    rmSync(aside, { force: true });
  };
  return {
    /**
     * Those a person pinned of the capture that is kept, put aside as another begins and takes its place; how they are
     * saved after all goes with the start's answer, once. Nothing where none is pinned, or the file has none of them.
     */
    setAside: (ids: readonly number[]) => {
      const places = ids.length > 0 ? stopped.placesOf(ids) : undefined;
      if (!places?.length || !stopped.kept()) return undefined;
      copyFileSync(stopped.keptFile, aside, constants.COPYFILE_FICLONE);
      // the next capture numbers its own from the start
      const has = new Map(marks());
      return () =>
        undoable('networkStart', async ({ file }) => {
          await saves.someOf(aside, places, { stamp: stampNow(), file }, ids.length, byId(has));
          endAside();
        });
    },
    endAside,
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
  const { clean, showWhole, showMessages, showCopied, showCompared } = networkShows(
    policy,
    tell,
    answer,
  );
  const stopped = keptCapture(device.serial);
  const saves = networkSaves(policy, answer, () => marksOf(device.serial));
  const { setAside, endAside } = pinsAside(stopped, saves, () => marksOf(device.serial));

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
      keep: (said: string) => saves.deliver({ stamp, file }, made, file ? SAVED : said, true),
    };
  };

  /** One request whole, as the op's lines have it, with what its source adds: cleaned, unless the person asked otherwise. */
  return {
    /** One request whole, of the capture that runs or of the one kept; none where it is gone. */
    whole,
    /** Some of them at once, for the columns of the list. */
    wholes: wholesOf(device, stopped.whole),
    detail: (id: number, real = false) =>
      withRequest(id, (w) => showWhole(id, w, real, w.timings ? { timings: w.timings } : {})),
    /** A request read elsewhere than the capture, a HAR file's, shown as one of the capture's is. */
    showWhole,
    showMessages,

    /** The request as code that makes it again, in the form asked. */
    copy: (id: number, form: CopyForm, real = false) =>
      withRequest(id, (w) => {
        showCopied(w, form, real);
      }),
    /** The same of a HAR file's request. */
    showCopied,

    /**
     * What differs between two requests, the earlier first, as an agent's `read` `diff=` finds it and their headers with
     * it: each value hidden unless the person asked otherwise.
     */
    compare: async (asked: Comparing) => {
      const [was, now] = await Promise.all([whole(asked.diff), whole(asked.id)]);
      const from = captures.read(device.serial) ?? stopped.kept();
      showCompared({ ...asked, bodies: from?.bodies === true }, was, now);
    },
    /** Two requests read elsewhere than the capture, a HAR file's, compared as two of the capture's are. */
    showCompared,

    entries,
    setAside,
    keptFile: stopped.keptFile,
    keep: stopped.keep,
    kept: stopped.kept,
    keptEntries: stopped.keptEntries,
    /** What a search looks in of the capture that is kept, `lists` telling what a person cleared from its list. */
    keptSearch: (lists: (id: number) => boolean): KeptSearch | undefined => {
      const looked = stopped.looked();
      const of = stopped.kept();
      const all = () => stopped.all().filter((e) => lists(e.id));
      return (
        looked && {
          ...looked,
          all,
          found: ({ words, failed }, inside, fits) => {
            const asked = words?.trim() ? wordsOf(words) : [];
            const errors = errorsIn(device.serial, of);
            const { hits, told } = hitsOf(all(), asked, inside, clean, failed, errors, fits);
            const list = hits.slice(-MOST_FOUND).map((e) => shownEntry(e, clean));
            const { entries: found } = capturedApart(device.serial, of, { entries: list });
            return { found, ...told };
          },
        }
      );
    },
    forget: stopped.forget,
    /** The window closed: nothing of any capture stays. */
    end: () => {
      stopped.forget();
      endAside();
    },

    /**
     * A socket's or a stream's messages by the op an agent reads them with, `words` choosing among them as its
     * `contains` does: the latest the op gives, cleaned as an agent's. Of a capture that was stopped, as it was kept.
     */
    async messages(id: number, words?: string) {
      if (!captures.read(device.serial) && stopped.kept()) {
        await withRequest(id, (w) => {
          showMessages(id, w, words);
        });
        return;
      }
      const contains = words?.trim();
      const { answer: said, data } = await op({
        action: 'read',
        id,
        ...(contains && { contains }),
      });
      if (!data) {
        if (!(await endedMeanwhile(device.serial))) answer(said);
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
        await saves.deliver(to, stopped.keptFile, said, false);
        return;
      }
      const { made, keep } = har(to.stamp, to.file);
      const { answer: told, data } = await op({ action: 'read', save: made, overwrite: true });
      if (data?.saved) await keep(said);
      else answer(told);
    },

    /** A few of its requests as a HAR of their own, by their ids. */
    async saveSome(to: SaveTo, ids: readonly number[]) {
      if (!captures.read(device.serial) && stopped.kept()) {
        const places = stopped.placesOf(ids);
        if (places) await saves.someOf(stopped.keptFile, places, to, ids.length);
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
