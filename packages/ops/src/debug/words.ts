import {
  onLine,
  stackLines,
  whereMain,
  type DebugBreakpoint,
  type DebugLook,
  type DebugStacks,
  type DebugStop,
  type DebugThread,
  type DebugVariable,
} from '@appdyno/core';

/** As many threads beside the main one as say something: most wait in the system. */
const THREADS = 12;

const missing = (threads: readonly Pick<DebugThread, 'frames'>[]) => {
  const bare = new Set(threads.flatMap((t) => t.frames).flatMap((f) => (f.bare ? [f.module] : [])));
  return bare.size > 0
    ? [
        `no symbols for ${[...bare].join(', ')}: install a Debug build, or keep the build's dSYM on this Mac, for names and lines`,
      ]
    : [];
};

export const variableLine = ({ name, type, value }: DebugVariable) =>
  `${onLine(name)}${type ? `: ${onLine(type)}` : ''} = ${onLine(value)}`;

export const lookLines = ({ frame, variables }: DebugLook) => [
  `in #${frame.index}:`,
  ...(variables.length > 0 ? variables.map((v) => `  ${variableLine(v)}`) : ['  no variables']),
];

export const stopWords = ({ what, said }: Pick<DebugStop, 'what' | 'said'>) =>
  said ? `${what}: ${onLine(said)}` : what;

/** Where the app stopped, in a line. */
export const stopLine = (app: string, stop: Pick<DebugStop, 'what' | 'said'>) =>
  `${app} is stopped at ${stopWords(stop)}`;

export const WAY_ON =
  'debug_app continue lets it run on, detach ends the debugging; over, into, out, variables and evaluate look on from here';

/** A stop whole: what it is, its stack, and the values there, or why they could not be read. */
export const stopLines = (stop: DebugStop, look: DebugLook | string) => [
  ...stackLines(stop.frames),
  ...missing([stop]),
  ...(typeof look === 'string' ? [`its values could not be read: ${look}`] : lookLines(look)),
  WAY_ON,
];

/** How long the main thread stayed where it is: what tells a hang from work. */
function stayed({ held }: DebugStacks) {
  if (!held) return '';
  const { seconds, share } = held;
  if (share >= 1) return `; it was there all of the ${seconds} s looked at: it is held`;
  return `; it was there for ${Math.round(share * 100)}% of the ${seconds} s looked at: it is not held`;
}

/** Every thread's stack, the main one whole and first. */
export function stacksText(app: string, stacks: DebugStacks) {
  const { threads } = stacks;
  const [main, ...others] = threads;
  const where = main ? whereMain(main) : 'it has no thread';
  // a thread with the app's own code on it says more than one the system waits in
  const told = others.toSorted(
    (a, b) => Number(b.frames.some((f) => f.own)) - Number(a.frames.some((f) => f.own)),
  );
  const left = told.length - THREADS;
  return {
    done: `${app}: ${where}${stayed(stacks)}`,
    lines: [
      ...missing(threads),
      ...(main ? ['main', ...stackLines(main.frames)] : []),
      ...told.slice(0, THREADS).flatMap((t) => [t.name, ...stackLines(t.frames)]),
      ...(left > 0 ? [`… ${left} more threads, of the system's code alone`] : []),
    ],
  };
}

/** The breakpoints there are, as a caller would set them again. */
export const breaksLine = (list: readonly DebugBreakpoint[]) =>
  list.length === 0
    ? 'no breakpoint is set: it stops at a crash alone'
    : `stops at ${list
        .map(
          (b) =>
            `${b.at}${b.when ? ` when ${b.when}` : ''}${b.hits ? ` from the ${b.hits}. time` : ''}`,
        )
        .join(', ')}, and at a crash`;
