import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readState, stateDir, writeState } from '@appdyno/core';
import { z } from 'zod';

/** The Mac app's switch, for every server on this Mac, where no tool call writes. */
const switchFile = () => join(stateDir(), 'ask-first.json');
const Switch = z.object({ on: z.boolean() });

/**
 * Whether a person is asked before an agent's call loses data, runs a build or does what else `--ask` asks about: off,
 * until they turn it on in Settings. Each server reads it as it acts, one that runs already too. A file that stands and
 * cannot be read says they chose, not what: a question too many, then, and no data lost that they wanted asked about.
 */
export const setAskFirst = (on: boolean) => writeState(switchFile(), { on });
export const askFirstOn = () => readState(switchFile(), Switch)?.on ?? existsSync(switchFile());
