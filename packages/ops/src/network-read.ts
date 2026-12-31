import { nextStep } from '@appdyno/core';
import { afterLine } from './network-acts.js';
import { detailLines, fits, type Asked, type networkAnswers } from './network-answer.js';
import { partLines } from './network-body.js';
import type { ServerContext } from './context.js';
import { byOwnProxy, captures, type Capture } from './network-capture.js';
import { checkedIn, type HowMany } from './network-check.js';
import type { Detail } from './network-detail.js';
import { harAgain } from './network-har-again.js';
import { diffLines } from './network-diff.js';
import { operations } from './network-graphql.js';
import { line } from './network-line.js';
import { openHar } from './network-har-file.js';
import { hasOf, searched } from './network-has.js';
import { judgeBy, judged } from './network-problems.js';
import { saveHar, savePath } from './network-save.js';
import { placeOf } from './network-ties.js';
import type { Session } from './session.js';
import { fileTimingLine } from './network-whole.js';
import { reply, ToolError } from './tool.js';
import { readInside } from './writes.js';
import type { NetworkAnswer, NetworkDetail, NetworkEntry } from '@appdyno/core';

type Answers = ReturnType<typeof networkAnswers>;

/** What of one request a read gives in place of all of it. */
export type Cuts = {
  path?: string | undefined;
  shape?: boolean | undefined;
  diff?: number | undefined;
};
const cutsIn = ({ path, shape, diff }: Cuts) =>
  path !== undefined || shape === true || diff !== undefined;

/**
 * Those parts of a request, as it was kept, as lines after its own: a value, its bodies' shapes, and what differs from
 * another of its list.
 */
async function cutLines(
  one: { e: NetworkEntry; d: NetworkDetail | undefined },
  { entries, detail, bodies }: { entries: NetworkEntry[]; detail: Detail; bodies: boolean },
  { path, shape, diff }: Cuts,
  { clean, shownOf }: Pick<Answers, 'clean' | 'shownOf'>,
) {
  const other = diff === undefined ? undefined : entries.find((e) => e.id === diff);
  if (diff !== undefined && !other) throw new ToolError(`no request ${diff}`, 'NOT_FOUND');
  const was = other && diff !== undefined ? { e: other, d: await detail(diff) } : undefined;
  return [
    line(shownOf(one.e), true),
    ...partLines(one.d, { path, shape }, clean),
    ...(was ? diffLines(was, one, clean, bodies) : []),
  ];
}

/** Refuses ids that a list has not, naming them: a file saved with a request fewer than asked says nothing of it. */
export function mustHave(entries: NetworkEntry[], ids: readonly number[] | undefined, of: string) {
  const none = ids?.filter((id) => !entries.some((e) => e.id === id)) ?? [];
  if (none.length > 0)
    throw new ToolError(`no request ${none.join(', ')}: ${of} has ${entries.length}`, 'NOT_FOUND');
}

/** A list narrowed to the requests that hold `has`, where it is asked, each searched as an answer shows it. */
export const narrowed = async <R extends NetworkAnswer>(
  read: R,
  detail: Detail,
  asked: Asked,
  has: string | undefined,
  { clean, shownOf }: Pick<Answers, 'clean' | 'shownOf'>,
): Promise<{ read: R; asked: Asked }> => {
  if (has === undefined) return { read, asked };
  const shown = { ...read, entries: read.entries.map(shownOf) };
  return searched(shown, detail, asked, hasOf(has, clean, true));
};

/** What a request came after, as a line: of those to its address alone, whose bodies may name what each asked for. */
async function cameLine(
  { device: { serial } }: Session,
  now: Capture,
  entries: NetworkEntry[],
  one: NetworkEntry,
  id: number,
  detail: Detail,
) {
  const alike = entries.filter(
    (e) => e.method === one.method && placeOf(e.url) === placeOf(one.url),
  );
  const operation = await operations(serial, now, alike, detail);
  return afterLine({ serial, since: now.since }, alike, id, operation);
}

/** One request of a capture whole, or the parts of it asked for; with `save`, that request in a HAR too. */
export async function readOne(
  s: Session,
  now: Capture,
  { entries }: NetworkAnswer,
  detail: Detail,
  id: number,
  cuts: Cuts,
  asked: Asked,
  answers: Answers,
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
  const e = answers.shownOf(one);
  const d = await detail(id);
  const { save, overwrite } = asked;
  const saved = () => answers.exportHar(s, now, [one], { save, overwrite });
  // a socket's messages by their text, as many as asked
  if (!cutsIn(cuts)) {
    const after = await cameLine(s, now, entries, one, id, detail);
    return answers.whole(e, d, asked, { ...now, after }, await saved());
  }
  if (!now.bodies && (cuts.path !== undefined || cuts.shape))
    throw new ToolError(
      `path and shape read a body, and this capture keeps none: ${nextStep('capture_network', { action: 'start', bodies: true })}`,
      'INVALID_ARGUMENT',
    );
  const from = { entries, detail, bodies: now.bodies === true };
  const lines = await cutLines({ e: one, d }, from, cuts, answers);
  const to = await saved();
  return reply([...lines, ...(to ? [to] : [])].join('\n'), {
    entries: [e],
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
 * A read or a check of a HAR file, as of a capture: its list, one request whole by its place from 0 or the parts of it
 * asked for, or whether it holds what was asked for. A file is whole as it stands, and nothing of it is waited for.
 * Where a person's own proxy captures for the device, the file is that proxy's export, and what came before the capture
 * is left out.
 */
export async function readHar(
  ctx: ServerContext,
  har: string,
  {
    action,
    id,
    has,
    absent,
    count,
    ...cuts
  }: { action: 'read' | 'check'; id?: number | undefined; has?: string | undefined } & HowMany &
    Cuts,
  asked: Asked,
  answers: Answers,
) {
  const file = readInside(ctx.policy, har);
  const to = asked.save === undefined ? undefined : savePath(ctx.policy, asked.save, file);
  const { entries: all, named, lacks, whole, unchanged } = await openHar(file);
  // a file holds each body to its end, and so is it looked in
  const detail = async (place: number) => (await whole(place, Infinity))?.detail;
  mustHave(all, asked.ids, har);
  const save = async (some: NetworkEntry[]) => {
    if (to === undefined) return undefined;
    const places = new Set(some.flatMap((e) => (e.id === undefined ? [] : [e.id])));
    const { entries, left } = await harAgain(file, places, answers.clean);
    unchanged();
    return saveHar(to, entries, asked.overwrite, left);
  };
  const part =
    lacks && `${all.length} request${all.length === 1 ? '' : 's'} could be read, and ${lacks}`;
  if (id !== undefined) {
    const one = all[id];
    if (!one)
      throw new ToolError(
        `no request ${id}: ${har} has ${all.length}${lacks ? `, and ${lacks}` : ''}`,
        'NOT_FOUND',
      );
    const got = await whole(id, Infinity);
    const held = { entries: all, detail };
    const e = answers.shownOf(one);
    const [first = '', ...rest] = cutsIn(cuts)
      ? await cutLines({ e: one, d: got?.detail }, { ...held, bodies: true }, cuts, answers)
      : detailLines(e, got?.detail, answers.clean, asked, true);
    const lines = [first, ...(cutsIn(cuts) ? [] : fileTimingLine(got?.timings)), ...rest];
    const saved = await save([one]);
    return reply([...lines, ...(saved ? [saved] : [])].join('\n'), {
      entries: [e],
      source: har,
      detail: lines,
      ...(saved && { saved }),
    });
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
        detail,
        lacks: () => Promise.resolve(lacks),
        judge: () => judgeBy(named),
        source: har,
      },
      { ...asked, has, file: from ? `${har} (${from})` : har },
      { absent, count },
      answers,
    );
  const note = [part, from].filter(Boolean).join('; ');
  const list = { entries, named, ...(note && { note }) };
  const asks = await judged(asked, () => judgeBy(named));
  const { read, asked: found } = await narrowed(list, detail, asks, has, answers);
  const saved = await save(read.entries.filter((e) => fits(answers.shownOf(e), found)));
  return answers.answer(undefined, undefined, read, { ...found, save: undefined }, har, saved);
}
