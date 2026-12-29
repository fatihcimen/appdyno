import { turnsOf } from '../mirror-sim.js';
import type { BarePhoneLink } from '../phone-stream-port.js';
import type { ShownDisplay } from './services.js';

type Screen = BarePhoneLink['screen'];

const upright = ({ bounds, pointScale }: ShownDisplay, own: Screen): Screen => {
  const [w, h] = bounds?.[1] ?? [];
  const density = pointScale ?? own.density;
  return w && h ? { w: w / density, h: h / density, density } : own;
};

/**
 * How a phone driven with nothing installed stands, said by the phone beside each picture of it: a picture comes stood
 * up as the app in front is, and of the display that is lit, while a finger goes to one display, by its upright surface.
 */
export class Stand {
  /** In points, as the last picture shows it. */
  screen: Screen;
  /** Quarter turns of that picture from the display's surface. */
  turns = 0;
  display = 1;

  /** `onMoved`: a finger now goes elsewhere than it did. */
  constructor(
    private readonly own: Screen,
    private readonly onMoved: () => void,
  ) {
    this.screen = own;
  }

  /** `shown`: none for a phone with one display; `orientation`: the interface's, none where the phone does not say. */
  now(shown: ShownDisplay | undefined, orientation: number | undefined) {
    const { w, h, density } = shown ? upright(shown, this.own) : this.own;
    const turns = turnsOf(orientation ?? 0) ?? this.turns;
    this.screen = turns % 2 ? { w: h, h: w, density } : { w, h, density };
    const display = shown?.displayId ?? 1;
    if (turns === this.turns && display === this.display) return;
    this.turns = turns;
    this.display = display;
    this.onMoved();
  }
}
