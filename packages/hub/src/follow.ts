import type { MirrorSession } from '@appdyno/core';
import {
  activityFollower,
  activitySince,
  type ActivityLine,
  approvalQuestion,
  approvalAnswer,
  deviceNotice,
  handoffDone,
  handoffRequest,
  pauseAsked,
} from '@appdyno/ops';
import { callOf } from './activity-words.js';
import { WINDOW } from './measures.js';

const POLL_MS = 250;
/** An agent is on the device until this long after its last call: it thinks between two, as the Activity pane's runs do. */
const DRIVING_MS = 20_000;
/** A device that waits for a person shows it this long after it was last seen waiting. */
export const NOTICE_SHOWN_MS = 15_000;

/** The calls a window lists as it opens, of those its device kept: the file holds some hours of them. */
const PAST_SHOWN = 2_000;

/**
 * A measure another process keeps for the gate on this device, which asks its window to stop the stream, as the window
 * stops it for one of its own: stopped while that process asks and lives, and streaming again once it does not. The
 * window's own measure claims the device, which another server's session holds, so the two meet only beside a holder
 * that shares it (`--share`): there the end of one may bring the stream back while the other runs, whose numbers then
 * say `mirrored`.
 */
export function pausedWhenAsked(serial: string, stream: Pick<MirrorSession, 'pause' | 'resume'>) {
  let paused = false;
  return () => {
    const asked = pauseAsked(serial) !== undefined;
    if (asked === paused) return;
    paused = asked;
    if (asked) void stream.pause();
    else stream.resume();
  };
}

/** What a window's person said back: I'm Done or I Can't… to a request, or Allow Once or Deny to the app's question. */
export const answerOf = (serial: string) => (id: string, allow?: boolean, cannot?: string) =>
  allow === undefined ? handoffDone(serial, id, cannot) : approvalAnswer(serial, id, allow);

/** A call of an agent's: none a person sent from this window, nor one of a run they started from it. */
const byAgent = (line: ActivityLine) => line.client !== WINDOW && !line.byPerson;

/** What a window has done as its device is followed. */
type Beside = {
  /** At each look. */
  each?: () => void;
  /** Each call made on the device: an agent's, and one a pane of this window made for its person. */
  heard?: (line: ActivityLine) => void;
  /** Where the app of the client called this is on this Mac, for its icon. */
  appOf?: ((client: string) => string | undefined) | undefined;
};

/**
 * Tells a window what other processes do on its device: calls, a request for a person, and the app's own question. No
 * socket.
 */
export function followDevice(
  serial: string,
  session: Pick<MirrorSession, 'tell'>,
  { each, heard, appOf }: Beside = {},
) {
  // what the device kept before is listed as the window opens, and nothing of it is driving now
  let past: ActivityLine[] | undefined = activitySince(serial, 0)
    .filter(byAgent)
    .slice(-PAST_SHOWN);
  const lines = activityFollower(serial);
  let lastCall = 0;
  let driving = false;
  let banner: string | undefined;
  let asking: string | undefined;
  /** A notice a request for a person stood over: what it said is the request's now, and it does not come back. */
  let spent: string | undefined;
  const timer = setInterval(() => {
    each?.();
    const now = Date.now();
    if (past?.length) session.tell({ op: 'activity', calls: past.map(callOf) });
    past = undefined;
    const all = lines();
    for (const line of all) {
      heard?.(line);
      // where a person's own run touched is shown as a person's touch
      if (line.byPerson && line.touched) session.tell({ op: 'touchAt', ...line.touched });
    }
    const calls = all.filter(byAgent);
    for (const line of calls) {
      lastCall = now;
      driving = true;
      const app = line.client && appOf?.(line.client);
      session.tell({
        op: 'agent',
        driving: true,
        tool: line.tool,
        ...(line.client && { client: line.client }),
        ...(app && { app }),
      });
      if (line.touched) session.tell({ op: 'touchAt', ...line.touched, agent: true });
    }
    // the calls of a turn in one telling: a pane lists them in one pass
    if (calls.length) session.tell({ op: 'activity', calls: calls.map(callOf) });
    if (driving && now - lastCall >= DRIVING_MS) {
      driving = false;
      session.tell({ op: 'agent', driving: false });
    }
    const request = handoffRequest(serial);
    // a device that waits for a person, where no request for one stands or stood
    const seen = deviceNotice(serial);
    if (request && seen) spent = seen.id;
    const notice =
      !request && seen && seen.id !== spent && now - seen.seen < NOTICE_SHOWN_MS ? seen : undefined;
    if ((request ?? notice)?.id !== banner) {
      banner = (request ?? notice)?.id;
      session.tell(
        request
          ? {
              op: 'banner',
              id: request.id,
              text: request.reason,
              needsDone: true,
              sound: request.silent !== true,
              ...(request.client && { client: request.client }),
              ...(request.until !== undefined && { until: request.until }),
            }
          : notice
            ? {
                op: 'banner',
                id: notice.id,
                text: `Waits for ${notice.what}`,
                sound: notice.silent !== true,
              }
            : { op: 'banner' },
      );
    }
    const question = approvalQuestion(serial);
    if (question?.id !== asking) {
      asking = question?.id;
      if (question) {
        const { silent, ...asked } = question;
        session.tell({ op: 'approval', ...asked, sound: silent !== true });
      } else session.tell({ op: 'approval' });
    }
  }, POLL_MS);
  timer.unref();
  return () => clearInterval(timer);
}
