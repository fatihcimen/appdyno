import { DeviceError } from '@appdyno/protocol';
import type { FrameworkLabel } from './framework-label.js';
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
