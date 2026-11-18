import type { Aimed, Device, NameWords, OpenOptions, Screen, ScreenElement, Selector } from './device-types.js';
export type * from './device-types.js';
/**
 * A device by its serial, opened by the driver that takes it and held for this process until `close`: one another
 * process holds is refused `DEVICE_CLAIMED`, and one `allowDevices` does not name `POLICY_DENIED`.
 */
export declare function openDevice(serial: string, options?: OpenOptions): Promise<Device>;
/** The elements a selector names on a read, an exact match of its text before one that only holds it. */
export declare const select: (screen: Screen, selector: Selector) => ScreenElement[];
/**
 * The one element a selector or a ref names on a read, and where a touch on it goes. A touch that takes `on` as its
 * `before` is compared with this read, so one found on a dialog that came in front by itself is touched there.
 * Refused `NOT_FOUND` with no match, `AMBIGUOUS` with several that stand apart, `STALE` for a ref not on this read.
 */
export declare const aim: (screen: Screen, target: Selector | {
    ref: string;
}) => Aimed;
/**
 * An element by its ref and its words, as `@a1 "Play"`, and where `shown`, the words it was read with before, are not
 * its words now, by both: `@a1 "Close" (shown as "Play")`. `words.clean`: what both pass through first, as a caller's
 * masking. `words.shownAs`: writes the part in brackets from the words it was shown with, for another language.
 */
export declare function nameOf(element: ScreenElement, shown?: string, words?: NameWords): string;
