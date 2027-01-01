import { rmSync } from 'node:fs';
import {
  deviceStateFile,
  isAlive,
  Owner,
  pause,
  processAlive,
  readState,
  RECORDS_ALREADY,
  thisOwner,
} from '@appdyno/core';
import { z } from 'zod';
import { liveMirror, type MirrorFile, writeWhole } from './mirror-state.js';
import { ToolError } from './tool.js';

/*
 * An iPhone gives its stream to one process. Where a window has it, another process's movie is made by that window: asked
 * for by a file the window looks at, as a measure asks it to stop its stream, and ended as that file goes or its writer.
 */

const Ask = Owner.extend({ file: z.string() });
const askOf = (serial: string) => deviceStateFile('mirror-movie', serial);

/** How a movie ended, in words: what it came to, and why it ended early or holds little. */
const End = z.object({ kept: z.boolean(), what: z.string(), why: z.string().optional() });
/** What the window says of the movie in `file`: that it records, how it ended, or why there is none. */
const Said = z.object({
  file: z.string(),
  on: z.boolean().optional(),
  end: End.optional(),
  no: z.string().optional(),
});
const saidOf = (serial: string) => deviceStateFile('mirror-movie-said', serial);

/** Each device's asker that was seen to be the one that asked: by its pid alone after, as a whole look starts a process. */
const known = new Map<string, string>();

/** The file another live process wants a movie of this device in, if any. */
export function movieAsked(serial: string): string | undefined {
  const ask = readState(askOf(serial), Ask);
  if (!ask) return undefined;
  const asker = `${ask.pid} ${ask.since}`;
  if (!(known.get(serial) === asker ? processAlive(ask.pid) : isAlive(ask))) return undefined;
  known.set(serial, asker);
  return ask.file;
}

/** The window's word on the movie it was asked for. */
export const sayMovie = (serial: string, said: z.infer<typeof Said>) =>
  writeWhole(saidOf(serial), said);

/** How long a window has to begin: it looks four times a second, and a stream may be on its way. */
const BEGIN_MS = 8_000;
/** How long it has to write a long movie out. */
const END_MS = 60_000;
const LOOK_MS = 50;

/**
 * A movie of the device into `file` by the window that streams it, once it records. `over` resolves as it ends, by `stop`
 * or by itself: its stream went, a person stopped it, or its window closed.
 */
export async function movieInWindow(window: MirrorFile, file: string, waitMs = BEGIN_MS) {
  const { serial } = window;
  rmSync(saidOf(serial), { force: true });
  writeWhole(askOf(serial), { ...thisOwner('movie'), file });
  const unasked = () => rmSync(askOf(serial), { force: true });
  const said = () => {
    const s = readState(saidOf(serial), Said);
    return s?.file === file ? s : undefined;
  };
  const begins = Date.now() + waitMs;
  while (!said() && processAlive(window.pid) && Date.now() < begins) await pause(LOOK_MS);
  const first = said();
  if (!first?.on && !first?.end) {
    unasked();
    if (first?.no === RECORDS_ALREADY)
      throw new ToolError(first.no, 'DEVICE_CLAIMED', 'record again once that movie has ended');
    const state = liveMirror(serial)?.status.state;
    const why =
      first?.no ??
      (state === 'live'
        ? `it did not begin in ${waitMs / 1_000} s`
        : `it shows no picture now (${state ?? 'it closed'})`);
    throw new ToolError(
      `a window of Appdyno's has the phone's one stream and makes its movies, and it made none: ${why}; record again once it shows the phone, or with it closed`,
      'DEVICE_CLAIMED',
    );
  }
  let ends = Number.POSITIVE_INFINITY;
  const over = (async (): Promise<z.infer<typeof End>> => {
    for (;;) {
      const { end } = said() ?? {};
      if (end) return end;
      if (!processAlive(window.pid))
        return { kept: false, what: 'no frames', why: 'its window closed' };
      if (Date.now() >= ends)
        return { kept: false, what: 'no frames', why: 'its window did not end it in time' };
      await pause(LOOK_MS);
    }
  })().finally(() => {
    unasked();
    rmSync(saidOf(serial), { force: true });
  });
  return {
    over,
    stop: () => {
      ends = Math.min(ends, Date.now() + END_MS);
      unasked();
      return over;
    },
  };
}
