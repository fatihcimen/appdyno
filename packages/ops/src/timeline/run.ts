import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  measuredLive,
  measureClock,
  reportProgress,
  type ClockReading,
  type LiveSample,
} from '@appdyno/core';
import type { ServerContext } from '../context.js';
import { endRecording, filming, noRecordingRuns } from '../record.js';
import type { Session } from '../session.js';
import { placeVideo, recordFrames, writePage, type TimelineDone } from './sources.js';
import { runnerOnly } from '../runner-only.js';

/** One segment of a recording keeps its frames' own times: past it they are lost in the join. */
const MAX_SECONDS = 180;

export type RunningTimeline = {
  /** Ends every source and writes the page; a second call is answered by the first. */
  finish(reason?: string): Promise<TimelineDone>;
};

/**
 * Starts every source of a timeline, frames first, as only what lies inside a trace is on it. Each stands alone: one a
 * device cannot give leaves its row empty, with its reason, and takes nothing else with it.
 */
export async function startTimeline(
  ctx: ServerContext,
  s: Session,
  app: string,
  dir: string,
): Promise<string> {
  runnerOnly(s, 'record_session kind: timeline');
  const { device } = s;
  const { serial, recorder, measure } = device;
  const ended = await noRecordingRuns(s, ', and a timeline makes its own');
  const first: ClockReading = await measureClock(() => device.wallClock());
  if (measure.framesByProbe) await measure.attachProbe(app);
  const frames = await recordFrames(device, app, MAX_SECONDS);
  /** One that did not start has no stop: what is up by then has nothing else to end it. */
  const abandon = async (e: unknown): Promise<never> => {
    await endRecording(s).catch(() => undefined);
    await frames.finish();
    throw e;
  };

  const pid = await device.appPid?.(app).catch(abandon);
  const file = join(dir, 'video', `screen.${recorder.extension}`);
  mkdirSync(dirname(file), { recursive: true });
  let noVideo: string | undefined;
  await recorder.start(file, { maxSeconds: MAX_SECONDS }).then(
    (handle) =>
      filming.write(serial, {
        handle,
        since: new Date().toISOString(),
        file,
        owner: s.owner,
        by: 'timeline',
      }),
    (e: unknown) => (noVideo = e instanceof Error ? e.message : String(e)),
  );
  const startedAt = Date.now();

  const samples: LiveSample[] = [];
  const endLive = await (device.liveMetrics ?? measuredLive(device))
    .start((sample) => samples.push(sample), app)
    .catch(abandon);
  // past this its video and frames have ended: a timeline left open must not go on reading a device, and keeping that
  const held = setTimeout(endLive, MAX_SECONDS * 1_000);
  held.unref();
  const from = startedAt + first.offsetMs;

  const finishing = async (reason?: string): Promise<TimelineDone> => {
    reportProgress('ending the timeline');
    const to = Date.now() + first.offsetMs;
    clearTimeout(held);
    endLive();
    // the video first: an iPhone's trace takes a minute to end, and the video would go on filming it
    const movie = await endRecording(s).catch((e: unknown) => {
      noVideo = e instanceof Error ? e.message : String(e);
      return undefined;
    });
    const marks = await frames.finish();
    const last = await measureClock(() => device.wallClock()).catch(() => first);
    const video =
      movie && !noVideo
        ? await placeVideo(file, recorder, startedAt, first.offsetMs).catch(() => undefined)
        : undefined;
    return writePage(ctx, s, {
      app,
      ...(pid && { pid }),
      ...(reason && { reason }),
      from,
      to,
      clocks: { first, last },
      frames: marks,
      ...(video && { video }),
      ...(noVideo && { noVideo }),
      samples,
      steps: dir,
      dir,
      videoFile: file,
    });
  };

  let finished: Promise<TimelineDone> | undefined;
  s.keepTimeline({
    finish: (reason) => {
      s.keepTimeline();
      return (finished ??= finishing(reason));
    },
  });
  const t = `timeline of ${app} on one clock, at most ${MAX_SECONDS} s, in ${dir}: its device reads ${first.offsetMs} ms from this Mac, ±${first.boundMs} ms. stop writes it`;
  return ended ? `${t}\n${ended}` : t;
}
