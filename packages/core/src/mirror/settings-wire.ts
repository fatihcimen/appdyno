import type { FigmaStatus } from '../design/figma-api.js';
import type { FigmaScope } from '../design/figma-token.js';

/**
 * What the Settings window asks of the process its window answers to, for what that process keeps and not the window:
 * the switches for telling a person, unasked, that a device waits, for an AI's use of other apps and for asking a person
 * first, and Figma's token. The hub answers its own window, and a device's own window's parent answers that one. Each
 * ask is answered with how things stand after it.
 */
export type SettingsAsk =
  /** The switch set by `on`; with none, only read. */
  | { action: 'notices'; on?: boolean }
  /** Whether an AI may touch other apps than the one it selected, set and read the same way. */
  | { action: 'otherApps'; on?: boolean }
  /** Whether a person is asked before an AI's call loses data or runs a build, set and read the same way. */
  | { action: 'askFirst'; on?: boolean }
  /**
   * Figma's token: saved from `token`, which goes no further than the system's secret tool, with the `scopes` a person
   * ticked, forgotten, or how it stands. `scopes` alone sets those of the token saved; `test` reads the details of the
   * file `link` names with it; `clear` deletes the frames read from Figma and kept; `undo` puts back a token forgotten
   * a moment before, by the number that answer carried.
   */
  | {
      action: 'figma';
      do: 'status' | 'save' | 'scopes' | 'forget' | 'undo' | 'test' | 'clear';
      id?: number;
      token?: string;
      scopes?: FigmaScope[];
      link?: string;
    };

/** What one ask came to, in a person's words, none of them the token. */
export type FigmaOutcome = {
  to: 'save' | 'scopes' | 'forget' | 'undo' | 'test' | 'clear';
  ok: boolean;
  said: string;
  /** The number a token just forgotten is put back by, for a minute. */
  undo?: number;
};

/** How Figma's token stands, as the window is told it, never the token itself; and what the ask it answers came to. */
export type FigmaTold = FigmaStatus & { answer?: FigmaOutcome };

/** What the window is told after each of those asks. */
export type SettingsTold =
  | { op: 'hub'; notices: boolean }
  | { op: 'hub'; otherApps: boolean }
  | { op: 'hub'; askFirst: boolean }
  | { op: 'hub'; figma: FigmaTold };
