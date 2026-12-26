import { basename } from 'node:path';
import type { DebugFrame, DebugStacks, DebugThread } from '@appdyno/core';
import { sampleTree, type SampleCall } from './sample-tree.js';

/** How long the app is looked at, and how often: one in no call for a second is not held. */
export const LOOK = { seconds: 1, everyMs: 20 };

/** The images of the app's own folder, by the names the call graph has for them. */
const ownImages = (report: string) =>
  new Set(
    report
      .slice(Math.max(0, report.indexOf('Binary Images:')))
      .split('\n')
      .flatMap((l) => /\.app\/.*$/.exec(l)?.[0] ?? [])
      .map((path) => basename(path.trim())),
  );

/** `Cart.swift:31`; the compiler's own code, and a line 0, are no place in a source. */
const placeOf = (at = '') => {
  const [, file, line] = /^([^/<][^:]*):(\d+)$/.exec(at) ?? [];
  return file && Number(line) > 0 ? { file, line: Number(line) } : {};
};

/** The way down the calls most looks found, the outermost first. */
function busiest(thread: SampleCall) {
  const calls: SampleCall[] = [];
  for (let at = most(thread.kids); at; at = most(at.kids)) calls.push(at);
  return calls;
}
const most = (kids: SampleCall[]) =>
  kids.reduce<SampleCall | undefined>((a, k) => (a && a.count >= k.count ? a : k), undefined);

/** How many of a thread's looks found it in this call, on whichever of its lines. */
const looksIn = (kids: SampleCall[], symbol: string): number =>
  kids.reduce((n, k) => n + (k.symbol === symbol ? k.count : looksIn(k.kids, symbol)), 0);

/** `Thread_1   DispatchQueue_1: com.apple.main-thread  (serial)`, `Thread_2: a name`, or no name at all. */
const nameOf = (symbol: string, i: number) =>
  i === 0 ? 'main' : (/:\s*(.+?)(?:\s+\(\w+\))?$/.exec(symbol)?.[1] ?? `thread ${i + 1}`);

/** Each thread's stack out of a report of macOS's `sample`, and how much of the time the main one was where it is. */
export function stacksOfSample(report: string): DebugStacks {
  const own = ownImages(report);
  const roots = sampleTree(report);
  const threads = roots.map((root, i): DebugThread => {
    const frames = busiest(root)
      .toReversed()
      .map(({ symbol, image, at }, index): DebugFrame => ({
        index,
        id: index,
        name: symbol,
        ...(image && { module: image }),
        own: own.has(image),
        ...(own.has(image) && symbol === '???' && { bare: true }),
        ...placeOf(at),
      }));
    return { id: i + 1, name: nameOf(root.symbol, i), main: i === 0, frames };
  });
  const [main] = roots;
  const at = threads[0]?.frames;
  const mine = at?.find((f) => f.own && f.line !== undefined);
  if (!main || !mine) return { threads };
  const share = main.count > 0 ? looksIn(main.kids, mine.name) / main.count : 0;
  return { threads, held: { seconds: LOOK.seconds, share } };
}
