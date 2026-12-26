import type { ParseArgsConfig } from 'node:util';

/** A flag as `parseArgs` takes it, with what usage says of it: a new flag is written here, once. */
export type Flag = NonNullable<ParseArgsConfig['options']>[string] & {
  /** The word for its value. */
  says?: string;
  /** The command means nothing without it: no brackets. */
  needed?: boolean;
  /** Means something only beside this flag: said inside its brackets. */
  under?: string;
  /** Between this tool's own processes, not for people. */
  unsaid?: boolean;
};

type Flags = Record<string, Flag>;

/** A command: what it takes beside its flags, its flags, and what it is for. */
export type Command = { takes?: string; flags?: Flags; what?: string };

export const value = (says: string) => ({ type: 'string', says }) as const;
export const values = (says: string) => ({ type: 'string', says, multiple: true }) as const;
export const needed = (says: string) => ({ type: 'string', says, needed: true }) as const;
export const under = (flag: string, says: string) =>
  ({ type: 'string', says, under: flag }) as const;
export const on = { type: 'boolean' } as const;
export const unsaidValue = { type: 'string', unsaid: true } as const;
export const unsaidOn = { type: 'boolean', unsaid: true } as const;
export const ofApp = { device: value('S'), app: value('A') } as const;
