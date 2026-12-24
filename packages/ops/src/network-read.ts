import { fits, line, type Asked, type networkAnswers } from './network-answer.js';
import { partLines } from './network-body.js';
import type { ServerContext } from './context.js';
import { byOwnProxy, captures, type Capture } from './network-capture.js';
import { checkedIn, type HowMany } from './network-check.js';
import type { Detail } from './network-detail.js';
import { harAgain } from './network-har-again.js';
import { diffLines } from './network-diff.js';
import { openHar } from './network-har-file.js';
import { saveHar, savePath } from './network-save.js';
import type { Session } from './session.js';
import { reply, ToolError } from './tool.js';
import { readInside } from './writes.js';
import type { NetworkAnswer, NetworkEntry } from '@appdyno/core';

type Answers = ReturnType<typeof networkAnswers>;

/** What of one request's bodies a read gives in place of all of it. */
type Cuts = {
  path?: string | undefined;
  shape?: boolean | undefined;
  diff?: number | undefined;
};

/** One request of a capture whole, or the parts of its bodies asked for; with `save`, that request in a HAR too. */
export async function readOne(
  s: Session,
  now: Capture,
  { entries }: NetworkAnswer,
  detail: Detail,
  id: number,
  { path, shape, diff }: Cuts,
  asked: Asked,
  { clean, shownOf, whole, exportHar }: Answers,
) {
  const one = entries.find((e) => e.id === id);
  if (!one)
    throw new ToolError(`no request ${id}: this capture has ${entries.length}`, 'NOT_FOUND');
  if (asked.save !== undefined && one.inFlight)
    throw new ToolError(
      `request ${id} has not ended, and a HAR holds what has`,
      'INVALID_ARGUMENT',
      'the same call saves it once it has',
    );
  const shown = shownOf(one);
  const d = await detail(id);
  const { save, overwrite } = asked;
  const saved = () => exportHar(s, now, [one], { save, overwrite });
  // a socket's messages by their text, as many as asked
  if (path === undefined && shape !== true && diff === undefined)
    return whole(shown, d, asked, now, await saved());
  if (!now.bodies)
    throw new ToolError(
      'path, shape and diff read a body, and this capture keeps none: start with bodies: true',
      'INVALID_ARGUMENT',
    );
  const other = diff === undefined ? undefined : entries.find((e) => e.id === diff);
  if (diff !== undefined && !other) throw new ToolError(`no request ${diff}`, 'NOT_FOUND');
  const was =
    other && diff !== undefined ? { e: shownOf(other), d: await detail(diff) } : undefined;
  const parts = [
    ...partLines(d, { path, shape }, clean),
    ...(was ? diffLines(was, { e: shown, d }, clean) : []),
  ];
  const to = await saved();
  const lines = [line(shown, true), ...parts];
  return reply([...lines, ...(to ? [to] : [])].join('\n'), {
    entries: [shown],
    source: now.via,
    detail: lines,
    ...(to && { saved: to }),
  });
}

/** A capture whose traffic goes through a proxy a person runs, which is that proxy's to export. */
const byTheirs = (c: Capture | undefined) => (c?.via === 'proxy' && !byOwnProxy(c) ? c : undefined);

/**
 * When the capture began that a file may be the export of: on the device in use, else on the only one there is. A file
 * needs no device: none is opened for it, none is looked for where no such capture is kept, and none found changes nothing.
 */
async function exportedSince(ctx: ServerContext) {
  const known = ctx.selected;
  if (known !== undefined) return byTheirs(captures.read(known))?.since;
  // a pool name is asked for no device either: that would lease one
  if (ctx.options.device !== undefined || !captures.all().some(byTheirs)) return undefined;
  const only = await ctx.defaultSerial().catch(() => undefined);
  return only === undefined ? undefined : byTheirs(captures.read(only))?.since;
}

/**
 * A read or a check of a HAR file: its list, the line of one request by its place from 0, or whether it holds what
 * was asked for. A file is whole as it stands, and nothing of it is waited for. Where a person's own proxy captures
 * for the device, the file is that proxy's export, and what came before the capture is left out.
 */
export async function readHar(
  ctx: ServerContext,
  har: string,
  { action, id, absent, count }: { action: 'read' | 'check'; id?: number | undefined } & HowMany,
  asked: Asked,
  answers: Answers,
) {
  const file = readInside(ctx.policy, har);
  const to = asked.save === undefined ? undefined : savePath(ctx.policy, asked.save, file);
  const { entries: all, named, lacks } = await openHar(file);
  const save = async (some: NetworkEntry[]) => {
    if (to === undefined) return undefined;
    const places = new Set(some.flatMap((e) => (e.id === undefined ? [] : [e.id])));
    const { entries, left } = await harAgain(file, places, answers.clean);
    return saveHar(to, entries, asked.overwrite, left);
  };
  const part = lacks && `${all.length} requests could be read, and ${lacks}`;
  if (id !== undefined) {
    const one = all[id];
    if (!one)
      throw new ToolError(
        `no request ${id}: ${har} has ${all.length}${lacks ? `, and ${lacks}` : ''}`,
        'NOT_FOUND',
      );
    const shown = answers.shownOf(one);
    const saved = await save([one]);
    const t = [
      line(shown, true),
      `its headers and bodies are in ${har}, which is JSON`,
      ...(saved ? [saved] : []),
    ];
    return reply(t.join('\n'), { entries: [shown], source: har, ...(saved && { saved }) });
  }
  const since = await exportedSince(ctx);
  const entries = all.filter(
    (e) => since === undefined || e.at === undefined || !(Date.parse(e.at) < since),
  );
  const before = all.length - entries.length;
  const from =
    since !== undefined && before > 0
      ? `${before} from before ${new Date(since).toISOString()}, when the capture began, left out`
      : undefined;
  if (action === 'check')
    return checkedIn(
      {
        read: () => Promise.resolve({ entries }),
        detail: () => Promise.resolve(undefined),
        lacks: () => Promise.resolve(lacks),
        source: har,
      },
      { ...asked, file: from ? `${har} (${from})` : har },
      { absent, count },
      answers,
    );
  const note = [part, from].filter(Boolean).join('; ');
  const saved = await save(entries.filter((e) => fits(answers.shownOf(e), asked)));
  return answers.answer(
    undefined,
    undefined,
    { entries, named, ...(note && { note }) },
    { ...asked, save: undefined },
    har,
    saved,
  );
}
