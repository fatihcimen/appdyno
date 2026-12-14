import type { FigmaAnswer } from '../design/figma-api.js';

/**
 * What the Settings window asks of the process its window answers to, for what that process keeps and not the window:
 * the switch for telling a person, unasked, that a device waits, and Figma's token. The hub answers its own window, and a
 * device's own window's parent answers that one. Each ask is answered with how things stand after it.
 */
export type SettingsAsk =
  /** The switch set by `on`; with none, only read. */
  | { action: 'notices'; on?: boolean }
  /**
   * Figma's token: saved from `token`, which goes no further than the system's secret tool, forgotten, or how it stands.
   * `clear` deletes the frames read from Figma and kept.
   */
  | {
      action: 'figma';
      do: 'status' | 'save' | 'forget' | 'clear';
      token?: string;
    };

/** What one ask came to, in a person's words, none of them the token. */
export type FigmaOutcome = {
  to: 'save' | 'forget' | 'clear';
  ok: boolean;
  said: string;
};

/** How Figma's token stands, as the window is told it: never the token itself. */
export type FigmaTold = {
  saved: boolean;
  /** The scopes a person said it has as they saved it, by Figma's names; none where none were said. */
  scopes?: string[];
  /** Figma's last answer, as `appdyno figma status` says it. */
  last?: FigmaAnswer;
  /** The frames read from Figma and kept, and their bytes on disk. */
  cache: { frames: number; bytes: number };
  /** What the ask it answers came to, where it asked for more than how things stand. */
  answer?: FigmaOutcome;
};

/** What the window is told after each of those asks. */
export type SettingsTold = { op: 'hub'; notices: boolean } | { op: 'hub'; figma: FigmaTold };
