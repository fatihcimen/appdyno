import type { Answered, Seen } from './network-har-keys.js';

/** An answer among those a request got in turn, as a rule that runs out gives it. */
export type Turn = Pick<
  Answered,
  'status' | 'type' | 'body' | 'header' | 'has' | 'turn' | 'times' | 'tried'
>;

/** Whether a request was sent again after `a` had failed: begun once `a` had ended, where the file says when. */
const triedAgain = (a: Seen, b: Seen) =>
  a.status >= 400 && a.ended !== undefined && b.began !== undefined && b.began >= a.ended;

/**
 * The answers that were given in turn within one address, query and operation, each as often as it was given in a row,
 * in their order: what rules that run out give one after the other. With `exact` the last runs out too, so that one
 * request more is answered by none, and requests their bodies tell apart are held to their order where one was sent
 * after another had failed: they are one request's attempts (`tried`). None for a request always answered alike, nor
 * for bodies that nothing tells apart though they differ, as whose turn it is then is not known.
 */
export function turnsOf(
  group: Seen[],
  address: number,
  alike: (a: Seen, b: Seen) => boolean,
  exact: boolean,
) {
  const known = (s: Seen) => {
    // a body that has its values in another order is the same one
    const like = JSON.stringify(s.keys.toSorted());
    return s.gone.every((g) => JSON.stringify(g.keys.toSorted()) === like);
  };
  const given = group
    .filter(known)
    .flatMap((owner) => [...owner.gone, owner].map((answer) => ({ owner, answer })))
    .sort((a, b) => a.answer.at - b.answer.at);
  // what is held to one order: each request answered apart is a line of its own, and attempts share theirs
  const line = new Map<Seen, Set<Seen>>();
  for (const s of group)
    if (known(s) && s.gone.some((g) => !alike(g, s))) line.set(s, new Set([s]));
  for (const [i, b] of exact ? given.entries() : []) {
    const a = given[i - 1];
    if (!a || a.owner === b.owner || alike(a.answer, b.answer)) continue;
    if (!triedAgain(a.answer, b.answer)) continue;
    const both = new Set([
      ...(line.get(a.owner) ?? [a.owner]),
      ...(line.get(b.owner) ?? [b.owner]),
    ]);
    for (const s of both) line.set(s, both);
  }
  const turns = new Map<Seen, Turn[]>();
  for (const [order, held] of [...new Set(line.values())].entries()) {
    let last: { owner: Seen; answer: Seen; run: Turn } | undefined;
    let place = 0;
    for (const { owner, answer } of given.filter((g) => held.has(g.owner))) {
      if (last?.owner === owner && alike(last.answer, answer)) {
        last.run.times = (last.run.times ?? 0) + 1;
        const { type, body, header } = answer;
        Object.assign(last.run, { type, body, header });
        last = { ...last, answer };
        continue;
      }
      const runs = turns.get(owner) ?? [];
      const { status, type, body, header, at } = answer;
      const run: Turn = {
        ...{
          status,
          type,
          body,
          header,
          has: owner.own ?? owner.has,
          turn: runs.length + 1,
          times: 1,
        },
        tried: { address, order, place: place++, at },
      };
      turns.set(owner, [...runs, run]);
      last = { owner, answer, run };
    }
  }
  if (!exact)
    for (const [s, runs] of turns)
      Object.assign(runs.at(-1) ?? {}, { times: undefined, has: s.has });
  return turns;
}
