import { deviceStateFile } from '@appdyno/core';

/**
 * Where the input helpers of this Mac keep the one record of the keyboard language last given to a simulator, and when,
 * by which process: each reads it before a give and writes it after one (`SimHIDKeyboard.h`), so that a window's helper
 * and an agent's, two processes, each give where the other left the keyboard in a language other than its own.
 */
export const keyboardRecord = (udid: string) => deviceStateFile('sim-keyboard', udid);

/**
 * What an input helper's `keyboard` may take: what is left of 4 s after another process's give, as one sooner after it
 * was lost, then its own 1.4 s, more on a loaded Mac. An ask that runs out ends the helper.
 */
export const KEYBOARD_MS = 15_000;

/** A key this long after the last begins a run, at which the keyboard the simulator needs is looked at again. */
const KEY_RUN_GAP_MS = 1_000;

/**
 * Keys in runs, each of one kind: `text`, a text's keys, which go as US keys, or else a person's, by the Mac's keyboard.
 * A key of the other kind begins a run, as does one after a pause.
 */
export class KeyRuns {
  private last: { text: boolean; at: number } | undefined;

  /** Whether this key begins a run, where the helper is asked for the keyboard it needs. */
  begins(text: boolean) {
    const last = this.last;
    this.last = { text, at: Date.now() };
    return last?.text !== text || this.last.at - last.at > KEY_RUN_GAP_MS;
  }

  /** The key of a run that was asked for went now: the ask's wait, up to `KEYBOARD_MS`, is no pause in its run. */
  went() {
    if (this.last) this.last.at = Date.now();
  }
}
