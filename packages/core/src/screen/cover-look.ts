import type { Device } from '../device.js';
import { decodePng, type Image } from '../png.js';
import { blankIn } from './cover.js';
import type { Screen } from './index.js';

/** How many elements' verdicts are kept: a session goes back and forth between a few screens. */
const KEPT = 512;

/** The longest side of the picture a look takes: words 18 sp high on a 1080 x 2400 screen stay some 15 pixels high. */
const PICTURE_PX = 800;

/** The picture a look takes of a device, a small PNG by the agent that read its tree. */
export const coverPicture = async (device: Pick<Device, 'screenshot'>) =>
  (await device.screenshot({ format: 'png', maxPx: PICTURE_PX })).data;

/** How long after a look a changed screen's next one comes: a wait's reads, some 0.2 s apart, take no picture each. */
const AGAIN_MS = 500;

/**
 * What pictures showed of what screens were unsure of (`Screen.unsure`), by each one's key, its element, place and the
 * view over it with that view's place: one is looked at once, and every read that has it after, a wait's and a scroll's too, leaves it out as
 * covered where it was blank. A screen that moves elsewhere, as a banner, asks for no new picture of what was seen; what
 * was blank is looked at again once the screen changed, as a popup's card may have lain over it.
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
    // blank over its box, and where its own words lie: words seen there, however few of the box, are something shown
    const blankOn = (img: Image | undefined) => (a: (typeof asks)[number]) =>
      !!img &&
      blankIn(img, a.rect, img.width / w, a.over) &&
      (!a.words || blankIn(img, a.words, img.width / w, a.over));
    const first = await picture();
    let blank = asks.filter(blankOn(first));
    if (blank.length) blank = blank.filter(blankOn(await picture()));
    const keep = (key: string, verdict: boolean) => {
      this.known.delete(key);
      this.known.set(key, { blank: verdict, hash, at });
    };
    for (const a of asks) keep(a.key, blank.includes(a));
    // one that shows now is listed, and asked of at the next read as one never looked at; with no picture it stays out
    const back = again.filter((a) => first && !blankOn(first)(a));
    for (const a of again) {
      if (back.includes(a)) this.known.delete(a.key);
      else keep(a.key, true);
    }
    for (const old of [...this.known.keys()].slice(0, -KEPT)) this.known.delete(old);
    return blank.length || back.length ? build() : screen;
  }
}
