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
