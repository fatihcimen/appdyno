import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { RecordingResult } from '@appdyno/core';
import { ToolError } from '@appdyno/ops';
import type { WindowParts } from './controls.js';

const RECORD_MAX_S = 3_600;

/** How a movie ended: what it came to in words, why it ended early or holds little, and the file it is in. */
export type MovieEnd = { kept: boolean; what: string; why?: string; file?: string };

/** A window's movie: one at a time, by what its source has, into the person's Movies or a file given. */
export function windowMovie({ device, session, result, stem }: WindowParts) {
  let stopRecording: (() => Promise<MovieEnd>) | undefined;
  /** A device's own recorder takes a moment to start: meanwhile no second one starts, and the window's end waits for it. */
  let starting: Promise<unknown> | undefined;
  /** What hears of the end of a movie another process asked for, while that is the one that runs. */
  let forAnother: ((end: MovieEnd) => void) | undefined;

  /**
   * A movie into `file`, by what this source has, and how to end it: once, however many ask. `ended` hears of one the
   * viewer ended itself, with its stream or its window.
   */
  const movieTo = async (file: string, ended?: (end: MovieEnd) => void) => {
    if (stopRecording || starting)
      throw new ToolError('the window makes a movie already', 'DEVICE_CLAIMED');
    const start = begun(file, ended).finally(() => (starting = undefined));
    starting = start;
    return await start;
  };

  /**
   * A movie another process asked for, as an agent's recording of a device whose one stream this window has: shown as
   * the window's own is, and a person may stop it. `ended` hears of one that ended before its `stop`.
   */
  const movieFor = async (file: string, ended?: (end: MovieEnd) => void) => {
    const over = (end: MovieEnd) => {
      forAnother = undefined;
      ended?.(end);
    };
    const stop = await movieTo(file, over);
    forAnother = over;
    session().tell({ op: 'recording', on: true });
    return () => {
      if (forAnother === over) session().tell({ op: 'recording', on: false });
      forAnother = undefined;
      return stop();
    };
  };
  const begun = async (file: string, ended?: (end: MovieEnd) => void) => {
    const { recorder } = device;
    let finish: () => Promise<MovieEnd>;
    let ending: Promise<MovieEnd> | undefined;
    const stop = () => {
      if (stopRecording === stop) stopRecording = undefined;
      return (ending ??= finish());
    };
    if (session().streamsItsOwn) {
      const endOf = (r: RecordingResult): MovieEnd => {
        const took = r.seconds ? ` in ${r.seconds.toFixed(1)} s` : '';
        return {
          kept: r.frames > 0,
          what: `${r.frames} frames${took}`,
          ...(r.why && { why: r.why }),
          file,
        };
      };
      // its frames as the stream has them: nothing is encoded twice
      session().recording.start(file, (r) => {
        // no stop is asked of a movie that ended: its own stop answers with it, and the next press starts a new one
        const end = endOf(r);
        ending ??= Promise.resolve(end);
        if (stopRecording !== stop) return;
        stopRecording = undefined;
        session().tell({ op: 'recording', on: false });
        ended?.(end);
      });
      finish = async () => endOf(await session().recording.stop());
    } else {
      const handle = await recorder.start(file, { maxSeconds: RECORD_MAX_S });
      finish = async () => {
        const { files, note: why } = await recorder.stop(handle);
        const what = `${files.length} file${files.length > 1 ? 's' : ''}`;
        return {
          kept: files.length > 0,
          what,
          ...(why && { why }),
          ...(files[0] && { file: files[0] }),
        };
      };
    }
    stopRecording = stop;
    return stop;
  };

  /** What a movie into Movies came to: one that ended early and holds something says both, and where it is. */
  const say = ({ kept, what, why, file }: MovieEnd) =>
    result(
      kept && why ? `Saved to Movies: ${what} (${why})` : (why ?? `Saved to Movies: ${what}`),
      kept ? file : undefined,
    );

  /** The Record button: a movie into Movies, or the end of the one running. */
  const record = async () => {
    if (starting) return;
    if (stopRecording) {
      session().tell({ op: 'recording', on: false });
      const other = forAnother;
      const end = await stopRecording();
      if (!other) {
        say(end);
        return;
      }
      other({ ...end, why: 'a person stopped it in the window' });
      result("The AI client's recording was stopped");
      return;
    }
    const movies = join(homedir(), 'Movies');
    mkdirSync(movies, { recursive: true });
    const type = session().streamsItsOwn ? 'mp4' : device.recorder.extension;
    await movieTo(join(movies, `${stem()}.${type}`), say);
    session().tell({ op: 'recording', on: true });
  };

  return {
    movieTo,
    movieFor,
    /** A movie is being made, or begun: the device's stream is not to end under it. */
    filming: () => Boolean(stopRecording ?? starting),
    record,
    /** A movie still being made ends with the window, and keeps what it has. */
    async end() {
      await starting?.catch(() => undefined);
      const end = await stopRecording?.().catch(() => undefined);
      if (end) forAnother?.({ ...end, why: 'its window closed' });
      stopRecording = undefined;
    },
  };
}
