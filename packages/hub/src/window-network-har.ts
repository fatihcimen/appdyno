import { statSync } from 'node:fs';
import { basename } from 'node:path';
import type { NetworkEntry, ViewerControl, ViewerTold } from '@appdyno/core';
import {
  CUT_SHORT,
  harFind,
  openHar,
  redactNetwork,
  shownEntry,
  spreadOf,
  TWO_LISTS,
  wentWrong,
  whereLook,
  type HarFile,
  type Policy,
} from '@appdyno/ops';
import { toldApart } from './window-network-apart.js';
import { wholesOfFile } from './window-network-cells.js';
import type { CopyForm } from './window-network-copy.js';
import { fitsIn, type Sought, soughtOf } from './window-network-find.js';
import { type Comparing, NO_REQUEST, type networkShows } from './window-network-shows.js';
import { marksBeside, marksRead, putMark, type Marks } from './window-network-marks.js';
import { networkSaves, type SaveTo } from './window-network-save.js';

export const HAR_OPENED = 'The HAR file is open';
export const HAR_EMPTY = 'That HAR file holds no request';
export const HAR_UNREAD = 'That file could not be read as a HAR';
export const HAR_CUT = 'The file is incomplete. Some requests may be missing.';
export const HAR_LONG = 'Some requests are too long to show.';
export const HAR_TWO = 'The file has two lists of requests. Only the first is shown.';
export const HAR_CHANGED = 'The HAR file changed since it was opened. Open it again';
/** What a person reads of a list that is not whole, by what an agent hears of it. */
const NOTES: Record<string, string> = { [CUT_SHORT]: HAR_CUT, [TWO_LISTS]: HAR_TWO };

/** When a file's requests began, as a capture's counts say it of its own; none where they do not say. */
const spreadIn = (entries: (NetworkEntry & { graphqlErrors?: boolean })[]) => {
  const spread = spreadOf(entries, (e) => wentWrong(e, e.graphqlErrors === true));
  return spread ? { spread } : {};
};

/** What says a file is as it was: its size and when it changed; none where it is gone. */
const stampOf = (file: string) => {
  const s = statSync(file, { throwIfNoEntry: false });
  return s ? `${s.size} ${s.mtimeMs}` : undefined;
};

/** What is looked in of a capture kept past its stop: its file, the id of the request at each place there, and its list. */
export type KeptSearch = {
  file: string;
  ids: unknown[];
  /** Every request a search is of, as its list had it. */
  all: () => (NetworkEntry & { id: number })[];
  /** The requests past the list that match, `inside` those that hold each word, by their ids; and how many do in all. */
  found(
    asked: Sought,
    inside: Record<string, string>[],
    fits: ((e: NetworkEntry) => boolean) | undefined,
  ): { found: unknown[]; matched?: number; others?: number };
};

/** A file's requests as a list has them: cleaned, each with the type of what came back. */
const listedIn = ({ entries, typed }: HarFile, clean: (text: string) => string) =>
  entries.map((e) => {
    const mime = typed(e);
    return { ...shownEntry(e, clean), ...(mime && { mime }) };
  });

type HarWhole = NonNullable<Awaited<ReturnType<HarFile['whole']>>>;

/** What a file has of a request beside its texts: its phases, and the bytes of an answer that is no text. */
const besides = ({ timings, bytes }: HarWhole, real: boolean) => ({
  har: true,
  ...(timings && { timings }),
  // nothing in bytes can be hidden: without real values there is only that they are there
  ...(bytes && (real ? { responseBytes: bytes } : { responseCoded: true })),
});

/** What a request is known by at its place: a kept capture's go by their own ids, which their places in its file are not. */
const idIn = (kept: KeptSearch | undefined) => (place: number) => {
  const id = kept?.ids[place];
  return typeof id === 'number' ? id : place;
};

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
  shows: Pick<
    ReturnType<typeof networkShows>,
    'showWhole' | 'showMessages' | 'showCopied' | 'showCompared'
  >,
) {
  let open:
    | ({ file: string; stamp: string; count: number; kept: Set<number>; marks: Marks } & Pick<
        HarFile,
        'whole' | 'entries'
      >)
    | undefined;
  /** The file asked for last, which another, or the window's close, takes the place of while it is read. */
  let asking: object | undefined;
  /** The search asked last, which any later one, and the file's close, puts an end to. */
  let search: object | undefined;
  const clean = (text: string) => redactNetwork(policy, text);
  const saves = networkSaves(policy, answer);
  /** The file open, as it was opened; none, with why said, where it changed since: its places are other requests'. */
  const unchanged = () => {
    if (!open || stampOf(open.file) === open.stamp) return open;
    answer({ ok: false, text: HAR_CHANGED });
    return undefined;
  };
  /** Its requests by their places, each whole; none, with why said, where the file changed or one is not in it. */
  const read = async (ids: number[]) => {
    const of = unchanged();
    if (!of) return [];
    const found = await Promise.all(ids.map((id) => of.whole(id).catch(() => undefined)));
    // read for a file that closed meanwhile: another's request, or the capture's, goes by the same number
    if (open !== of) return [];
    // and one that changed as it was read gave what now lies there
    if (!unchanged()) return [];
    if (found.some((one) => !one)) {
      answer({ ok: false, text: NO_REQUEST });
      return [];
    }
    return found;
  };

  return {
    isOpen: () => open !== undefined,
    /** The requests of the file open, by their places, and one of them whole; none, with why said, where it changed. */
    entries: () => open?.entries ?? [],
    whole: async (id: number) => (await read([id]))[0],

    /**
     * The file's requests in the list, by their place in it, in place of the capture's, which the pane is told nothing
     * of meanwhile: what it was last told of it stands, its Stop question with it.
     */
    async show(file: string) {
      const mine = (asking = {});
      const stamp = stampOf(file);
      const read = stamp === undefined ? undefined : await openHar(file).catch(() => undefined);
      if (asking !== mine) return;
      if (stamp === undefined || !read) {
        answer({ ok: false, text: HAR_UNREAD });
        return;
      }
      const { named, lacks } = read;
      const note = lacks && (NOTES[lacks] ?? HAR_LONG);
      const entries = listedIn(read, clean);
      if (entries.length === 0) {
        answer({ ok: false, text: note ?? HAR_EMPTY });
        return;
      }
      open = {
        file,
        stamp,
        whole: read.whole,
        entries: read.entries,
        count: entries.length,
        kept: new Set(),
        marks: marksRead(read.marks, clean),
      };
      search = undefined;
      answer({ ok: true, text: HAR_OPENED });
      const told = toldApart(entries, named);
      tell({
        har: basename(file),
        entries: told,
        total: entries.length,
        ...marksBeside(open.marks),
        ...spreadIn(told),
        ...(note && { note }),
      });
    },

    /** Some of them for the columns of the list; none of a file that changed, which is not said again with each. */
    wholes: wholesOfFile(
      () => open,
      (of: { file: string; stamp: string }) => stampOf(of.file) === of.stamp,
    ),

    /** One of its requests whole, its headers, bodies and phases as the file has them. */
    async detail(id: number, real = false) {
      const [one] = await read([id]);
      if (one) shows.showWhole(id, one, real, besides(one, real));
    },

    /** A socket's messages, as a capture's are read. */
    async messages(id: number, words?: string) {
      const [one] = await read([id]);
      if (one) shows.showMessages(id, one, words);
    },

    /** One of its requests as code, as one of a capture's is copied. */
    async copy(id: number, form: CopyForm, real = false) {
      const [one] = await read([id]);
      if (one) shows.showCopied(one, form, real);
    },

    /**
     * Two of its requests compared, the one made first as what was: a file may list them in another order, by the times
     * they began at, where a capture numbers them as they begin and says when each ended.
     */
    async compare({ id, diff, ...how }: Comparing) {
      const [was, now] = await read([diff, id]);
      if (!was || !now) return;
      const madeAt = ({ entry }: typeof was) => Date.parse(entry.at ?? '');
      if (madeAt(now) < madeAt(was)) shows.showCompared({ ...how, id: diff, diff: id }, now, was);
      else shows.showCompared({ ...how, id, diff }, was, now);
    },

    /**
     * What a person looks for, in the headers and bodies no line of the list holds: which requests hold each word, and
     * in which part, for the window to list beside those its lines find; and which are as their conditions ask. Of a
     * capture kept past its stop the window has the latest alone: those that match before them are told with it.
     */
    async find(sought: Sought, kept?: KeptSearch) {
      const { words = '', failed, where } = sought;
      const asked = words.trim().split(/\s+/).filter(Boolean);
      const mine = (search = asked.length > 0 || where || (kept && failed) ? {} : undefined);
      if (!mine) return;
      const of = kept ?? unchanged();
      const idAt = idIn(kept);
      const all = kept?.all() ?? (open?.entries ?? []).map((e, at) => ({ ...e, id: at }));
      const look = where && whereLook(where, clean);
      const byId = new Map(look?.deep ? all.map((e) => [e.id, e]) : []);
      // null where the file could not be read, which is not that nothing in it matches
      const found =
        asked.length === 0 && !look?.deep
          ? { inside: [], bare: 0 }
          : of &&
            (await harFind(
              of.file,
              asked,
              clean,
              () => search === mine,
              (at, d) => {
                const e = byId.get(idAt(at));
                if (e) look?.take(e, d);
              },
            ).catch(() => null));
      if (search !== mine) return;
      // said as a search in a file that changed says it, and the search ends as that one does
      if (found === null) answer({ ok: false, text: HAR_UNREAD });
      const inside = (found?.inside ?? []).map((held) =>
        Object.fromEntries(Object.entries(held).map(([at, part]) => [idAt(Number(at)), part])),
      );
      tell({
        inside,
        ...kept?.found(sought, inside, look?.fits),
        ...(where && look && fitsIn(where, look, all, clean)),
        ...(found?.bare && { bare: found.bare }),
        ...(!found && { unread: true }),
        sought: { words, ...soughtOf({ failed: !!kept && !!failed, ...(where && { where }) }) },
      });
    },

    /** Requests of the file a person keeps, while it is open, or lets go: told by their ids, as its list has them all. */
    keep: (ids: readonly number[], on: boolean) => {
      if (!open) return;
      const { kept, count } = open;
      for (const id of ids) if (on && id < count) kept.add(id);
      if (!on) for (const id of ids) kept.delete(id);
      tell({ pins: [...kept].sort((a, b) => a - b) });
    },

    /** Some of them marked, in the list and in what is saved of it: the file itself stays as it is. */
    mark: (m: ViewerControl<'networkMark'>) => {
      if (open) tell(putMark(open.marks, m, clean, open.count));
    },

    /** A few of its requests in a HAR of their own, beside it. */
    saveSome: async (to: SaveTo, ids: readonly number[]) => {
      const of = unchanged();
      if (of) await saves.someOf(of.file, ids, to, ids.length, (_, at) => of.marks.get(at));
    },

    close: () => {
      open = search = asking = undefined;
    },
  };
}
