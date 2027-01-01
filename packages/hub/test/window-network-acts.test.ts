import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { InputEvent } from '@appdyno/core';
import { appendActivity, type ActivityLine } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { actsBeside } from '../src/window-network-acts.js';
import { WINDOW } from '../src/measures.js';
import { running } from './network-running.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-acts-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

const T = Date.parse('2026-12-26T10:00:00.000Z');
const call = (at: number, tool: string, more: Partial<ActivityLine> = {}): ActivityLine => ({
  at: T + at,
  tool,
  ms: 300,
  ok: true,
  args: {},
  ...more,
});
const asked = (id: number, at: number, url = `https://a.test/${id}`) => ({
  id,
  method: 'GET',
  url,
  status: 200,
  ms: 10,
  at: new Date(T + at + 10).toISOString(),
});
const touch = (p: 0 | 1 | 2, x: number, y: number): InputEvent => ({ kind: 'touch', p, x, y });

type Told = { id: number; act?: number; actMs?: number; everyMs?: number };
/** Each request by the words of the act it came after, and how long after. */
const words = (m: { entries?: unknown[]; acts?: { id: number; said: string }[] }) =>
  ((m.entries ?? []) as Told[]).map((e) => {
    const act = m.acts?.find((a) => a.id === e.act);
    return e.everyMs ? `every ${e.everyMs}` : act ? `${act.said} +${e.actMs ?? ''}` : '';
  });

describe('when each request of the list began', () => {
  const at = (ms: number) => new Date(T + ms).toISOString();
  const times = (m: { entries?: unknown[]; found?: unknown[]; past?: unknown[] }) =>
    [m.entries, m.found, m.past].map((part) => (part as { at?: string }[] | undefined)?.[0]?.at);

  it('tells four GraphQL operations sent to one address at regular intervals from one that repeats', () => {
    const acts = actsBeside('apart');
    const sent = (named: string[]) =>
      named.map((operation, n) => ({
        ...asked(n, 1_000 + n * 5_000, 'https://a.test/graphql'),
        method: 'POST',
        operation,
      }));
    const told = (named: string[]) => words(acts.beside({ since: T, entries: sent(named) }));
    expect(told(['Cart', 'User', 'Offers', 'Orders'])).toEqual(['', '', '', '']);
    expect(told(['Cart', 'Cart', 'Cart', 'Cart'])).toEqual([
      '',
      'every 5000',
      'every 5000',
      'every 5000',
    ]);
  });

  it('is told of one that ended too, whose capture says when it ended, and moves with no read', () => {
    const acts = actsBeside('emulator-1');
    const poll = { id: 0, url: 'https://a.test/feed' };
    const going = { ...poll, inFlight: true, ms: 40_000, at: at(0) };
    const ended = { ...poll, status: 200, ms: 43_000, at: at(43_000) };
    expect(times(acts.beside({ since: T, entries: [going] }))[0]).toBe(at(0));
    const list = { since: T, entries: [ended], found: [ended], past: [ended] };
    expect(times(acts.beside(list))).toEqual([at(0), at(0), at(0)]);
    expect(times(acts.beside(list))).toEqual([at(0), at(0), at(0)]);
  });

  it("is as a file has it, and a count's or one with no time is left as it is", () => {
    const acts = actsBeside('emulator-1');
    const one = { id: 0, url: 'https://a.test/x', ms: 500, at: at(0) };
    expect(times(acts.beside({ har: { path: '/a.har' }, entries: [one] }))[0]).toBe(at(0));
    expect(times(acts.beside({ entries: [{ direction: 'out', packets: 3 }] }))[0]).toBeUndefined();
    expect(times(acts.beside({ entries: [{ id: 1, url: 'https://a.test/y', ms: 5 }] }))[0]).toBe(
      undefined,
    );
  });
});

describe('what each request of the list came after', () => {
  it("is an agent's call, in the words the Activity pane has for it, with who made it", () => {
    const acts = actsBeside('emulator-1');
    acts.heard(
      call(0, 'tap_screen', { done: 'tapped @7rwa "Place order"', client: 'Test Client' }),
    );
    const m = acts.beside({ since: T, entries: [asked(0, 120), asked(1, 20_000)] });
    expect(words(m)).toEqual(['Tapped Place order +120', '']);
    expect(m.acts).toEqual([{ id: 1, at: T, said: 'Tapped Place order', client: 'Test Client' }]);
  });

  it('is no call that only looked, nor one that failed', () => {
    const acts = actsBeside('emulator-1');
    acts.heard(call(0, 'launch_app', { done: 'launched dev.app' }));
    acts.heard(call(1_000, 'read_screen'));
    acts.heard(call(2_000, 'tap_screen', { ok: false, code: 'NOT_FOUND' }));
    expect(words(acts.beside({ since: T, entries: [asked(0, 2_500)] }))).toEqual([
      'Launched dev.app +2500',
    ]);
  });

  it('is a call made before the window opened, read once from what the device kept', () => {
    appendActivity('emulator-1', call(-60_000, 'tap_screen', { done: 'tapped @a "Old"' }));
    const pay = call(0, 'tap_screen', { done: 'tapped @a "Pay"' });
    appendActivity('emulator-1', pay);
    const acts = actsBeside('emulator-1');
    // the follower may tell again what the file was just read with
    acts.heard(pay);
    const m = acts.beside({ since: T - 1_000, entries: [asked(0, 50)] });
    expect(words(m)).toEqual(['Tapped Pay +50']);
    expect(m.acts).toHaveLength(1);
  });

  it("is a person's own touch, typing or press in the window, and what a pane of it did", () => {
    const acts = actsBeside('emulator-1');
    acts.input(touch(0, 0.5, 0.5), T);
    acts.input(touch(2, 0.5, 0.5), T + 80);
    acts.input(touch(0, 0.5, 0.8), T + 2_000);
    acts.input(touch(1, 0.5, 0.4), T + 2_100);
    acts.input(touch(2, 0.5, 0.2), T + 2_200);
    acts.input({ kind: 'text', s: 'a' }, T + 4_000);
    acts.input({ kind: 'text', s: 'b' }, T + 4_300);
    acts.input({ kind: 'button', name: 'home' }, T + 8_000);
    acts.heard(call(9_000, 'open_link', { done: 'opened shop://cart', client: WINDOW }));
    const at = [100, 2_150, 4_400, 8_010, 9_100];
    const m = acts.beside({ since: T, entries: at.map((ms, id) => asked(id, ms)) });
    expect(words(m)).toEqual([
      'You tapped +20',
      'You swiped +150',
      'You typed +400',
      'You pressed a key +10',
      'Opened shop://cart +100',
    ]);
    expect(m.acts?.every((a) => a.you === true && a.client === undefined)).toBe(true);
  });

  it("gives back a person's own act, as it goes on and where it touched, and none of an agent's", () => {
    const acts = actsBeside('emulator-1');
    expect(acts.input(touch(0, 0.5, 0.25), T)).toBeUndefined();
    expect(acts.input(touch(2, 0.5, 0.25), T + 80)).toEqual({
      id: 1,
      at: T + 80,
      ms: 0,
      said: 'You tapped',
      you: true,
      touched: { x: 0.5, y: 0.25 },
    });
    const first = acts.input({ kind: 'text', s: 'a' }, T + 4_000);
    const goesOn = acts.input({ kind: 'text', s: 'b' }, T + 4_300);
    expect(first).toMatchObject({ id: 2, at: T + 4_000, said: 'You typed' });
    expect(goesOn).toMatchObject({ id: 2, at: T + 4_000, ms: 300 });
    expect(acts.input({ kind: 'text', s: 'c' }, T + 9_000)).toMatchObject({ id: 3, ms: 0 });
    expect(acts.heard(call(9_500, 'tap_screen', { client: 'Acme Agent' }))).toBeUndefined();
    expect(
      acts.heard(call(9_600, 'open_link', { done: 'opened shop://cart', client: WINDOW })),
    ).toMatchObject({ id: 5, ms: 300, said: 'Opened shop://cart' });
    // a run a person started from the hub is theirs too
    expect(
      acts.heard(call(9_700, 'tap_screen', { done: 'tapped @a "Pay"', byPerson: true })),
    ).toMatchObject({ id: 6, said: 'Tapped Pay' });
  });

  it("says how often a request that repeats comes, and tells only the acts the list's requests came after", () => {
    const acts = actsBeside('emulator-1');
    acts.heard(call(0, 'tap_screen', { done: 'tapped @a "Pay"' }));
    acts.heard(call(100_000, 'tap_screen', { done: 'tapped @a "Later"' }));
    const poll = [0, 1, 2, 3].map((n) => asked(n, 5_000 + n * 5_000, 'https://a.test/status'));
    const m = acts.beside({ since: T, entries: poll });
    expect(words(m)).toEqual(['Tapped Pay +5000', 'every 5000', 'every 5000', 'every 5000']);
    expect(m.acts).toHaveLength(1);
  });

  it('names those a person keeps past the latest, by the timer the list shows them on, and none of a file', () => {
    const acts = actsBeside('emulator-1');
    acts.heard(call(0, 'tap_screen', { done: 'tapped @a "Pay"' }));
    const poll = [1, 2, 3, 4].map((n) => asked(n, n * 5_000, 'https://a.test/status'));
    const [first, ...latest] = poll;
    const m = acts.beside({ since: T, entries: latest, past: [asked(0, 40)] });
    expect(m.past).toMatchObject([{ id: 0, act: 1, actMs: 40 }]);
    expect(m.acts).toHaveLength(1);
    // told alone as one is kept, and as a search of a stopped capture answers
    expect(acts.beside({ past: [first] }).past).toMatchObject([{ id: 1, act: 1, actMs: 5_000 }]);
    expect(acts.beside({ found: [asked(0, 40)] })).toMatchObject({
      found: [{ id: 0, act: 1, actMs: 40 }],
      acts: [{ id: 1, said: 'Tapped Pay' }],
    });
    const file = { har: 'shop.har', entries: [asked(0, 40)] };
    expect(acts.beside(file)).toBe(file);
  });

  it('marks the list as another once a call is heard, as its request came before its line', () => {
    const acts = actsBeside('emulator-1');
    const was = acts.mark();
    acts.heard(call(0, 'read_screen'));
    expect(acts.mark()).toBe(was);
    acts.heard(call(0, 'tap_screen'));
    expect(acts.mark()).not.toBe(was);
  });

  it('is told with the list the pane reads, and with what a search found past it', async () => {
    // after the capture began, which `running` begins now
    const now = Date.now() + 1_000;
    const p = running(2, undefined, { more: () => ({ at: new Date(now + 60).toISOString() }) });
    appendActivity(p.t.device.serial, {
      ...call(0, 'tap_screen', { done: 'tapped @a "Pay"' }),
      at: now,
    });
    const m = await p.after(() => p.control({ name: 'networkRead' }), true);
    expect(words(m)).toEqual(['Tapped Pay +59', 'Tapped Pay +59']);
    const found = await p.find('item/1');
    expect(found.found?.[0]).toMatchObject({ id: 1, actMs: 59 });
  });
});
