import {
  fold,
  type Device,
  type NetworkEntry,
  type NetworkWhere,
  type ViewerTold,
} from '@appdyno/core';
import {
  captureDetail,
  captureFind,
  cleanConditions,
  graphqlParts,
  heardOperations,
  shownEntry,
  wayOf,
  wentWrong,
  whereLook,
  type Capture,
  type HeldIn,
} from '@appdyno/ops';

/** What a person looks for in the Network pane: by words, by what failed, by conditions, or by all of them. */
export type Sought = { words?: string; failed?: boolean; where?: NetworkWhere };

/** What a person looks for as a search is told with it: what is empty asks nothing. */
export const soughtOf = ({ words, failed, where }: Sought): Sought => ({
  ...(words?.trim() && { words }),
  ...(failed && { failed }),
  ...(where && { where }),
});

/** Which of the requests told fit the conditions asked, and those as a window may keep them. */
export const fitsIn = (
  where: NetworkWhere,
  look: Pick<ReturnType<typeof whereLook>, 'fits'>,
  told: (NetworkEntry & { id: number })[],
  clean: (text: string) => string,
) => ({
  fits: [...new Set(told.filter((e) => look.fits(e)).map((e) => e.id))],
  safe: cleanConditions(where.of, clean),
});

/** What a search is told with a read of the list: what it found of all the capture holds, and where it looked. */
type Finds = Pick<
  ViewerTold<'network'>,
  'sought' | 'matched' | 'others' | 'inside' | 'partly' | 'unread' | 'searching' | 'fits' | 'safe'
> & { found?: unknown[] };

/** The most requests a search tells past the list: as many as the list itself holds. */
export const MOST_FOUND = 200;
/** How many of a Flutter app's requests are read at once: its app is asked for each. */
const ASKED_AT_ONCE = 100;

const NUMBER = /^#\d+$/;
export const wordsOf = (words: string) => words.trim().split(/\s+/).map(fold);

/** What a request is known by without its headers and bodies, as the window's rows are matched by the same words. */
const lineOf = (e: NetworkEntry, wrong: boolean) =>
  [
    e.method ?? 'GET',
    e.url ?? e.host,
    e.status && `${e.status} ${Math.floor(e.status / 100)}xx`,
    wrong && 'failed problems',
    e.inFlight && 'in flight',
    e.how,
    e.error,
  ]
    .filter(Boolean)
    .join(' ');

/**
 * Which of a capture's requests hold every word asked, each in its line or where `held` says; with `failed`, of the
 * problems alone, those whose GraphQL answer holds errors among them, as `errors` knows. `known` is whether each word
 * was found somewhere: one no request holds may be a word the window alone knows, as its own language has it, and it
 * narrows by that itself. `matched` is how many do, told only where each word is known, and `others` how many
 * requests that are no problem do, where no problem does. `fits`: whether one is as a person's conditions ask.
 */
export function hitsOf<E extends NetworkEntry & { id: number }>(
  all: E[],
  asked: string[],
  held: Record<string, unknown>[],
  clean: (text: string) => string,
  failed = false,
  errors: (e: NetworkEntry) => boolean = () => false,
  fits: (e: E) => boolean = () => true,
) {
  const wrong = all.map((e) => wentWrong(e, errors(e)));
  const lines = all.map((e, at) => {
    const line = lineOf(e, wrong[at] === true);
    const raw = fold(line);
    // what is hidden finds nothing, and is taken out only of a line that has a word
    const shown = asked.some((w) => raw.includes(w)) ? fold(clean(line)) : '';
    return asked.map((w, i) =>
      // `#12` is that request alone, and no part of 120
      NUMBER.test(w) ? w === `#${e.id}` : shown.includes(w) || held[i]?.[e.id] !== undefined,
    );
  });
  const known = asked.flatMap((_, i) => (lines.some((has) => has[i]) ? [i] : []));
  const any = known.length > 0 || asked.length === 0;
  const holding = all.filter((e, at) => any && known.every((i) => lines[at]?.[i]) && fits(e));
  const problems = new Set(all.filter((_, at) => wrong[at]));
  const hits = failed ? holding.filter((e) => problems.has(e)) : holding;
  const others = asked.length > 0 && hits.length === 0 ? holding.length : 0;
  const told = known.length === asked.length && {
    matched: hits.length,
    ...(others > 0 && { others }),
  };
  return { hits, told };
}

/** Whether a request's GraphQL answer holds errors, as the reads of its capture heard; none where nothing is known. */
export const errorsIn = (serial: string, c: Pick<Capture, 'since'> | undefined) => {
  const heard = c && heardOperations(serial, c.since);
  return (e: NetworkEntry) => graphqlParts(heard?.(e)).errors;
};

/**
 * What a person looks for in a capture that runs: in each request's address and status, and in its headers and bodies
 * where the capture keeps them, past the latest the list holds. Told with each read of the list, as requests come.
 */
export function paneFind(device: Device, clean: (text: string) => string) {
  let sought: Sought = {};
  let look: ReturnType<typeof captureFind> | undefined;
  let fitting: ReturnType<typeof whereLook> | undefined;
  /** What `sought` finds of what the capture holds now, as the pane is told it; none where a person looks for nothing. */
  const among = async (
    c: Capture,
    data: Record<string, unknown>,
    /** Whether a request is one of the list, as those before a clear are not. */
    lists: (id: number) => boolean,
  ): Promise<Finds> => {
    const mine = sought;
    const { words, failed, where } = mine;
    if (!words && !where) {
      const counts = data.counts as { failed?: number } | undefined;
      return failed
        ? {
            sought: mine,
            found: (data.failing as unknown[] | undefined) ?? [],
            matched: counts?.failed,
          }
        : {};
    }
    const asked = words ? wordsOf(words) : [];
    // taken before anything is waited for: what is asked meanwhile has a search of its own
    const search = c.bodies ? look : undefined;
    const judged = fitting;
    const way = wayOf({ device }, c);
    const read = await way?.read(c.handle ?? {}, true).catch(() => undefined);
    if (!read) return { sought: mine, found: [], unread: true };
    const all = read.entries.map((e, i) => ({ ...e, id: e.id ?? i })).filter((e) => lists(e.id));
    // the list stands whatever becomes of the search: bodies that cannot be read are said not to have been looked in
    const inside = await search?.(all, captureDetail({ device }, c), {
      ...(c.via === 'dart' && { atOnce: ASKED_AT_ONCE }),
      going: () => sought === mine,
    }).catch(() => null);
    const held: Record<number, HeldIn>[] = inside?.inside ?? [];
    const { hits, told: many } = hitsOf(
      all,
      asked,
      held,
      clean,
      failed,
      errorsIn(device.serial, c),
      judged?.fits,
    );
    const found = hits.slice(-MOST_FOUND).map((e) => shownEntry(e, clean));
    const listed = [data.entries, data.inFlight].flatMap(
      (of) => (of as NetworkEntry[] | undefined) ?? [],
    );
    const told = new Set([...listed, ...found].map((e) => String(e.id)));
    return {
      sought: mine,
      found,
      ...many,
      ...(where &&
        judged &&
        fitsIn(
          where,
          judged,
          all.filter((e) => told.has(String(e.id))),
          clean,
        )),
      ...(inside === null && { unread: true }),
      ...(inside && {
        inside: held.map((of) =>
          Object.fromEntries(Object.entries(of).filter(([id]) => told.has(id))),
        ),
        ...(inside.partly > 0 && { partly: inside.partly }),
        ...(inside.more && { searching: true }),
      }),
    };
  };
  return {
    among,
    /** What a person now looks for, in place of what they did. */
    ask: (asked: Sought) => {
      const { words, where } = (sought = soughtOf(asked));
      fitting = where && whereLook(where, clean);
      const deep = fitting?.deep ? fitting.take : undefined;
      look = words || deep ? captureFind(words ? wordsOf(words) : [], clean, deep) : undefined;
    },
    /** Another capture runs, which numbers its requests anew: nothing is looked for in it yet. */
    forget: () => {
      sought = {};
      look = fitting = undefined;
    },
  };
}
