import { devicectlJson } from './devicectl.js';
import { displaysOf, type SimDisplay } from './sim-fold.js';

/** The display a phone streams where it cannot say which it shows: its main one, all most phones have. */
export const MAIN_DISPLAY = 1;
/** How long a read of the displays may take: past it, the stream goes on the main one. */
const READ_MS = 5_000;
/** How long a phone that said nothing of its displays is left alone: each ask is a process, and an open waits for it. */
const QUIET_MS = 60_000;
/** How often a dark stream asks whether the phone was opened or closed meanwhile: only a foldable is asked. */
const DARK_LOOK_MS = 5_000;

/** A phone's built-in displays, as devicectl says them of a simulator too; none where it cannot say. */
export async function phoneDisplays(udid: string): Promise<SimDisplay[]> {
  try {
    return displaysOf(
      await devicectlJson(['device', 'info', 'displays', '--device', udid], READ_MS),
    );
  } catch {
    return [];
  }
}

/** Phones found with one built-in display, never asked again while this process lives; and when a silent one may be. */
const single = new Set<string>();
const quietUntil = new Map<string, number>();

/**
 * Which built-in display a phone's stream shows. A foldable, the iPhone Duo, has two and lights one at a time, and a
 * stream of the other is dark: the display is read as each stream starts, again when a stream goes dark, and while it
 * stays dark, so that opening or closing the phone is a new stream of the display it now shows. Run on an iPhone Duo
 * (iPhone19,4, iOS 27.3) held closed and held open; one folded while its stream runs, on a simulator's word alone.
 */
export class PhoneDisplay {
  /** The display the stream running, or the last one, was asked for. */
  streamed = MAIN_DISPLAY;

  constructor(
    private readonly udid: string,
    private readonly displays: (udid: string) => Promise<SimDisplay[]> = phoneDisplays,
    private readonly now: () => number = Date.now,
  ) {}

  /** Whether a read would ask the phone: not one with one display, nor one that said nothing a moment ago. */
  private get asks() {
    return !single.has(this.udid) && this.now() >= (quietUntil.get(this.udid) ?? 0);
  }

  /** The display to stream now: the active one; with none active, as a screen gone off may be, the one streamed. */
  async shown(): Promise<number> {
    if (!this.asks) return MAIN_DISPLAY;
    const all = await this.displays(this.udid).catch((): SimDisplay[] => []);
    if (all.length === 1) single.add(this.udid);
    if (all.length === 0) quietUntil.set(this.udid, this.now() + QUIET_MS);
    return all.find((d) => d.active)?.id ?? (all.length > 0 ? this.streamed : MAIN_DISPLAY);
  }

  /** Whether the phone shows another display than the one streamed: its stream is dark for a fold, not a dark screen. */
  async moved(): Promise<boolean> {
    return this.asks && (await this.shown()) !== this.streamed;
  }

  /**
   * While `dark` holds: `moved` at once where another display is shown, else `still` once, then a look every few
   * seconds, as a person may open a phone whose window waits for its screen.
   */
  whileDark(dark: () => boolean, moved: () => void, still: () => void) {
    // one that is not asked is dark as any phone is, said at once
    if (!this.asks) {
      still();
      return;
    }
    let first = true;
    const look = async () => {
      if (!dark()) return;
      if (await this.moved()) {
        if (dark()) moved();
        return;
      }
      if (first && dark()) still();
      first = false;
      if (this.asks) setTimeout(() => void look(), DARK_LOOK_MS).unref();
    };
    void look();
  }
}
