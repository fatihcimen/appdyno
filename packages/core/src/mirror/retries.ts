import { NEEDS, type Need } from './need.js';

/** A viewer that goes on dying is not started a third time. */
const DEATHS_WINDOW_MS = 60_000;
const MAX_DEATHS = 2;
/** Failures to open on a device that says it is there, before the session gives up. */
const MAX_ATTEMPTS = 10;
const BACKOFF_FIRST_MS = 200;
const BACKOFF_MAX_MS = 5_000;
const DECODER_FAILURES = 3;
/** A device that waits for something is asked this often whether it can stream. */
export const WAITING_POLL_MS = 1_000;
/** An open that shows no picture within this is tried again. */
export const NO_FIRST_FRAME_MS = 15_000;

/** How a mirror tries again: an open backs off up to a number of tries, and a viewer that goes on dying is let go. */
export class MirrorRetries {
  /** Tries since the last picture. */
  attempt = 0;
  private deaths: number[] = [];
  /** The stream was renewed for its decoder, and has decoded nothing since. */
  private renewed = false;

  /** One more try and the wait before it, or why there is none. */
  next(why: string): { waitMs: number } | { gaveUp: string } {
    this.attempt++;
    if (this.attempt > MAX_ATTEMPTS)
      return { gaveUp: `no picture after ${MAX_ATTEMPTS} tries: ${why}` };
    return { waitMs: Math.min(BACKOFF_FIRST_MS * 2 ** (this.attempt - 1), BACKOFF_MAX_MS) };
  }

  /** The viewer died at `now`: whether it died too often of late to start again. */
  diedTooOften(now: number) {
    this.deaths = [...this.deaths.filter((t) => now - t < DEATHS_WINDOW_MS), now];
    return this.deaths.length >= MAX_DEATHS;
  }

  /** What a viewer's exit at `now` ends the session with: a person closed it, it refused for a need, or it goes on dying. */
  ended(byPerson: boolean, refused: Need | undefined, now: number, tail: string) {
    if (byPerson) return { why: 'the window was closed' };
    if (refused) return { why: NEEDS[refused].title, need: refused };
    if (this.diedTooOften(now))
      return { why: `the viewer died twice in a minute: ${tail.slice(-400) || 'it said nothing'}` };
    return undefined;
  }

  /** A picture was decoded: a decoder that fails from here renews the stream again. */
  decoded() {
    this.renewed = false;
  }

  /** What failures of the decoder in a row come to: nothing yet, a new stream once, or why there is none. */
  decoderFailed(consecutive: number): 'renew' | { gaveUp: string } | undefined {
    if (consecutive < DECODER_FAILURES) return undefined;
    if (this.renewed)
      return { gaveUp: `the decoder failed ${DECODER_FAILURES} times in a row, twice` };
    this.renewed = true;
    return 'renew';
  }
}
