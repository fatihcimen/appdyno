import { basename } from 'node:path';
import type { DebugAt, DebugBreakpoint } from './types.js';

/** What stops at a throw, in place of a line or a function. */
export const AT_THROW = 'throw';

type Placed = { id?: number; verified: boolean; line?: number; source?: { path?: string } };
type Kept = DebugBreakpoint & { id?: number };
type Ask = (command: string, args: object) => Promise<unknown>;

const lineOf = (at: string) => /^(.+):(\d+)$/.exec(at);

/** Whether it names a line of a file, and not a function or a throw. */
export const isLine = (at: string) => lineOf(at) !== null;

/**
 * The breakpoints of one app. The protocol sets all of a file's at once, or all of the functions', in place of those
 * there were: so each change sends its kind anew.
 */
export class Breakpoints {
  private kept: Kept[] = [];

  constructor(
    private readonly ask: Ask,
    private readonly throws: readonly string[],
  ) {}

  get list(): DebugBreakpoint[] {
    return this.kept.map(({ id: _, ...b }) => b);
  }

  /** Those an event names, by the words they were set by. */
  hit(ids: readonly number[] = []) {
    return this.kept.filter((k) => k.id !== undefined && ids.includes(k.id)).map((k) => k.at);
  }

  /** Sets one, in place of another by the same words: none where no code is there, and all is as it was. */
  async add(b: DebugAt): Promise<DebugBreakpoint | undefined> {
    const was = this.kept;
    this.kept = [...was.filter((k) => k.at !== b.at), { ...b }];
    if (await this.place(b.at)) return this.list.at(-1);
    this.kept = was;
    await this.place(b.at);
    return undefined;
  }

  /** Takes away the one set by these words, or all. */
  async remove(at?: string) {
    const gone = this.kept.filter((k) => at === undefined || k.at === at);
    this.kept = this.kept.filter((k) => !gone.includes(k));
    const kinds = new Map(
      gone.map((k) => [k.at === AT_THROW ? AT_THROW : lineOf(k.at)?.[1], k.at]),
    );
    for (const any of kinds.values()) await this.place(any);
    return gone.length;
  }

  /** Every breakpoint of `at`'s kind set as they are kept: whether `at` met code. */
  private async place(at: string): Promise<boolean> {
    if (at === AT_THROW) {
      const on = this.kept.some((k) => k.at === at);
      await this.ask('setExceptionBreakpoints', { filters: on ? this.throws : [] });
      return true;
    }
    const file = lineOf(at)?.[1];
    const mine = this.kept.filter((k) => k.at !== AT_THROW && lineOf(k.at)?.[1] === file);
    const set = mine.map((k) => ({
      ...(file ? { line: Number(lineOf(k.at)?.[2]) } : { name: k.at }),
      ...(k.when && { condition: k.when }),
      ...(k.hits && { hitCondition: String(k.hits) }),
    }));
    const { breakpoints } = (await (file
      ? this.ask('setBreakpoints', {
          source: { name: basename(file), path: file },
          breakpoints: set,
        })
      : this.ask('setFunctionBreakpoints', { breakpoints: set }))) as { breakpoints: Placed[] };
    let met = false;
    for (const [i, k] of mine.entries()) {
      const p = breakpoints[i];
      if (p?.id !== undefined) k.id = p.id;
      if (p?.line !== undefined) k.line = p.line;
      if (p?.source?.path !== undefined) k.file = p.source.path;
      if (k.at === at) met = p?.verified ?? false;
    }
    return met;
  }
}
