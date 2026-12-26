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

/**
 * What pictures showed of what screens were unsure of (`Screen.unsure`), by each one's key, its element, place and the
 * view over it with that view's place: one is looked at once, and every read that has it after, a wait's and a scroll's too, leaves it out as
 * covered where it was blank. A screen that moves elsewhere, as a banner, asks for no new picture.
 */
export class CoverLooks {
  private readonly known = new Map<string, boolean>();

  /** Whether a picture showed nothing of this one: what a read leaves out (`buildScreen`'s `blank`). */
  readonly blank = (key: string) => this.known.get(key) === true;

  /**
   * `screen`, or where it is unsure of what a view drawn over it hides and was not looked at, the screen `build` gives
   * once a picture told: `shoot` takes it, a PNG. Blank in one picture is taken only once a second agrees, as one may be
   * a frame later than the tree; a picture that cannot be taken or read, as of a window marked secure, keeps them all,
   * and is not asked again.
   */
  async look(screen: Screen, shoot: () => Promise<Buffer>, build: () => Screen): Promise<Screen> {
    const asks = (screen.unsure ?? []).filter((a) => !this.known.has(a.key));
    const w = screen.window?.w;
    if (!asks.length || !w) return screen;
    const picture = async () => decodePng(await shoot().catch(() => Buffer.alloc(0))) ?? undefined;
    // blank over its box, and where its own words lie: words seen there, however few of the box, are something shown
    const blankOn = (img: Image | undefined) => (a: (typeof asks)[number]) =>
      !!img &&
      blankIn(img, a.rect, img.width / w, a.over) &&
      (!a.words || blankIn(img, a.words, img.width / w, a.over));
    let blank = asks.filter(blankOn(await picture()));
    if (blank.length) blank = blank.filter(blankOn(await picture()));
    for (const a of asks) {
      this.known.delete(a.key);
      this.known.set(a.key, blank.includes(a));
    }
    for (const old of [...this.known.keys()].slice(0, -KEPT)) this.known.delete(old);
    return blank.length ? build() : screen;
  }
}
