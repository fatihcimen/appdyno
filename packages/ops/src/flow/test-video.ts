import { mkdirSync, rmdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { endRecording, filming, noRecordingRuns } from '../record.js';
import type { Session } from '../session.js';
import type { Attempt } from './test-attempt.js';

/** What a test run keeps on video: nothing, each go at a file that failed, or every go. */
export const VIDEO_MODES = { off: false, 'on-failure': true, always: true } as const;
export type VideoMode = keyof typeof VIDEO_MODES;
export const isVideoMode = (word: string): word is VideoMode => Object.hasOwn(VIDEO_MODES, word);

// shortcut: a go that runs past 10 minutes has its first 10 on video, the bound that ends a recorder a killed run left;
// give --video a length when flows run longer
const MOST_S = 600;

/** Recorders being started, and whether the process is ending: see `endVideos`. */
const starting = new Set<Promise<void>>();
let ending = false;

/**
 * The process is ending, as by a Ctrl-C: no recorder starts from now on, and each that is starting is waited for, its
 * recording then the session's, for the session's end to stop. A recorder runs apart from this process, and one whose
 * start was under way would be left recording.
 */
export function endVideos() {
  ending = true;
  return Promise.allSettled(starting);
}

/** A go's folder, made for its video, goes where it holds nothing else. */
const dropEmpty = (dir: string) => {
  try {
    rmdirSync(dir);
  } catch {
    // it holds what else the go left
  }
};

/** Whether a go's video is kept: one that ran, failed or not as `mode` says. A file that never ran shows nothing. */
const kept = (mode: VideoMode, go: Attempt) =>
  go.result !== undefined && (mode === 'always' || !go.result.passed);

/**
 * A run's videos, a go at a file each, by the device's own recorder from before its setup to after its teardown, at a
 * light bit rate, kept as `mode` says, in the go's evidence folder. The recording is the session's while it runs, so
 * a session's end stops it, and one a killed run left is stopped by the next session on the device. What keeps a go
 * from its video is said once a run, and never changes how the go ended.
 */
export function videosOf(mode: VideoMode | undefined, log: (line: string) => void) {
  const said = new Set<string>();
  const say = (line: string) => {
    if (!said.has(line)) log(line);
    said.add(line);
  };
  /** The recorder started for a go, and what ends it with how the go ended: the file kept, or none. */
  return async (
    s: Session,
    dir: string,
  ): Promise<((go: Attempt) => Promise<string | undefined>) | undefined> => {
    if (!mode || !VIDEO_MODES[mode] || ending) return undefined;
    const { serial, recorder } = s.device;
    const running = filming.read(serial);
    // one that ended by itself is finished as `stop` would, and holds the recorder no longer
    const ended = running && (await noRecordingRuns(s).catch(() => undefined));
    if (running && !ended) {
      say(`  no video on ${serial}: a recording has run on it since ${running.since}`);
      return undefined;
    }
    if (ended) say(`  ${ended}`);
    const file = join(dir, `video.${recorder.extension}`);
    const begun = (async () => {
      mkdirSync(dir, { recursive: true });
      const handle = await recorder.start(file, { maxSeconds: MOST_S, light: true });
      filming.write(serial, { handle, since: new Date().toISOString(), file, owner: s.owner });
    })();
    starting.add(begun);
    try {
      await begun;
    } catch (e) {
      say(`  no video on ${serial}: ${(e as Error).message}`);
      dropEmpty(dir);
      return undefined;
    } finally {
      starting.delete(begun);
    }
    return async (go) => {
      // a Ctrl-C's session end stopped it first and kept its file, before a phone's agent went and the go failed with it
      if (ending && !filming.read(serial)) return undefined;
      const ended = await endRecording(s).catch((e: unknown) => {
        say(`  no video on ${serial}: ${(e as Error).message}`);
        return undefined;
      });
      const files = ended?.data.files ?? [file];
      if (ended && kept(mode, go)) return files[0];
      for (const f of files) rmSync(f, { force: true });
      dropEmpty(dir);
      return undefined;
    };
  };
}
