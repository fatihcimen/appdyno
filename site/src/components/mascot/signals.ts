/**
 * What a page's parts tell each other, as events on the document: the shop, the test under it and the dragon know these
 * names and nothing else of each other, so each runs the same with the others not there.
 */

/** A number is on its way to a gauge. The event's detail is the gauge's id. */
export const GAUGE = 'appdyno:gauge';
/** A step of a job went well. */
export const HOP = 'appdyno:hop';
/** Something broke. */
export const BROKE = 'appdyno:broke';
/** Whoever broke the app asked to watch an agent find why. */
export const WATCH = 'appdyno:watch';
/** The bug was fixed, or the fix taken out: the event's detail says whether it is in. */
export const FIX = 'appdyno:fix';
