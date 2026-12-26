import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assert, describe, expect, it } from 'vitest';
import { must, WEB_PAGE_MS } from '@appdyno/core';
import type { Tree } from '@appdyno/protocol';
import {
  COPIES_STILL_MS,
  copiesId,
  copiesStale,
  copiesVerdict,
  coverKey,
  repeatedControls,
} from '../src/simcopies.js';
import { CYCLE_MS, Cycling, GAP_MS, KEPT_MS, OWN_MS, regionBetween } from '../src/simcycling.js';
import { pageToCome } from '../src/simpage.js';
import { ALERT_APPEAR_MS, ALERT_WATCH_MS, INERT_QUIET_MS, settle } from '../src/simsettle.js';
import {
  CHECKABLE,
  CLICKABLE,
  EDITABLE,
  SCROLLABLE,
  SCROLLERS,
  TOLERANCE,
  TYPES,
  actionable,
  containerBars,
  hasAlert,
  layoutHash,
  popoverClosing,
  sameLayout,
  scrollIndicators,
} from '../src/simtree.js';

type Node = Tree['nodes'][number];
type Why = { why: string };

/** The rules the host's direct read shares with the runner: RunnerCore's tests read this file too. */
const rules = JSON.parse(
  readFileSync(join(import.meta.dirname, 'fixtures/runner-rules.json'), 'utf8'),
) as {
  times: {
    tolerance: number;
    inertQuietMs: number;
    alertAppearMs: number;
    alertWatchMs: number;
    copiesStillMs: number;
    cycleMs: number;
    gapMs: number;
    keptMs: number;
    ownMs: number;
  };
  regions: (Why & { a: Node[]; b: Node[]; region: string | null })[];
  cyclingTraces: (Why & {
    reads: {
      at: number;
      took?: number;
      region: string | null;
      byItself?: boolean;
      same: boolean;
    }[];
  })[];
  copies: {
    screen: {
      nodes: Node[];
      groups: number[][];
      ids: string[];
      covers: (Why & { hidden: number[]; cover: string })[];
    };
    verdicts: (Why & {
      asked: { places: number[][]; cover: string };
      reads: { at: number; places: number[][]; cover: string; still?: boolean; ask: boolean }[];
    })[];
  };
  digest: { nodes: Node[]; hash: string };
  sameDigest: (Why & { a: Node[]; b: Node[] })[];
  sameLayout: (Why & { a: Node[]; b: Node[]; same: boolean })[];
  actionable: { nodes: Node[]; points: (Why & { x: number; y: number; actionable: boolean })[] }[];
  scrollBars: (Why & { nodes: Node[]; bars: number[] })[];
  containerBars: { nodes: Node[]; screen: { w: number; h: number }; bars: number[] };
  hasAlert: (Why & { nodes: Node[]; has: boolean })[];
  popoverClosing: (Why & { before: Node[]; now: Node[]; closing: boolean })[];
  pageToCome: (Why & { before: Node[]; now: Node[]; comes: boolean })[];
  settleTraces: (Why & {
    quietMs: number;
    maxMs: number;
    pollMs: number;
    readMs: number;
    before: string | null;
    /** What each read sees; the last goes on being seen. */
    screens: string[];
    busy: string[];
    settled: boolean;
    reads: number;
    elapsedMs: number;
  })[];
};

describe('the rules the direct read shares with the runner', () => {
  it('has the runner’s times', () => {
    expect({
      tolerance: TOLERANCE,
      inertQuietMs: INERT_QUIET_MS,
      alertAppearMs: ALERT_APPEAR_MS,
      alertWatchMs: ALERT_WATCH_MS,
      copiesStillMs: COPIES_STILL_MS,
      cycleMs: CYCLE_MS,
      gapMs: GAP_MS,
      keptMs: KEPT_MS,
      ownMs: OWN_MS,
      webPageMs: WEB_PAGE_MS,
    }).toEqual(rules.times);
  });

  it('knows a control’s copies, and what is over those out of reach', () => {
    const { nodes, groups, ids, covers } = rules.copies.screen;
    expect(repeatedControls(nodes)).toEqual(groups);
    expect(groups.map((g) => copiesId(nodes, g))).toEqual(ids);
    for (const c of covers) expect(coverKey(nodes, c.hidden), c.why).toBe(c.cover);
  });

  it("leaves the keyboard's own copies unasked, as the runner does: the dictation key twice under the keys", () => {
    // RunnerCore's testTheKeyboardsOwnCopiesAreNotAsked, the same screens
    const at = (c: string, id: string | undefined, top: number, bottom = top + 10): Node => ({
      p: -1,
      w: 0,
      c,
      ...(id && { id }),
      b: [0, top, 10, bottom],
      f: 1,
    });
    const keyboard = at('Keyboard', undefined, 500, 800);
    const dictation = [at('Button', 'dictation', 810), at('Button', 'dictation', 812)];
    const done = [at('Button', 'done', 440), at('Button', 'done', 460)];
    expect(repeatedControls([...done, keyboard, ...dictation])).toEqual([[0, 1]]);
    expect(repeatedControls([at('Button', 'x', 100), keyboard, at('Button', 'x', 600)])).toEqual([
      [0, 2],
    ]);
    expect(repeatedControls(dictation)).toEqual([[0, 1]]);
  });

  it('asks of copies again when the runner does', () => {
    expect(rules.copies.verdicts.length).toBeGreaterThan(0);
    for (const t of rules.copies.verdicts) {
      let verdict = copiesVerdict(t.asked.places, [], t.asked.cover, 0);
      for (const r of t.reads) {
        const ask = copiesStale(verdict, r.places, r.cover, r.at, r.still);
        expect(ask, `${t.why}, at ${String(r.at)}`).toBe(r.ask);
        if (ask) verdict = copiesVerdict(r.places, [], r.cover, r.at);
      }
    }
  });

  it('settles as the runner does, where its windows are the same', async () => {
    expect(rules.settleTraces.length).toBeGreaterThan(0);
    for (const t of rules.settleTraces) {
      let now = 0;
      let read = 0;
      const answer = await settle({
        actionAt: 0,
        quietMs: t.quietMs,
        // the one place the host goes its own way: what comes after a reaction, as its reads cost less
        firstMs: t.quietMs,
        reactedMs: t.quietMs,
        maxMs: t.maxMs,
        pollMs: t.pollMs,
        before: t.before ?? undefined,
        read: () => {
          now += t.readMs;
          return Promise.resolve(
            must(t.screens[Math.min(read++, t.screens.length - 1)], 'a screen'),
          );
        },
        same: (a, b) => a === b,
        busy: (s) => t.busy.includes(s),
        clock: () => now,
        sleep: (ms) => {
          now += ms;
          return Promise.resolve();
        },
      });
      expect(
        { settled: answer.settled, reads: answer.reads, elapsedMs: answer.elapsedMs },
        t.why,
      ).toEqual({ settled: t.settled, reads: t.reads, elapsedMs: t.elapsedMs });
    }
  });

  it('names the part of the screen two reads differ under as the runner does', () => {
    expect(rules.regions.length).toBeGreaterThan(0);
    for (const c of rules.regions)
      expect(regionBetween(c.a, c.b)?.name ?? null, c.why).toBe(c.region);
  });

  it('knows a part to keep moving by itself when the runner does', () => {
    expect(rules.cyclingTraces.length).toBeGreaterThan(0);
    for (const t of rules.cyclingTraces) {
      const cycling = new Cycling();
      for (const r of t.reads) {
        const region =
          r.region === null ? undefined : { name: r.region, said: '', rest: (l: Node[]) => l };
        expect(
          cycling.same(region, r.byItself ?? true, r.at - (r.took ?? 0), r.at),
          `${t.why}, at ${String(r.at)}`,
        ).toBe(r.same);
      }
    }
  });

  it('leaves what a part known to cycle holds out of a layout', () => {
    const [a, b] = [must(rules.regions[9], 'the slides').a, must(rules.regions[9], 'the slides').b];
    const cycling = new Cycling();
    expect(cycling.rest(b, 0)).toBe(b);
    cycling.same(regionBetween(a, b), true, 0, 0);
    expect(cycling.same(regionBetween(a, b), true, 0, CYCLE_MS)).toBe(true);
    expect(cycling.rest(b, CYCLE_MS).map((n) => n.id)).toEqual([undefined, undefined, 'tap']);
    expect(cycling.rest(b, CYCLE_MS + KEPT_MS + 1)).toBe(b);
  });

  it('computes the digest the runner computes', () => {
    expect(layoutHash(rules.digest.nodes)).toBe(rules.digest.hash);
    for (const c of rules.sameDigest) expect(layoutHash(c.a), c.why).toBe(layoutHash(c.b));
  });

  it('calls the same layouts the same', () => {
    for (const c of rules.sameLayout) expect(sameLayout(c.a, c.b), c.why).toBe(c.same);
  });

  it('knows what a tap can reach', () => {
    for (const { nodes, points } of rules.actionable)
      for (const p of points) expect(actionable(nodes, p.x, p.y), p.why).toBe(p.actionable);
    expect(actionable(undefined, 0, 0)).toBe(true);
  });

  it('finds the bars', () => {
    for (const c of rules.scrollBars) expect(scrollIndicators(c.nodes), c.why).toEqual(c.bars);
    const { nodes, screen, bars } = rules.containerBars;
    expect(containerBars(nodes, screen)).toEqual(bars);
  });

  it('knows an alert', () => {
    for (const c of rules.hasAlert) expect(hasAlert(c.nodes), c.why).toBe(c.has);
  });

  it('knows a popover on its way out', () => {
    expect(rules.popoverClosing.length).toBeGreaterThan(0);
    for (const c of rules.popoverClosing)
      expect(popoverClosing(c.before, c.now), c.why).toBe(c.closing);
  });

  it('knows a web view whose page is yet to come', () => {
    expect(rules.pageToCome.length).toBeGreaterThan(0);
    for (const c of rules.pageToCome) expect(pageToCome(c.before, c.now), c.why).toBe(c.comes);
  });
});

describe('the type tables', () => {
  const swift = readFileSync(
    join(import.meta.dirname, '../../../ios/Runner/ElementTypes.swift'),
    'utf8',
  );
  const inside = (open: string, close: string) => {
    const start = swift.indexOf(open);
    expect(start, open).toBeGreaterThanOrEqual(0);
    return swift.slice(start + open.length, swift.indexOf(close, start));
  };
  const names = new Map(
    [
      ...inside('names: [XCUIElement.ElementType: String] = [', '\n    ]').matchAll(
        /\.(\w+): "(\w+)"/g,
      ),
    ].map((m) => [must(m[1], 'a type'), must(m[2], 'a name')]),
  );
  const table = (name: string) =>
    new Set(
      [...inside(`${name}: Set<XCUIElement.ElementType> = [`, ']').matchAll(/\.(\w+)/g)].map((m) =>
        names.get(must(m[1], 'a type')),
      ),
    );

  it('names the types by raw value as the runner does', () => {
    expect([...names.values()]).toEqual(TYPES);
  });

  it('gives each type the flags the runner gives it', () => {
    expect(table('clickableTypes')).toEqual(CLICKABLE);
    expect(table('editableTypes')).toEqual(EDITABLE);
    expect(table('scrollableTypes')).toEqual(SCROLLABLE);
    expect(table('checkableTypes')).toEqual(CHECKABLE);
  });

  it('looks for bars in the containers the runner looks in', () => {
    const core = readFileSync(
      join(import.meta.dirname, '../../../ios/RunnerCore/Sources/RunnerCore/Layout.swift'),
      'utf8',
    );
    const list = /scrollers: Set<String> = \[(.*)\]/.exec(core)?.[1];
    assert(list);
    expect(new Set([...list.matchAll(/"(\w+)"/g)].map((m) => m[1]))).toEqual(SCROLLERS);
  });
});
