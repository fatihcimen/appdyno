import type { CallScope, NetworkEntry, NetworkRun, ViewerControl, ViewerTold } from '@appdyno/core';
import { whatDiffers } from '@appdyno/ops';
import type { Wholes } from './window-network-cells.js';
import type { Called } from './window-network-repeat.js';
import type { Whole } from './window-network-shows.js';

/** How often a request goes at the most, and how many of it at once: this is a look at one server, and no load on it. */
const MOST_TIMES = 50;
const MOST_AT_ONCE = 5;
const FEWEST_TIMES = 2;
/** The places of an answer that are named where the answers differ. */
const MOST_PLACES = 8;
/** Why none could be sent, in a person's words: what the op says to an agent names its own ids and edits. */
const REFUSED: readonly [RegExp, string][] = [
  [/its question got no yes/, 'Nothing was sent: its question in the window got no yes'],
  [
    /body was not kept whole|not kept as it was/,
    'Its body was not kept whole, so it cannot be sent again as it was',
  ],
  [
    /headers and body were not kept/,
    'Its headers and body were not kept, so it cannot be sent again',
  ],
];
const refusal = (text: string) => REFUSED.find(([said]) => said.test(text))?.[1] ?? text;
const GOES_ON = 'A request is being repeated. Stop it first, or wait for its end';

const within = (n: number, least: number, most: number) =>
  Math.min(Math.max(Math.round(n) || least, least), most);

/** An answer as what tells it from another: how it ended, and its body. */
const kindOf = ({ entry, detail }: Whole) =>
  JSON.stringify([
    entry.status,
    entry.error,
    detail?.responseBody,
    detail?.responseBodySize ?? entry.bytes,
  ]);

/** An answer with a body that was not kept as text: another of its size may not be the same. */
const isUnread = ({ entry, detail }: Whole) =>
  detail?.responseBody === undefined && (detail?.responseBodySize ?? entry.bytes ?? 0) > 0;

/** Where the JSON of an answer is not that of the first, by its paths. */
const placesOf = (first: Whole, one: Whole, clean: (text: string) => string) => {
  const of = (w: Whole) => ({ e: w.entry, d: w.detail });
  return whatDiffers(of(first), of(one), clean).differ.flatMap((x) =>
    x.in === 'response' && x.at ? clean(x.at.startsWith('[') ? `$${x.at}` : `$.${x.at}`) : [],
  );
};

/**
 * A request of the capture sent again several times from this Mac, a few at once, by the op it is sent once by; told as
 * each comes: how it ended and how long it took, whether its answer was the first's, and where the answers differ, with
 * no value of them. One at a time in a window; its Stop, another capture and the window's close let no more go. A
 * person is asked once for all of them, where one sent again is asked about at all.
 */
export function runControls(o: {
  tell: (m: ViewerTold<'network'>) => void;
  answer: (m: Record<string, unknown>) => void;
  send: (args: Record<string, unknown>, ask: CallScope['ask']) => Promise<Called>;
  refresh: () => Promise<void>;
  ask: CallScope['ask'];
  wholes: Wholes;
  clean: (text: string) => string;
  /** When the capture that runs began: none while none does. */
  since: () => number | undefined;
}) {
  let now: { stopped?: true } | undefined;
  const stop = () => {
    if (now) now.stopped = true;
    return Promise.resolve();
  };

  const askOnce = (times: number): CallScope['ask'] => {
    let said: Promise<boolean> | undefined;
    if (!o.ask) return undefined;
    const ask = o.ask;
    const lost = `It goes ${times} times, and its server acts on each: an order, a payment or a message may go that often`;
    return (question, about) => (said ??= ask(`${question} ${lost}.`, { ...about, lost }));
  };

  const networkRepeatMany = async (m: ViewerControl<'networkRepeatMany'>) => {
    if (now) {
      o.answer({ ok: false, text: GOES_ON });
      return;
    }
    const mine: { stopped?: true } = (now = {});
    const since = o.since();
    const times = within(m.times, FEWEST_TIMES, MOST_TIMES);
    const atOnce = within(m.atOnce, 1, MOST_AT_ONCE);
    const ask = askOnce(times);
    const done: NetworkRun[] = [];
    const [kinds, places] = [new Set<string>(), new Set<string>()];
    let first: Whole | undefined;
    let unread: true | undefined;
    let why: string | undefined;
    let left = times;
    const say = (over?: true) =>
      o.tell({
        runs: {
          id: m.id,
          times,
          atOnce,
          done: [...done],
          kinds: kinds.size,
          ...(places.size > 0 && { differ: [...places].slice(0, MOST_PLACES) }),
          ...(unread && { unread }),
          ...(why !== undefined && { why: o.clean(why) }),
          ...(mine.stopped && { stopped: true }),
          ...(over && { over }),
        },
      });
    const goes = () => left > 0 && !mine.stopped && why === undefined && o.since() === since;
    const one = async () => {
      left--;
      const { answer, data } = await o.send({ action: 'send', id: m.id, edit: [] }, ask);
      const entry = (data?.entries as NetworkEntry[] | undefined)?.[0];
      if (!answer.ok || !entry) {
        why ??= refusal(answer.text);
        return;
      }
      const whole = (entry.id !== undefined && (await o.wholes([entry.id])).get(entry.id)) || {
        entry,
        detail: undefined,
      };
      first ??= whole;
      if (isUnread(whole)) unread = true;
      const unlike = kindOf(whole) !== kindOf(first);
      kinds.add(kindOf(whole));
      if (unlike) for (const at of placesOf(first, whole, o.clean)) places.add(at);
      const { id, status, ms, bytes, error } = entry;
      done.push({
        ...(id !== undefined && { id }),
        ...(status && { status }),
        ...(ms !== undefined && { ms }),
        ...(bytes !== undefined && { bytes }),
        ...(error && { error: o.clean(error) }),
        ...(unlike && { unlike }),
      });
      say();
    };
    say();
    try {
      await Promise.all(
        Array.from({ length: atOnce }, async () => {
          while (goes()) await one();
        }),
      );
    } catch (e) {
      why ??= (e as Error).message;
    } finally {
      now = undefined;
      if (left > 0 && why === undefined) mine.stopped = true;
      say(true);
    }
    await o.refresh();
  };

  return { networkRepeatMany, networkRepeatStop: stop };
}
