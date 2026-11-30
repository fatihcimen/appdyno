import { sleep } from '@appdyno/core';
import { DeviceError, type Tree, type WireNode } from '@appdyno/protocol';
import { wholeLocaleParts } from './manage.js';
import {
  byId,
  centre,
  inRow,
  notOnPage,
  opens,
  said,
  seek,
  type Path,
  type SettingsHands,
} from './settings-app.js';

/**
 * The whole iPhone's language and region, in Settings' Language & Region as a person sets them, read on iOS 27.2's
 * Settings: each language's row has its tag as its id (`en-TR`), whose region follows the phone's; the region's row has
 * the id LOCALE and the region's name in the phone's language; the rows of Add Language and Select Region have only
 * words. Every change asks first, and once answered the phone restarts: Settings comes back on the page.
 */

/** A language's id as its row has it: a BCP 47 tag. Settings' own ids are capitals, its symbols' have dots. */
const LANGUAGE_ID = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
/** A tag's region, as Settings ends a language's id with the phone's. */
const REGION_END = /-([A-Z]{2}|\d{3})$/;
const REGION_ROW = 'LOCALE';
const ADD_ROW = 'ADD_PREFERRED_LANGUAGE';

/** A tag without the region Settings ends it with. */
export const languageOf = (id: string) => id.replace(REGION_END, '');

/** The languages the page lists, first the phone's, by their rows' ids. */
export const languagesOn = (t: Tree) => [
  ...new Set(t.nodes.flatMap((n) => (n.id && LANGUAGE_ID.test(n.id) ? [n.id] : []))),
];

/** Today's region codes: an old one, as DD or UK, has a name of a region another code holds now. */
const CODES = Array.from({ length: 26 * 26 }, (_, i) =>
  String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26)),
).filter((code) => Intl.getCanonicalLocales(`und-${code}`)[0] === `und-${code}`);
const folded = (words: string, lang: string) =>
  words.normalize('NFC').toLocaleLowerCase(lang).trim();
const regionNames = new Map<string, Map<string, string>>();

/** A region's name in a language, as Settings lists it there, by the names Unicode's data gives. */
export const regionName = (code: string, lang: string) =>
  new Intl.DisplayNames([lang], { type: 'region', fallback: 'none' }).of(code);

/** The region a name in `lang` is of, by its long name or its short one (ABD, UK); undefined where it names none. */
export function regionCode(name: string, lang: string) {
  let names = regionNames.get(lang);
  if (!names) {
    names = new Map();
    const short = new Intl.DisplayNames([lang], {
      type: 'region',
      style: 'short',
      fallback: 'none',
    });
    for (const code of CODES)
      for (const said of [short.of(code), regionName(code, lang)])
        if (said) names.set(folded(said, lang), code);
    regionNames.set(lang, names);
  }
  return names.get(folded(name, lang));
}

/** A language's own name for itself, as Add Language lists it first in its row. */
export const autonym = (lang: string) =>
  new Intl.DisplayNames([lang], { type: 'language', fallback: 'none' }).of(lang);

/** The page, once it shows its languages and its region's row. */
async function page(h: SettingsHands) {
  await h.open('language_region');
  return (await seek(h, byId(REGION_ROW), 'Region row')).tree;
}

/**
 * The phone's region, by its row's words in the phone's language: a word that names a region is it. Else the region
 * its first language's id ends with, which follows the phone's.
 */
export function regionOn(t: Tree) {
  const ids = languagesOn(t);
  const lang = ids[0] ?? 'en';
  const row = t.nodes.find((n) => n.id === REGION_ROW);
  const words = row
    ? [row.t, ...(row.d?.split(', ') ?? []), ...t.nodes.filter((n) => inRow(n, row)).map(said)]
    : [];
  for (const w of words) {
    const code = w && regionCode(w, lang);
    if (code) return code;
  }
  return REGION_END.exec(ids[0] ?? '')?.[1];
}

/**
 * The whole phone's locale as `set` takes it back, as a simulator's reads: its first language with its region, and the
 * languages after it where they are more than that one.
 */
export function wholeOn(t: Tree) {
  const ids = languagesOn(t);
  const region = regionOn(t);
  if (!ids[0] || !region) throw notOnPage('language or region on Language & Region', t);
  const locale = `${languageOf(ids[0])}_${region}`;
  return ids.join() === locale.replace('_', '-')
    ? locale
    : `${locale} (languages ${ids.join(', ')})`;
}

export async function readWhole(h: SettingsHands) {
  return wholeOn(await page(h));
}

/**
 * The button of a question Settings asks that goes ahead: on top where they stand one over another, as Cancel is
 * last there, and on the right where they stand side by side, as Cancel is first. `nth` takes a later one from the top.
 */
export function goesAhead(t: Tree, nth = 0): WireNode | undefined {
  const alert = t.nodes.find((n) => n.c === 'Alert' || n.c === 'Sheet');
  if (!alert) return undefined;
  const [l, top, r, bottom] = alert.b;
  const buttons = t.nodes
    .filter(
      (n) => n.c === 'Button' && n.b[0] >= l && n.b[2] <= r && n.b[1] >= top && n.b[3] <= bottom,
    )
    .sort((a, b) => a.b[1] - b.b[1] || b.b[0] - a.b[0]);
  return buttons[nth];
}

/** How long a question is waited for after the touch that brings it. */
const ASKS = 6;
const ASK_MS = 500;

async function answer(h: SettingsHands, nth = 0) {
  for (let look = 0; look < ASKS; look++) {
    const t = await h.read();
    const button = goesAhead(t, nth);
    if (button) return button;
    await sleep(ASK_MS);
  }
  return undefined;
}

/** A question answered, after which the phone restarts. */
async function restartBy(h: SettingsHands, what: string) {
  const button = await answer(h);
  if (!button) throw notOnPage(`question for ${what}`, await h.read());
  await h.restarting(centre(button));
}

/**
 * The navigation bar's last button, Edit and then Done, the back button aside; where an iPhone of two screens puts the
 * bar's buttons in a column right of every row, its lowest, as iPhone Duo stands Done under Cancel there. A page slid
 * off to the left, as General is while Language & Region comes in, stays in the tree: what stands outside the window is
 * none.
 */
export const barButton = (t: Tree) => {
  const bar = t.nodes.find((n) => n.c === 'NavigationBar');
  const [left, , right] = t.windows[0]?.b ?? [0, 0, Infinity, 0];
  const shown = t.nodes.filter(
    (n) => n.c === 'Button' && n.id !== 'BackButton' && centre(n).x >= left && centre(n).x <= right,
  );
  const inBar = shown.filter((n) => bar && inRow(n, bar)).sort((a, b) => b.b[0] - a.b[0]);
  const edge = Math.max(...t.nodes.filter((n) => n.c === 'Cell').map((r) => r.b[2]));
  return inBar[0] ?? shown.filter((n) => n.b[0] >= edge).sort((a, b) => b.b[1] - a.b[1])[0];
};

/** A row's controls, left to right: in Edit, its Remove first, then the Delete it brings, its handle last. */
const controls = (t: Tree, row: WireNode) =>
  t.nodes
    .filter((n) => n.c === 'Button' && inRow(n, row) && n.b[2] - n.b[0] < (row.b[2] - row.b[0]) / 2)
    .sort((a, b) => a.b[0] - b.b[0]);

const rowOf = (t: Tree, id: string) =>
  t.nodes.find((n) => n.id === id && n.c === 'Cell') ?? t.nodes.find((n) => n.id === id);

/** Its region: its name in the phone's language looked for in Select Region, which is in the order of that language. */
async function setRegion(h: SettingsHands, t: Tree, code: string) {
  const lang = languagesOn(t)[0] ?? 'en';
  const name = regionName(code, lang);
  if (!name) throw new DeviceError('INVALID_ARGUMENT', `locale: ${code} is no region`);
  const row = await seek(h, byId(REGION_ROW), 'Region row');
  await opens(h, centre(row.node), row.tree.hash, 'Select Region');
  const order = new Intl.Collator(lang);
  const named = (n: WireNode) => n.c === 'StaticText' || n.c === 'Cell';
  // by the region its words name, whichever of its names Settings writes
  const find = (r: Tree) => {
    const rows = r.nodes.filter((n) => named(n) && regionCode(said(n), lang) === code);
    return rows.find((n) => n.c === 'Cell') ?? rows[0];
  };
  // the list opens at the region it has: one later in its order than the lowest region shown is further down, its
  // section letters aside
  const toward = (r: Tree) => {
    const shown = r.nodes
      .filter((n) => named(n) && regionCode(said(n), lang))
      .sort((a, b) => a.b[1] - b.b[1]);
    const last = shown.at(-1);
    return last === undefined ? true : order.compare(name, said(last)) > 0;
  };
  const { node } = await seek(h, find, `region ${name}`, toward);
  await h.tap(centre(node));
  await restartBy(h, `region ${name}`);
}

/** A language added from Add Language, by its own name: as the phone's language, or after it. */
async function addLanguage(h: SettingsHands, lang: string, first: boolean) {
  const name = autonym(lang);
  if (!name) throw new DeviceError('INVALID_ARGUMENT', `locale: ${lang} is no language`);
  const row = await seek(h, byId(ADD_ROW), 'Add Language row');
  await opens(h, centre(row.node), row.tree.hash, 'Add Language');
  const find = (t: Tree) => {
    const rows = t.nodes.filter((n) => {
      const words = folded(said(n), lang);
      return words === folded(name, lang) || words.startsWith(`${folded(name, lang)}, `);
    });
    return rows.find((n) => n.c === 'Cell') ?? rows[0];
  };
  const { node } = await seek(h, find, `language ${name} in Add Language`);
  await h.tap(centre(node));
  // it asks which is to be the phone's language: the one added first, the one it had second, Cancel last
  const button = await answer(h, first ? 0 : 1);
  // keeping the phone's language restarted iPhone Duo too, its runner with it
  if (button) await h.restarting(centre(button), !first);
}

/** In Edit, each row's Remove and then the Delete it brings: the Done button, the caller's to touch. */
async function removeRows(h: SettingsHands, ids: string[], page: string) {
  // the page is read as it comes in, before its bar has its buttons
  const { node: edit } = await seek(h, barButton, `Edit button on ${page}`);
  await h.tap(centre(edit));
  for (const id of ids) {
    // each where it stands clear, as a long list holds its last rows below the screen
    const { node: row, tree } = await seek(h, (t) => rowOf(t, id), `row ${id}`);
    const remove = controls(tree, row)[0];
    if (!remove) throw notOnPage(`Remove control of ${id}`, tree);
    await h.tap(centre(remove));
    const now = await h.read();
    // its Remove slid away to the left, and Delete stands rightmost
    const del = controls(now, row).at(-1);
    if (!del) throw notOnPage(`Delete button of ${id}`, now);
    await h.tap(centre(del));
  }
  return (await seek(h, barButton, `Done button on ${page}`)).node;
}

async function removeLanguages(h: SettingsHands, ids: string[]) {
  const done = await removeRows(h, ids, 'Language & Region');
  // a question may come first, or the restart at once
  await h.restarting(centre(done), true);
  const button = await answer(h);
  if (button) await h.restarting(centre(button));
}

/** A language's row dragged by its handle to where `to`'s row stands. */
async function moveLanguage(h: SettingsHands, t: Tree, id: string, to: string) {
  const row = rowOf(t, id);
  const target = rowOf(t, to);
  const handle = row && controls(t, row).at(-1);
  if (!row || !target || !handle) throw notOnPage(`handle of ${id}`, t);
  const { x, y } = centre(handle);
  const end = target.b[1] + 4;
  const path: Path = [
    { x, y, t: 0 },
    { x, y, t: 300 },
    { x, y: (y + end) / 2, t: 700 },
    { x, y: end, t: 1100 },
    { x, y: end, t: 1500 },
  ];
  await h.drag(path);
  await restartBy(h, `moving ${id}`);
}

/** How many changes a set makes at most: a region, an added language, a removal, and a move for each language. */
const STEPS = 12;
/** A locale as `set` takes it: a language, its script, and a region, `-` or `_` between. */
const TAG = /^([a-z]{2,3}(?:[-_][A-Z][a-z]{3})?)(?:[-_]([A-Z]{2}|\d{3}))?$/;

/**
 * A listed language Settings could not add, before anything changes: one it adds takes the phone's region, so another
 * region's that the phone has not got now, as en-GB on a phone in Türkiye, could never be made.
 */
function refuseUnaddable(t: Tree, languages: string[] | undefined, region: string | undefined) {
  const ids = languagesOn(t);
  const target = region ?? regionOn(t);
  const foreign = languages
    ?.map((l) => l.replace('_', '-'))
    .find(
      (id) =>
        !ids.includes(id) &&
        REGION_END.exec(id)?.[1] !== undefined &&
        REGION_END.exec(id)?.[1] !== target,
    );
  if (foreign)
    throw new DeviceError(
      'UNSUPPORTED',
      `locale: Settings adds a language with the phone's region, ${target ?? 'its own'}, so ${foreign}, which this phone has not got, cannot be made`,
    );
}

/**
 * Sets the whole phone's language and region as `value` gives them, as a simulator's are set: a locale, as `tr-TR`,
 * makes its language the phone's one language and its region the phone's; a value as `readWhole` reads, with its
 * languages, makes the list that one. Each step reads the page first, so a set that finds it done changes nothing, and
 * one cut off by a lock goes on from where it was.
 */
export async function setWhole(h: SettingsHands, value: string) {
  const { locale, languages } = wholeLocaleParts(value);
  const tag = TAG.exec(locale.trim());
  if (!tag?.[1])
    throw new DeviceError('INVALID_ARGUMENT', `locale: a language such as tr-TR, not ${value}`);
  if (languages === 'none')
    throw new DeviceError('INVALID_ARGUMENT', 'locale: an iPhone has at least one language');
  const region = tag[2];
  for (let step = 0; step < STEPS; step++) {
    const t = await page(h);
    if (step === 0) refuseUnaddable(t, languages, region);
    if (region && regionOn(t) !== region) {
      await setRegion(h, t, region);
      continue;
    }
    // each as Settings lists it, ended with the phone's region where it names none
    const now = regionOn(t) ?? '';
    const want = (languages ?? [locale]).map((l) => {
      const id = l.replace('_', '-');
      return REGION_END.test(id) ? id : `${id}-${now}`;
    });
    const ids = languagesOn(t);
    const missing = want.findIndex((id) => !ids.includes(id));
    if (missing >= 0) {
      await addLanguage(h, languageOf(want[missing] ?? ''), missing === 0);
      continue;
    }
    const extra = ids.filter((id) => !want.includes(id));
    if (extra.length > 0) {
      await removeLanguages(h, extra);
      continue;
    }
    const wrong = want.findIndex((id, i) => ids[i] !== id);
    if (wrong < 0) return;
    await moveLanguage(h, t, want[wrong] ?? '', ids[wrong] ?? '');
  }
  throw new DeviceError(
    'UNSUPPORTED',
    `Language & Region did not come to ${value} in ${STEPS} changes: it reads ${wholeOn(await page(h))}`,
  );
}

/**
 * The Keyboards page under General's Keyboard, read on iOS 27.2.1: each keyboard's row has its identifier as its id, as
 * `tr_TR@sw=Turkish-Q;hw=Automatic`, and the list ends with Add New Keyboard's row. A language added brings its keyboard
 * there, which its removal leaves.
 */
const KEYBOARDS = 'prefs:root=General&path=Keyboard/KEYBOARDS';
const ADD_KEYBOARD = 'AddNewKeyboard';
/** The identifier of a keyboard of iOS's own, the only kind a language brings: another app's is left as it is. */
const KEYBOARD_ID = '@sw=';

/** The phone's keyboards, by their identifiers as the page lists them, gathered from its top to Add New Keyboard. */
export async function readKeyboards(h: SettingsHands) {
  if (!h.link)
    throw new DeviceError(
      'UNSUPPORTED',
      'the Keyboards page opens by its link, which this device takes none of',
    );
  await h.link(KEYBOARDS);
  const ids = new Set<string>();
  const { tree } = await seek(
    h,
    (t) => {
      for (const n of t.nodes) if (n.c === 'Cell' && n.id?.includes(KEYBOARD_ID)) ids.add(n.id);
      return byId(ADD_KEYBOARD)(t);
    },
    'Add New Keyboard row',
  );
  // a phone has one at least: none read is a page not read, which a put back would take for none to keep
  if (ids.size === 0) throw notOnPage('keyboard row', tree);
  return [...ids].join(', ');
}

/**
 * Takes off each keyboard `value` does not list, as a person does in Edit: one it lists and the phone has not got is
 * not added.
 */
export async function keepKeyboards(h: SettingsHands, value: string) {
  const keep = value.split(', ').filter(Boolean);
  if (keep.length === 0)
    throw new DeviceError('INVALID_ARGUMENT', 'keyboards: the identifiers to keep, as read');
  const extra = (await readKeyboards(h)).split(', ').filter((id) => !keep.includes(id));
  if (extra.length === 0) return;
  await h.tap(centre(await removeRows(h, extra, 'Keyboards')));
}
