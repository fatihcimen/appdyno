/**
 * A timeline as it stands, for a test: its marks are drawn, and stand in no label a snapshot reads. `past`: the words over
 * the device while a screen it showed earlier stands there.
 */
export type TimelineSays = {
  says: string;
  events: number;
  problems: number;
  readings: number;
  open: boolean;
  past: string;
};

/** What a window's timeline is told that no other part of the window is. */
export type TimelineTold =
  /** What a person did on the device themself, each by its `id`: one told again went on. */
  | {
      op: 'timeline';
      mine: {
        id: number;
        at: number;
        ms: number;
        said: string;
        on?: string;
        touched?: { x: number; y: number };
      }[];
    }
  /** An app crashed: when, by this Mac's clock, its own name, and why, as its report says. */
  | { op: 'timeline'; crash: { at: number; app: string; reason: string } };
