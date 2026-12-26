import { DeviceError } from '@appdyno/protocol';

/**
 * What a lean device has off, each by the short name a person gives it on a command line, in the library and in the Mac
 * app. A name stays as it is once released: a script keeps a feature by it.
 */
export const LEAN_IDS = {
  simulator: [
    'siri',
    'media',
    'health',
    'widgets',
    'maps',
    'home',
    'intelligence',
    'mail',
    'family',
    'finance',
  ],
  emulator: ['memory', 'sound', 'window'],
} as const;

export type LeanKind = keyof typeof LEAN_IDS;

export type LeanFeature = {
  id: string;
  name: string;
  /** What does not work while it is off, in a line. */
  stops: string;
  /** What a device saves with it off, by appdyno's own measurements: `unmeasured`, as it was never measured by itself. */
  saves: 'memory' | 'unmeasured';
  /** What was measured, where something was. */
  measured?: string;
};

/** A feature as it stands on one device: `part`, where some of it is off and some on, as a person may leave it. */
export type LeanState = LeanFeature & {
  state: 'on' | 'off' | 'part';
  /** The device runs the other way still: this holds from its next start. */
  waits?: true;
  /** Why it is on though it was turned off: the device cannot start so as it is now. */
  why?: string;
};

/** The features of one device, read from the device itself; `why`: it can have none of them off. */
export type DeviceFeatures = {
  id: string;
  name: string;
  /** Its system, as people name it. */
  system?: string;
  running: boolean;
  features: LeanState[];
  why?: string;
};

/**
 * What is asked of a device's features: every one off but those of `keep`; those of `on` and `off` alone, the rest left as
 * they are; or `undo`, every one on.
 */
export type LeanAsk =
  | { keep: readonly string[] }
  | { on?: readonly string[]; off?: readonly string[] }
  | { undo: true };

/** Features as a person types them: `siri,widgets`. */
export const leanWords = (said: string) => [
  ...new Set(
    said
      .split(',')
      .map((w) => w.trim().toLowerCase())
      .filter(Boolean),
  ),
];

/** Which features `ask` turns on and which off, by name; one it does not name is left as it is. */
export function leanTurns(kind: LeanKind, ask: LeanAsk): Map<string, 'on' | 'off'> {
  const ids: readonly string[] = LEAN_IDS[kind];
  const known = (named: readonly string[] = []) => {
    const wrong = named.find((n) => !ids.includes(n));
    if (wrong !== undefined)
      throw new DeviceError(
        'INVALID_ARGUMENT',
        `${kind === 'emulator' ? 'an' : 'a'} ${kind} has no feature ${wrong}`,
        `its features: ${ids.join(', ')}`,
      );
    return named;
  };
  if ('undo' in ask) return new Map(ids.map((id) => [id, 'on']));
  if ('keep' in ask) {
    const kept = known(ask.keep);
    return new Map(ids.map((id) => [id, kept.includes(id) ? 'on' : 'off']));
  }
  const [on, off] = [known(ask.on), known(ask.off)];
  const both = on.find((id) => off.includes(id));
  if (both !== undefined)
    throw new DeviceError('INVALID_ARGUMENT', `${both} is asked both on and off`);
  return new Map([
    ...on.map((id) => [id, 'on'] as const),
    ...off.map((id) => [id, 'off'] as const),
  ]);
}

/**
 * The features a device is made with on, where it is made lean: those asked for, else those APPDYNO_KEEP_FEATURES names.
 * The variable may name an emulator's and a simulator's, as one server makes both: a name neither has is refused.
 */
export function keptAsMade(kind: LeanKind, asked?: readonly string[]): readonly string[] {
  if (asked) return asked;
  const all: readonly string[] = Object.values(LEAN_IDS).flat();
  const ids: readonly string[] = LEAN_IDS[kind];
  // what neither has is left in, to be refused by its name
  return leanWords(process.env.APPDYNO_KEEP_FEATURES ?? '').filter(
    (n) => ids.includes(n) || !all.includes(n),
  );
}
