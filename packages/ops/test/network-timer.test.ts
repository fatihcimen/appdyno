import { describe, expect, it } from 'vitest';
import { timersIn, type Ask } from '../src/network-timer.js';

let ids = 0;
/** Requests of one address at these seconds, each answered in 80 ms unless said. */
const asks = (seconds: number[], over: Partial<Ask> = {}): Ask[] =>
  seconds.map((s) => ({
    id: ids++,
    key: 'GET api.test/v1/status',
    at: s * 1_000,
    ms: 80,
    ok: true,
    ...over,
  }));
/** The actions, by the seconds they began at. */
const began = (...seconds: number[]) => seconds.map((s) => s * 1_000);
/** The seconds of the requests each timer sent, the one that set it going left out. */
const timed = (list: Ask[], actions: number[]) =>
  timersIn(list, actions).map((t) => ({
    every: t.everyMs,
    at: t.ids.map((id) => (list.find((a) => a.id === id)?.at ?? 0) / 1_000),
  }));

describe('requests an app sends on a timer', () => {
  it('are told by an even beat that no action keeps, the first left to what set it going', () => {
    const poll = asks([1.1, 6.2, 11.2, 16.4, 21.3]);
    expect(timed(poll, began(1, 4, 9.5, 12, 20))).toEqual([
      { every: 5_100, at: [6.2, 11.2, 16.4, 21.3] },
    ]);
    // with one action alone, and with none
    expect(timed(poll, began(1))[0]?.at).toHaveLength(4);
    expect(timed(poll, [])[0]?.at).toHaveLength(4);
  });

  it('are told beside one an action sent to the same address between two of them', () => {
    const list = [...asks([0, 5, 10, 15, 20]), ...asks([12.3])];
    expect(timed(list, began(3, 12.2, 17))).toEqual([{ every: 5_000, at: [5, 10, 15, 20] }]);
  });

  it('are told of each address by itself, and again after a stop', () => {
    const other = asks([0.5, 10.5, 20.5, 30.5], { key: 'POST api.test/v1/beat' });
    const list = [...asks([0, 5, 10, 15, 47, 52, 57, 62]), ...other];
    expect(timed(list, began(2, 33)).map((t) => [t.every, t.at.length])).toEqual([
      [5_000, 3],
      [5_000, 3],
      [10_000, 3],
    ]);
  });

  it('are told from the first, however long it goes on', () => {
    const polls = asks(Array.from({ length: 450 }, (_, i) => i * 2 + (i % 3) / 10));
    const [timer, ...more] = timersIn(polls, began(1, 300, 700));
    expect(more).toEqual([]);
    expect(timer?.ids).toEqual(polls.slice(1).map((a) => a.id));
    expect(timer).toMatchObject({ everyMs: 2_000, first: 0 });
    // one an action sent among the old ones is no poll
    const [other] = asks([100.9]);
    expect(timersIn([...polls, ...(other ? [other] : [])], [])[0]?.ids).toHaveLength(449);
  });

  it.each<[string, Ask[], number[]]>([
    ['three alone, which chance spaces evenly too', asks([0, 5, 10]), began(2)],
    ['an uneven beat', asks([0, 3, 11, 14, 24]), began(2)],
    // a flow that taps Refresh on an even beat, the request 0.1 to 0.7 s after each tap
    ['a beat the actions keep', asks([1.1, 4.7, 7.2, 10.4, 13.1]), began(1, 4, 7, 10, 13)],
    // every other action sends it, and the action between begins now before it and now after
    [
      'a beat every other action keeps',
      asks([1, 5, 9, 13, 17]),
      began(0.5, 0.95, 4.5, 5.1, 8.5, 8.9, 12.5, 13.05, 16.5, 16.9),
    ],
    ['pages read one after another', asks([0, 1.2, 2.4, 3.6, 4.8], { ms: 1_100 }), began(0)],
    ['a burst', asks([0, 0.2, 0.4, 0.6, 0.8]), began(0)],
    ['a request tried again after each failure', asks([0, 2, 4, 6, 8], { ok: false }), began(0)],
    [
      'an address asked all the time, where some fall on a beat',
      asks([0, 1.3, 2.9, 5, 6.1, 7.7, 10, 11.6, 12.2, 15, 16.7, 18.1, 20]),
      began(0),
    ],
  ])('are not taken to be %s', (_, list, actions) => {
    expect(timed(list, actions)).toEqual([]);
  });

  it('are looked for in little time in a long capture', () => {
    const list = Array.from({ length: 40 }, (_, k) =>
      asks(
        Array.from({ length: 250 }, (_v, i) => i * 1.7 + ((i * 7_919) % 13) / 10),
        { key: `GET /${k}` },
      ),
    ).flat();
    const from = performance.now();
    timersIn(
      list,
      Array.from({ length: 500 }, (_, i) => i * 900),
    );
    expect(performance.now() - from).toBeLessThan(150);
  });
});
