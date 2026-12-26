import { DeviceError, type ActResult, type TextResult } from '@appdyno/protocol';
import type { ActOptions } from '@appdyno/core';
import type { Answers } from '../answers.js';
import { summaryOf } from '../answer-summary.js';
import type { Session } from '../session.js';
import { reply, text, type ToolResult } from '../tool.js';
import { debuggedOn, endedOn, held, standing } from './held.js';

type Clean = (t: string) => string;

/** Whether the device's debugger, which may be another command's, is on an app that this session may not touch. */
const onOthers = (s: Session) => {
  const app = debuggedOn(s.device.serial);
  return app !== undefined && !s.mayTouch(app);
};

/** Where the app stopped under a call that began at `since`: its line, its stack and the values there. */
async function stopSince(s: Session, clean: Clean, since: number) {
  if (onOthers(s)) return undefined;
  const { serial } = s.device;
  const at = standing(serial);
  // in the debugger of a process that alone can ask it, that one's own call tells of the stop
  const debug = at && at.stop.since >= since ? held(serial) : undefined;
  if (!debug) return undefined;
  const { done, lines } = await debug.ask({ action: 'wait', seconds: 1 });
  return [done, ...lines].map(clean);
}

/** A debugger that ended under a call, as with an app started anew: what the next would wait for in vain. */
function endUnder(s: Session) {
  const e = onOthers(s) ? undefined : endedOn(s.device.serial);
  return e && `${e.message}; ${e.hint ?? ''}`;
}

/**
 * An action's answer, `work`, with the stop it led to: in place of the screen where none could be read any more, as what
 * the action did is done, and after it where the app stopped a moment later. `went`: the action left for the device.
 */
async function withStop<T extends ToolResult>(
  s: Session,
  clean: Clean,
  work: () => Promise<T>,
  went: () => boolean,
  otherwise: (stop: string[]) => T,
): Promise<T> {
  const since = Date.now();
  const answer = await work().catch((e: unknown) => {
    if (went() && standing(s.device.serial)) return e as Error;
    throw e;
  });
  const stop = await stopSince(s, clean, since);
  if (answer instanceof Error) {
    if (!stop) throw answer;
    return otherwise(stop);
  }
  const said = stop?.join('\n') ?? endUnder(s);
  return said ? { ...answer, blocks: [...answer.blocks, ...text(said)] } : answer;
}

/** The answers of actions, each with where the app stopped under it: a tap that meets a breakpoint is told by it. */
export function sayingStops(answers: Answers): Answers {
  const { cleanLog } = answers;
  const instead = (said: string) => (stop: string[]) =>
    reply(
      [cleanLog(said), ...stop].join('\n'),
      summaryOf(cleanLog, said, undefined, { notes: stop.slice(0, 1) }),
    );
  return {
    ...answers,
    act: (s, read, run, done, ...rest) => {
      let went = false;
      const sent = async (o: ActOptions): Promise<ActResult | TextResult> => {
        try {
          const r = await run(o);
          went = true;
          return r;
        } catch (e) {
          went = e instanceof DeviceError && e.sent;
          throw e;
        }
      };
      return withStop(
        s,
        cleanLog,
        () => answers.act(s, read, sent, done, ...rest),
        () => went,
        instead(typeof done === 'string' ? done : 'the input went'),
      );
    },
    afterChange: (s, was, said, ...rest) =>
      withStop(
        s,
        cleanLog,
        () => answers.afterChange(s, was, said, ...rest),
        () => true,
        instead(typeof said === 'string' ? said : said(undefined)),
      ),
  };
}
