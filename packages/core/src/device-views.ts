import { DeviceError } from '@appdyno/protocol';
import type { Framework, FrameworkLabel } from './framework-label.js';
import type { Rect } from './screen/elements.js';

/** One view of the app's own tree, as its toolkit holds it: the classes and places an accessibility tree leaves out. */
export type NativeView = {
  /** As the toolkit names it: `UILabel`, `android.widget.TextView`, a Swift class demangled where it can be. */
  class: string;
  /** On the screen, in tap units. */
  rect: Rect;
  /** iOS's accessibility identifier; Android's resource id, `pkg:id/name`. */
  id?: string;
  label?: string;
  /** What it shows as text: a label's, a field's, a button's title; never a secure field's. */
  text?: string;
  hidden?: boolean;
  /** 0 to 1, given where it is less than 1. */
  alpha?: number;
  /** What its toolkit says of its state, each a word: `clickable`, `disabled`, `focused`, `selected`, `gone`. */
  flags?: string[];
  /** The view controller or activity whose view it is: given at least where it differs from its parent's. */
  controller?: string;
  /** Index of its parent in `views`; none for a window's root. */
  parent?: number;
  /**
   * The constraints that place it, a line each (`leading = superview.margins.leading + 16 @1000`), or one line saying what
   * places a view with none: only on the view a read asks them for, on a simulator. On Android its layout parameters, as
   * `start = parent.start + 16dp`, read from inside a debuggable build, or a line saying why there are none.
   */
  constraints?: string[];
  /**
   * Whose API the app's code changes this part through, as a fix names it: UIKit that SwiftUI made (a `Toggle`'s
   * `UISwitch`) is SwiftUI's, a representable's views are UIKit's. None: not known, as from a probe of before 1.5.
   */
  origin?: Framework;
  /**
   * What it is in its framework: the app's own `view`; a SwiftUI `modifier`, the parent of the view it wraps; a view
   * the framework `made` to draw with; a `host` of one framework in another; a bare `layer` with no view; or the
   * `system`'s chrome, owned by no code of the app. A SwiftUI node that is neither a view nor a modifier has none.
   */
  part?: 'view' | 'modifier' | 'made' | 'host' | 'layer' | 'system';
  /**
   * Where it was read, when not in the platform's own walk of views: SwiftUI's debug data, the accessibility tree, or
   * Compose's slot tables.
   */
  from?: 'swiftui' | 'semantics' | 'slots';
  /** A host's representable, as the app names its type: `MyApp.MapView`. */
  representable?: string;
  /**
   * Its four corners on the screen in tap units, x then y, from the top left as its own bounds turn: only where it is
   * turned or scaled.
   */
  quad?: [number, number, number, number, number, number, number, number];
  /** What its ancestors' clipping leaves of it on the screen; width 0: clipped away. None: all of `rect`. */
  clip?: Rect;
  /** When it is painted, over the whole screen, 0 at the back. None in any view: the order of `views`. */
  order?: number;
  /** It draws pixels of its own, so it stands as a plane; false: an outline. None: not known, taken as drawing. */
  paints?: boolean;
  /** A SwiftUI view's modifiers by their short names, the outermost last: `padding`, `background`, `frame`. */
  modifiers?: string[];
  /** On a layer SwiftUI drew a view into: that view's index in `views`. */
  drawn?: number;
};

/** The app's views on the screen now, each with its parent's index. */
export type ViewTree = {
  views: NativeView[];
  /** What draws most of the content, where the device knows it by more than these views. */
  framework?: FrameworkLabel;
  /** A limit cut the walk short: views past it are not here. */
  truncated: boolean;
  /** What to know in reading them, a line each: a place that is the layout's, not the screen's, or what is left out. */
  notes?: string[];
};

/** A read of the views of an app with no view probe in it: what puts one in is for the operations to say. */
export class NoViewProbe extends DeviceError {
  constructor(
    message: string,
    /** What the app's bundle says draws the whole of it, where it says. */
    readonly framework?: FrameworkLabel['name'],
  ) {
    super('UNSUPPORTED', message);
  }
}
