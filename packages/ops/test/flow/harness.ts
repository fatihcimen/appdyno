import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type DeviceProvider } from '@appdyno/core';
import type { AuditIssue } from '@appdyno/protocol';
import { expect } from 'vitest';
import {
  DEFAULT_POLICY,
  flowsFor as runnerOf,
  ownReach,
  ServerContext,
  ToolError,
} from '../../src/index.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { callerOf as callsOf } from '@appdyno/testing/calls.js';
import { onFakeTime } from '@appdyno/testing/fake-time.js';

// a run's waits, a miss's and an app's end's, are the code's: the clock is faked, and runs on while a call is under way
export const callerOf = (ctx: ServerContext) => callsOf(ctx, onFakeTime);
export const flowsFor = (ctx: ServerContext) => {
  const flows = runnerOf(ctx);
  return {
    replay: (...a: Parameters<typeof flows.replay>) => onFakeTime(flows.replay(...a)),
    test: (...a: Parameters<typeof flows.test>) => onFakeTime(flows.test(...a)),
  };
};

export const SECRET = 's3cr3t-pass';

/** A contrast of colours the app declared, as the picture shows them: it fails for certain, which an audit step counts. */
export const CERTAIN_CONTRAST: AuditIssue = {
  type: 'contrast',
  rule: 'text-contrast',
  message: 'text contrast',
  source: 'appdyno',
  measured: {
    kind: 'contrast',
    ratio: 2,
    fg: '#999999',
    bg: '#FFFFFF',
    colours: 'declared',
    pixels: { ratio: 2, bg: '#FFFFFF' },
  },
};

/** A person's own reads, as a command line's: a path named is read where it is. */
export const ANYWHERE = ownReach(DEFAULT_POLICY);

/** What the flow tests share, over the device and the folder each of its tests has. */
export function flowHelpers(deviceOf: () => FakeDevice, dirOf: () => string) {
  /** A server's, or with `env` a command line's; `app: null` selects none. */
  const context = (
    secrets: string[] = [],
    {
      app = 'dev.app',
      env,
      updateBaselines,
      asks,
      remember,
    }: {
      app?: string | null;
      env?: NodeJS.ProcessEnv;
      updateBaselines?: boolean;
      asks?: 'person';
      /** A command line's file, which keeps its sessions: they have no owner, as their process ends with the command. */
      remember?: string;
    } = {},
  ) => {
    const provider: DeviceProvider = {
      list: () => Promise.resolve([{ serial: deviceOf().serial, state: 'device', ready: true }]),
      handles: () => true,
      open: () => deviceOf(),
    };
    return new ServerContext(
      {
        ...DEFAULT_POLICY,
        ...(asks && { asks }),
        secrets,
        writeDirs: ['flows', 'shots', 'artifacts'].map((f) => join(dirOf(), f)),
      },
      [provider],
      {
        app: app ?? undefined,
        ...(env && { env }),
        ...(updateBaselines && { updateBaselines }),
        ...(remember && { storage: { remember } }),
      },
    );
  };
  const refusal = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e) {
      expect(e).toBeInstanceOf(ToolError);
      return e as ToolError;
    }
    throw new Error('it did not refuse');
  };
  const refOf = (text: string, label: string) =>
    new RegExp(`(@[a-z0-9-]+) \\w+ "${label}"`).exec(text)?.[1];

  const recorded = async (
    call: ReturnType<typeof callerOf>,
    actions: () => Promise<unknown>,
    name = 'a.flow',
  ) => {
    await call('run_flow', { action: 'record' });
    await actions();
    await call('run_flow', { action: 'stop' });
    const file = join(dirOf(), 'state', 'exports', name);
    await call('run_flow', { action: 'save', file });
    return { file, text: readFileSync(file, 'utf8') };
  };

  return { context, refusal, refOf, recorded };
}
