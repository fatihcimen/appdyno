import { line, type Asked, type networkAnswers } from './network-answer.js';
import { partLines } from './network-body.js';
import { byOwnProxy, type Capture } from './network-capture.js';
import { checkedIn, type Detail, type HowMany } from './network-check.js';
import { openHar } from './network-har-file.js';
import type { Policy } from './policy.js';
import type { Session } from './session.js';
import { reply, ToolError } from './tool.js';
import { readInside } from './writes.js';
import type { NetworkAnswer } from '@appdyno/core';

type Answers = ReturnType<typeof networkAnswers>;

/** What of one request's bodies a read gives in place of all of it. */
type Cuts = {
  path?: string | undefined;
  shape?: boolean | undefined;
  diff?: number | undefined;
};

/** One request of a capture whole, or the parts of its bodies asked for. */
export async function readOne(
  now: Capture,
  { entries }: NetworkAnswer,
  detail: Detail,
  id: number,
  { path, shape, diff }: Cuts,
  asked: Asked,
  { clean, shownOf, whole }: Answers,
) {
  const one = entries.find((e) => e.id === id);
  if (!one)
    throw new ToolError(`no request ${id}: this capture has ${entries.length}`, 'NOT_FOUND');
  const shown = shownOf(one);
  const d = await detail(id);
  // a socket's messages by their text, as many as asked
  if (path === undefined && shape !== true && diff === undefined)
    return whole(shown, d, asked, now.via);
  if (!now.bodies)
    throw new ToolError(
      'path, shape and diff read a body, and this capture keeps none: start with bodies: true',
      'INVALID_ARGUMENT',
    );
  const other = diff === undefined ? undefined : entries.find((e) => e.id === diff);
  if (diff !== undefined && !other) throw new ToolError(`no request ${diff}`, 'NOT_FOUND');
  const was =
    other && diff !== undefined ? { e: shownOf(other), d: await detail(diff) } : undefined;
  const parts = partLines({ e: shown, d }, { path, shape }, was, clean);
  const lines = [line(shown, true), ...parts];
  return reply(lines.join('\n'), { entries: [shown], source: now.via, detail: lines });
}

/**
 * A read or a check of a HAR file: its list, the line of one request by its place from 0, or whether it holds what
 * was asked for. A file is whole as it stands, and nothing of it is waited for. Where a person's own proxy captures
 * for the device, the file is that proxy's export, and what came before the capture is left out.
 */
export async function readHar(
  s: Session,
  policy: Policy,
  now: Capture | undefined,
  har: string,
  { action, id, absent, count }: { action: 'read' | 'check'; id?: number | undefined } & HowMany,
  asked: Asked,
  answers: Answers,
) {
  const { entries: all, named, lacks } = await openHar(readInside(policy, har));
  if (id !== undefined) {
    const one = all[id];
    if (!one) throw new ToolError(`no request ${id}: ${har} has ${all.length}`, 'NOT_FOUND');
    const shown = answers.shownOf(one);
    const t = [line(shown, true), `its headers and bodies are in ${har}, which is JSON`];
    return reply(t.join('\n'), { entries: [shown], source: har });
  }
  const since = now?.via === 'proxy' && !byOwnProxy(now) ? now.since : undefined;
  const entries = all.filter(
    (e) => since === undefined || e.at === undefined || !(Date.parse(e.at) < since),
  );
  if (action === 'check')
    return checkedIn(
      {
        read: () => Promise.resolve(entries),
        detail: () => Promise.resolve(undefined),
        source: har,
      },
      { ...asked, file: har, lacks },
      { absent, count },
      answers,
    );
  return answers.answer(s, undefined, { entries, named }, asked, har);
}
