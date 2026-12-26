/** What the Design pane asks over the viewer's wire, and what it is told, beside the other panes' parts of it. */
export type DesignControl =
  /** A design's frame compared with the screen shown: a Figma frame's link, or the path of a frame's file a person gave. */
  | { name: 'designCompare'; design: string }
  /** A comment a person wrote and posted, pinned to a design's node by its Figma link. */
  | { name: 'designComment'; link: string; message: string };

/** A box of the screen, each side as a part of the screen's width or height. */
export type DesignPlace = { x: number; y: number; w: number; h: number };

/** One way the screen stands apart from its design, as the pane lists it and marks it. */
export type DesignRow = {
  kind: 'differs' | 'missing' | 'extra';
  label: string;
  says: string[];
  confidence: string;
  /** The answer's own line for it, as Copy copies it. */
  line: string;
  node?: { id: string; type: string; name?: string; link?: string };
  /** Where the screen has it, and where the design does. */
  screen?: DesignPlace;
  design?: DesignPlace;
};

/** A comparison, as the Design pane is told it under `compared`. */
export type DesignTold = {
  /** The answer's first line, as `check_screen` gives an agent: what was compared with what, how, and the counts. */
  headline: string;
  frame: { name: string; width: number; height: number; url?: string };
  /** The device's name, as the headline names it. */
  device: string;
  unit: string;
  /** The frame's nodes looked for on the screen, those found, and those below the screen's height. */
  compared: number;
  matched: number;
  below: number;
  rows: DesignRow[];
  /** The frame's own picture, a file of this user's, and where the frame stands on the screen. */
  picture?: string;
  place?: DesignPlace;
  /** Why the frame came with no picture, what was not compared, and what the file held that was not read. */
  noPicture?: string;
  notCompared: string[];
  unread: string[];
};
