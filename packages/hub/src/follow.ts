import type { MirrorSession } from '@appdyno/core';
import {
  activityFollower,
  type ActivityLine,
  approvalQuestion,
  approvalAnswer,
  deviceNotice,
  handoffDone,
  handoffRequest,
  pauseAsked,
} from '@appdyno/ops';
import { WINDOW } from './measures.js';

const POLL_MS = 250;
/** The pill goes this long after the last call. */
const DRIVING_MS = 2_000;
const ARGS_SHOWN = 200;
/** A device that waits for a person shows it this long after it was last seen waiting. */
export const NOTICE_SHOWN_MS = 15_000;

/** What a tool said it did, as a person reads it: `tapped e12 "Sign in"` is `Tapped Sign in`. */
export const spokenDone = (done: string | undefined) => {
  if (!done) return undefined;
  const plain = done
    .replace(/\b[a-z]?\d+ "((?:[^"\\]|\\.)*)"/g, '$1')
    .replace(/ \((up|down|left|right)\)$/, '');
  return plain.charAt(0).toUpperCase() + plain.slice(1);
};

const forWindow = ({ at, tool, ms, ok, args, done }: ActivityLine) => ({
  op: 'activity' as const,
  at,
  time: new Date(at).toLocaleTimeString(),
  tool,
  ms,
  ok,
  args: JSON.stringify(args).slice(0, ARGS_SHOWN),
  ...(done && { done: spokenDone(done) }),
});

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

/** What a window's person said back: I'm Done to a request, or Allow Once or Deny to the app's question. */
export const answerOf = (serial: string) => (id: string, allow?: boolean) =>
  allow === undefined ? handoffDone(serial, id) : approvalAnswer(serial, id, allow);

/**
 * Tells a window what other processes do on its device: calls, a request for a person, and the app's own question. No
 * socket. `heard` has each call an agent made.
 */
export function followDevice(
  serial: string,
  session: Pick<MirrorSession, 'tell'>,
  each?: () => void,
  heard?: (line: ActivityLine) => void,
) {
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
    // what a person sent from this window is no agent driving
    for (const line of lines().filter((l) => l.client !== WINDOW)) {
      lastCall = now;
      driving = true;
      session.tell({
        op: 'agent',
        driving: true,
        tool: line.tool,
        ...(line.client && { client: line.client }),
      });
      session.tell(forWindow(line));
      if (line.touched) session.tell({ op: 'touchAt', ...line.touched, agent: true });
      heard?.(line);
    }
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
