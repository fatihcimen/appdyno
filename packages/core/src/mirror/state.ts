import { needShown, WENT_AWAY, type Need } from './need.js';

export type MirrorState =
  | { state: 'connecting' }
  | { state: 'live' }
  | { state: 'waiting'; need: Need }
  | { state: 'reconnecting'; attempt: number }
  /**
   * A measure from its own window, or one another process keeps for the gate, has the device: the stream is ended on
   * both sides, so it is no mirror to what that measures, the window keeps its last picture under a line that says
   * why, and a person's input goes nowhere. `left`: at rest, as its window shows another device.
   */
  | { state: 'paused'; left?: true }
  | { state: 'stopped'; why: string; need?: Need };

/** A second's numbers, as the viewer reports them. */
export type MirrorStats = Record<string, string | number>;

export type MirrorStatus = MirrorState & {
  since: number;
  picture?: { w: number; h: number; codec: string };
  stats?: MirrorStats;
  /** What a person should know of this picture, as its feeder said it. */
  note?: string;
  /** When a person last touched the window. */
  touchedAt?: number;
  inputDropped: number;
  inputFailed: number;
};

/** A clock a test can run by hand. */
export type MirrorClock = {
  now(): number;
  after(ms: number, then: () => void): () => void;
};

export const realClock: MirrorClock = {
  now: Date.now,
  after: (ms, then) => {
    const t = setTimeout(then, ms);
    return () => clearTimeout(t);
  },
};

/** What the retries say of a stream they gave up on, before what stopped the last of them. */
const GAVE_UP = /^no picture after (\d+) tries: /;

/** What a window says for a state: none when it is live. `seen`: a picture of the device stood in it before. */
export function wordsOf(s: MirrorState, seen = false): { title: string; fix: string } | undefined {
  switch (s.state) {
    case 'waiting':
      return seen && s.need === 'not-connected' ? WENT_AWAY : needShown(s.need);
    case 'reconnecting':
      return { title: 'Reconnecting', fix: `Try ${s.attempt}` };
    case 'connecting':
      return { title: 'Connecting', fix: '' };
    case 'paused':
      // shown again, it connects: what a window that came up again meanwhile has to say is that
      if (s.left) return { title: 'Connecting', fix: '' };
      return {
        title: 'Paused while measuring',
        fix: 'The picture comes back when the measure ends.',
      };
    case 'stopped':
      return stopped(s);
    default:
      return undefined;
  }
}

/** Why a stream stopped, before how often it was tried: the cause is what a person can put right, where it is known. */
function stopped({ why, need }: { why: string; need?: Need }) {
  const [head = '', tries] = GAVE_UP.exec(why) ?? [];
  if (!need)
    return tries
      ? { title: `No picture after ${tries} tries`, fix: why.slice(head.length) }
      : { title: 'Stopped', fix: why };
  const { title, fix } = needShown(need);
  return { title, fix: tries ? `${fix} Tried ${tries} times.` : fix };
}
