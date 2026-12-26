import { basename } from 'node:path';

/** A module the app has loaded: whether it is the app's own, and whether its symbols were found. */
export type DebugModule = { name: string; own: boolean; symbols: boolean };

export type DebugFrame = {
  /** Its place on its thread's stack, 0 the call it is in: what a caller names it by. */
  index: number;
  /** The debugger's own number for it, good until the app runs on. */
  id: number;
  name: string;
  module?: string;
  /** Of the app's own code, and not the system's. */
  own: boolean;
  /** Of the app's own code, with no symbols to name it by. */
  bare?: boolean;
  file?: string;
  line?: number;
};

export type DebugThread = { id: number; name: string; main: boolean; frames: DebugFrame[] };

/** A frame as the protocol gives it. */
export type DapFrame = {
  id: number;
  name: string;
  line?: number;
  moduleId?: string | number;
  instructionPointerReference?: string;
  source?: { path?: string };
};

/** A stack's frames: with a file and a line where the debugger has the source's, and not an instruction's. */
export const framesOf = (
  frames: readonly DapFrame[],
  modules: ReadonlyMap<string, DebugModule>,
): DebugFrame[] =>
  frames.map((f, index) => {
    const module = modules.get(String(f.moduleId));
    const path = f.source?.path;
    // a frame with no source has the path of its module and its symbol, and the line of an instruction
    const known = path !== undefined && !path.includes('`') && (f.line ?? 0) > 0;
    return {
      index,
      id: f.id,
      name: f.name,
      ...(module && { module: module.name }),
      own: module?.own ?? false,
      ...(module?.own && !module.symbols && { bare: true }),
      ...(known && { file: path, line: f.line }),
    };
  });

/** The nearest frame of the app's own code that has a line: where a person would look first. */
export const ownFrame = (frames: readonly DebugFrame[]) =>
  frames.find((f) => f.own && f.line !== undefined);

/** `total(_:) Cart.swift:31`, or its module where it has no line. */
export function frameText(f: DebugFrame) {
  if (f.file !== undefined) return `${f.name} ${basename(f.file)}:${f.line ?? '?'}`;
  if (f.bare) return `? (${f.module ?? 'the app'}, no symbols)`;
  return f.module ? `${f.name} (${f.module})` : f.name;
}

/**
 * A stack to read: the app's own frames, the call it is in and what its own code called, by their numbers. The
 * system's others are a count, as a screen of them says nothing of the app.
 */
export function stackLines(frames: readonly DebugFrame[]): string[] {
  const lines: string[] = [];
  let run: DebugFrame[] = [];
  const told = () => {
    const [only] = run;
    if (only && run.length === 1) lines.push(`#${only.index} ${frameText(only)}`);
    else if (only) {
      const modules = [...new Set(run.flatMap((f) => f.module ?? []))];
      lines.push(`   … ${run.length} of ${modules.join(', ') || 'the system'}`);
    }
    run = [];
  };
  for (const f of frames) {
    const caller = frames[f.index + 1];
    if (!(f.own || f.index === 0 || (caller?.own && caller.line !== undefined))) {
      run.push(f);
      continue;
    }
    told();
    lines.push(`#${f.index} ${frameText(f)}`);
  }
  told();
  return lines;
}

/** Calls a main thread waits for input in: a run loop's on Apple's systems, a looper's on Android. */
const WAITS =
  /^(mach_msg|__CFRunLoopServiceMachPort|android\.os\.MessageQueue\.(nativePollOnce|next))/;

/** What the main thread is doing, in a line: where a hang sits, or that there is none. */
export function whereMain({ frames }: DebugThread) {
  const [top] = frames;
  if (!top) return 'the main thread has no call on it';
  const mine = ownFrame(frames);
  if (!mine)
    return WAITS.test(top.name)
      ? 'the main thread waits for input: it is not held'
      : `the main thread is in ${frameText(top)}, with no line of the app's own on it`;
  // one the linker merged with others, or with no symbol, says nothing of what was called
  const called = frames.slice(0, mine.index).findLast((f) => !/^(<|\?)/.test(f.name));
  return `the main thread is in ${frameText(mine)}${called ? `, which called ${called.name}` : ''}`;
}
