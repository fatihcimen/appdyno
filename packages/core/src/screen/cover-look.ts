import type { Device } from '../device.js';
import { decodePng, type Image } from '../png.js';
import type { LookBoxes } from './cover.js';
import { lookIn } from './cover-picture.js';
import { familyOf, type Rect, type UiElement } from './elements.js';
import type { Screen } from './index.js';

/** How many elements' verdicts are kept: a session goes back and forth between a few screens. */
const KEPT = 512;

/** The longest side of the picture a look takes: words 18 sp high on a 1080 x 2400 screen stay some 15 pixels high. */
const PICTURE_PX = 800;

/** The picture a look takes of a device, a small PNG by the agent that read its tree. */
export const coverPicture = async (device: Pick<Device, 'screenshot'>) =>
  (await device.screenshot({ format: 'png', maxPx: PICTURE_PX })).data;

/** One element for a picture to tell of: `key` its element, place and the view over it, `by` that view. */
export type CoverLook = { ref: string; rect: Rect; key: string; by: string } & LookBoxes;

/** How much of an element must lie beside what the view over it draws for a picture to tell of it by itself. */
const BESIDE = 0.25;

const shows = (e: UiElement | undefined): e is UiElement & { rect: Rect } =>
  !!e?.rect && e.visible !== false && e.rect.width > 0 && e.rect.height > 0;

/**
 * By index, what each of `maybe` may be hidden under of the view over it: the boxes that view draws in, as a page's
 * drawing, title and buttons, its elements that hold no other. None as large as the view itself, which tells of no place.
 */
export function drawnBy(elements: UiElement[], maybe: ReadonlyMap<number, number>) {
  if (!maybe.size) return new Map<number, LookBoxes>();
  const { descendants } = familyOf(elements);
  const boxes = new Map<number, Rect[]>();
  const of = (by: number): Rect[] => {
    const known = boxes.get(by);
    if (known) return known;
    const whole = elements[by]?.rect;
    const under = descendants(by).filter((d) => shows(elements[d]));
    const holders = new Set(under.map((d) => elements[d]?.parent));
    const found = under.flatMap((d) => {
      const r = elements[d]?.rect;
      const fills = !!r && !!whole && r.width >= whole.width && r.height >= whole.height;
      return r && !fills && !holders.has(d) ? [r] : [];
    });
    boxes.set(by, found);
    return found;
  };
  return new Map(
    [...maybe].map(([i, by]) => {
      const view = elements[by]?.rect;
      return [i, { drawn: of(by), ...(view && { view }) }] as const;
    }),
  );
}

/**
 * What a picture tells of one, blank over its box and where its own words lie: words seen there, however few of the box,
 * are something shown. Where the view over it draws something there, by what lies beside that; `untold` where too little
 * does.
 */
function toldOf(img: Image, w: number, a: CoverLook): 'nothing' | 'seen' | 'untold' {
  const lookAt = (over: Rect[] | undefined) => {
    const at = (r: Rect) => lookIn(img, r, img.width / w, over, a.view);
    const { empty, free } = at(a.rect);
    return { empty: empty && (!a.words || at(a.words).empty), free };
  };
  if (lookAt(a.over).empty) return 'nothing';
  if (!a.drawn?.length) return 'seen';
  const { empty, free } = lookAt(a.drawn);
  if (free < BESIDE) return 'untold';
  return empty ? 'nothing' : 'seen';
}

/**
 * Which of `of` a picture shows nothing of. One it tells too little of lies under what the view over it draws: hidden
 * where that view hides two others or more, those known `shut` counted, and shows none, as a page that has a ground does.
 */
function hiddenIn(
  img: Image | undefined,
  w: number,
  of: CoverLook[],
  known: { shut?: CoverLook[] | undefined; seen: CoverLook[] },
): (a: CoverLook) => boolean {
  if (!img) return () => false;
  const told = new Map(of.map((a) => [a, toldOf(img, w, a)] as const));
  const saying = (what: string) => of.filter((a) => told.get(a) === what);
  const shut = [...saying('nothing'), ...(known.shut ?? [])];
  const seen = [...saying('seen'), ...known.seen];
  const hides = (by: string) =>
    shut.filter((a) => a.by === by).length > 1 && !seen.some((a) => a.by === by);
  return (a) => told.get(a) === 'nothing' || (told.get(a) === 'untold' && hides(a.by));
}

/** How long after a look a changed screen's next one comes: a wait's reads, some 0.2 s apart, take no picture each. */
const AGAIN_MS = 500;

/**
 * What pictures showed of what screens were unsure of (`Screen.unsure`), by each one's key, its element, place and the
 * view over it with that view's place: one is looked at once, and every read that has it after, a wait's and a scroll's
 * too, leaves it out as covered where it was blank. A screen that moves elsewhere, as a banner, asks for no new picture
 * of what was seen; what was blank is looked at again once the screen changed, as a popup's card may have lain over it.
 */
export class CoverLooks {
  private readonly known = new Map<string, { blank: boolean; hash: string; at: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Whether a picture showed nothing of this one: what a read leaves out (`buildScreen`'s `blank`). */
  readonly blank = (key: string) => this.known.get(key)?.blank === true;

  /**
   * `screen`, or where it is unsure of what a view drawn over it hides and was not looked at, the screen `build` gives
   * once a picture told: `shoot` takes it, a PNG. Blank in one picture is taken only once a second agrees, as one may be
   * a frame later than the tree; a picture that cannot be taken or read, as of a window marked secure, keeps them all,
   * and is not asked again.
   */
  async look(screen: Screen, shoot: () => Promise<Buffer>, build: () => Screen): Promise<Screen> {
    const { hash } = screen;
    const at = this.now();
    const asks = (screen.unsure ?? []).filter((a) => !this.known.has(a.key));
    const again = (screen.shut ?? []).filter(({ key }) => {
      const was = this.known.get(key);
      return was && was.hash !== hash && at - was.at >= AGAIN_MS;
    });
    const w = screen.window?.w;
    if (!(asks.length || again.length) || !w) return screen;
    const picture = async () => decodePng(await shoot().catch(() => Buffer.alloc(0))) ?? undefined;
    // what is listed under a view a picture showed it through says so of what lies under that view's own things
    const seen = (screen.unsure ?? []).filter((a) => this.known.has(a.key));
    const first = await picture();
    const hidden = (img: Image | undefined) => hiddenIn(img, w, asks, { shut: screen.shut, seen });
    let blank = asks.filter(hidden(first));
    if (blank.length) blank = blank.filter(hidden(await picture()));
    const keep = (key: string, verdict: boolean) => {
      this.known.delete(key);
      this.known.set(key, { blank: verdict, hash, at });
    };
    for (const a of asks) keep(a.key, blank.includes(a));
    // one that shows now is listed, and asked of at the next read as one never looked at; with no picture it stays out
    const shut = hiddenIn(first, w, again, { seen });
    const back = first ? again.filter((a) => !shut(a)) : [];
    for (const a of again) {
      if (back.includes(a)) this.known.delete(a.key);
      else keep(a.key, true);
    }
    for (const old of [...this.known.keys()].slice(0, -KEPT)) this.known.delete(old);
    return blank.length || back.length ? build() : screen;
  }
}
