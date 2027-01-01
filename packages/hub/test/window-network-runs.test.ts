import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { runControls } from '../src/window-network-runs.js';

/** What an op's send came back with, the next each time; and how many were on their way at once at the most. */
function server(
  answers: (at: number) => {
    status?: number;
    ms: number;
    bytes?: number;
    body?: string;
    error?: string;
  },
  o: { wait?: () => Promise<void>; asks?: boolean } = {},
) {
  const [told, said, asked]: [Record<string, unknown>[], Record<string, unknown>[], string[]] = [
    [],
    [],
    [],
  ];
  const kept = new Map<number, { entry: NetworkEntry; detail: NetworkDetail }>();
  let [sent, going, most, capture, refused] = [0, 0, 0, 7, ''];
  const controls = runControls({
    tell: (m) => void told.push(m),
    answer: (m) => void said.push(m),
    send: async (args, ask) => {
      if (refused) return { answer: { ok: false, text: refused }, data: undefined };
      if (o.asks && !(await ask?.('Send POST x again from this Mac on d? twice.', ABOUT)))
        return { answer: { ok: false, text: 'was not allowed' }, data: undefined };
      const at = sent++;
      most = Math.max(most, ++going);
      await (o.wait?.() ?? Promise.resolve());
      going--;
      const { body, ...rest } = answers(at);
      const entry = { id: 100 + at, again: args.id as number, method: 'GET', ...rest };
      kept.set(entry.id, {
        entry,
        detail: {
          requestHeaders: {},
          responseHeaders: { Date: `${at}`, 'Set-Cookie': `sid=secret-${at}` },
          ...(body !== undefined && { responseBody: body }),
        },
      });
      return { answer: { ok: true, text: 'sent' }, data: { entries: [entry] } };
    },
    refresh: () => Promise.resolve(),
    ask: (question, about) => {
      asked.push(`${question} | ${about.lost}`);
      return Promise.resolve(true);
    },
    wholes: (ids) => Promise.resolve(new Map([...kept].filter(([id]) => ids.includes(id)))),
    clean: (text) => text.replaceAll(/secret-\w+/g, '•••'),
    since: () => capture,
  });
  const runs = () => told.at(-1)?.runs as Record<string, unknown> & { done: unknown[] };
  const over = () => expect.poll(() => runs().over).toBe(true);
  return {
    ...controls,
    told,
    said,
    asked,
    runs,
    over,
    sent: () => sent,
    most: () => most,
    another: () => {
      capture++;
    },
    refuse: (why: string) => {
      refused = why;
    },
  };
}
const ABOUT = { serial: 'd', device: 'd', name: 'capture_network send', doing: 'Send', lost: 'x' };
const many = (id: number, times: number, atOnce: number) =>
  ({ op: 'control', name: 'networkRepeatMany', id, times, atOnce }) as const;

describe('a request sent again several times', () => {
  it('goes as often as asked and no more at once than asked, each told as it came', async () => {
    const s = server((at) => ({ status: at === 3 ? 503 : 200, ms: 100 + at, body: '{"a":1}' }), {
      wait: () => new Promise((r) => setTimeout(r, 5)),
    });
    await s.networkRepeatMany(many(4, 6, 2));
    await s.over();
    expect(s.sent()).toBe(6);
    expect(s.most()).toBe(2);
    expect(s.runs()).toMatchObject({ id: 4, times: 6, atOnce: 2, kinds: 2 });
    expect(s.runs().done).toHaveLength(6);
    expect(s.runs().done).toContainEqual({ id: 103, status: 503, ms: 103, unlike: true });
    expect(s.told.map((m) => (m.runs as { done: unknown[] }).done.length)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 6,
    ]);
  });

  it('never goes more than 50 times, nor more than 5 at once, whatever is asked', async () => {
    const s = server(() => ({ status: 200, ms: 1 }), {
      wait: () => new Promise((r) => setTimeout(r, 1)),
    });
    await s.networkRepeatMany(many(4, 9_999, 99));
    await s.over();
    expect([s.sent(), s.most()]).toEqual([50, 5]);
    await s.networkRepeatMany(many(4, -3, 0));
    await s.over();
    expect(s.runs()).toMatchObject({ times: 2, atOnce: 1 });
  });

  it('says where the answers were not the same, and no value of them', async () => {
    const s = server((at) => ({
      status: 200,
      ms: 1,
      body: JSON.stringify({ ok: true, at, token: `secret-${at}`, items: [{ n: 1 }] }),
    }));
    await s.networkRepeatMany(many(4, 3, 1));
    await s.over();
    expect(s.runs()).toMatchObject({ kinds: 3, differ: ['$.at', '$.token'] });
    expect(JSON.stringify(s.told)).not.toContain('secret-');
  });

  it('says that it does not know the content of a body that was not kept', async () => {
    const s = server(() => ({ status: 200, ms: 1, bytes: 9 }));
    await s.networkRepeatMany(many(4, 2, 1));
    await s.over();
    expect(s.runs()).toMatchObject({ kinds: 1, unread: true });
  });

  it('stops: what is on its way comes, and no more goes', async () => {
    let on: () => void = () => undefined;
    const s = server(() => ({ status: 200, ms: 1 }), {
      wait: () => new Promise((r) => (on = r)),
    });
    void s.networkRepeatMany(many(4, 10, 1));
    await expect.poll(() => s.sent()).toBe(1);
    // another asked for meanwhile is refused, as this one goes on
    await s.networkRepeatMany(many(5, 2, 1));
    expect(s.said.at(-1)).toMatchObject({ ok: false });
    await s.networkRepeatStop();
    on();
    await s.over();
    expect(s.sent()).toBe(1);
    expect(s.runs()).toMatchObject({ stopped: true, id: 4 });
  });

  it('ends with the capture it was of, and at the first that could not be sent', async () => {
    const s = server(() => ({ status: 200, ms: 1 }), {
      wait: async () => {
        await Promise.resolve();
        s.another();
      },
    });
    await s.networkRepeatMany(many(4, 10, 1));
    await s.over();
    expect(s.sent()).toBe(1);
    const t = server(() => ({ status: 200, ms: 1 }));
    t.refuse("request 4's body was not kept whole (5000000 B: over 4 MB): give it with body=");
    await t.networkRepeatMany(many(4, 10, 3));
    await t.over();
    expect(t.runs()).toMatchObject({
      why: 'Its body was not kept whole, so it cannot be sent again as it was',
      done: [],
    });
  });

  it('asks a person once for all of them, saying how often it goes', async () => {
    const s = server(() => ({ status: 200, ms: 1 }), { asks: true });
    await s.networkRepeatMany(many(4, 8, 4));
    await s.over();
    expect(s.asked).toHaveLength(1);
    expect(s.asked[0]).toContain('It goes 8 times, and its server acts on each');
    expect(s.runs().done).toHaveLength(8);
  });

  it('counts one with no answer as its own kind, with why', async () => {
    const s = server((at) =>
      at ? { ms: 30_000, error: 'no answer in 30 s' } : { status: 200, ms: 1 },
    );
    await s.networkRepeatMany(many(4, 2, 1));
    await s.over();
    expect(s.runs()).toMatchObject({ kinds: 2 });
    expect(s.runs().done[1]).toEqual({
      id: 101,
      ms: 30_000,
      error: 'no answer in 30 s',
      unlike: true,
    });
  });
});
