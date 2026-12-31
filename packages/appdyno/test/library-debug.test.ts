import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as library from '../src/index.js';
import { FakeDebugger, fakeTarget } from '@appdyno/testing/fake-debugger.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';

const debuggers: FakeDebugger[] = [];
const device = Object.assign(new FakeDevice(), {
  debug: {
    onThisMac: true,
    open: (app: string) => {
      const lldb = new FakeDebugger();
      debuggers.push(lldb);
      return Promise.resolve({ ...fakeTarget(lldb), app });
    },
  },
});

vi.mock('../src/providers.js', () => ({
  deviceProviders: () => [
    {
      list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
      handles: () => true,
      open: () => device,
    },
  ],
}));

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-library-')));
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('a debugger from a program', () => {
  it('stops the app at a line, and lets it go as the program closes', async () => {
    const d = library.connect({ app: 'dev.app' });
    try {
      await d.tool('debug_app', { action: 'break', at: 'Cart.swift:31' });
      const lldb = debuggers.at(-1);
      lldb?.stop({ reason: 'breakpoint', hitBreakpointIds: [1] });
      const { data } = await d.tool('debug_app', { action: 'wait', seconds: 5 });
      expect(data).toMatchObject({
        stopped: { at: 'breakpoint Cart.swift:31', frame: 'total(_:)' },
      });
      if (lldb) lldb.answers.evaluate = () => ({ result: '3', type: 'Int', variablesReference: 0 });
      // what runs code in the app is asked of nobody, and the answer says where it ran
      const ran = await d.tool('debug_app', { action: 'evaluate', expression: 'n' });
      expect(ran).toMatchObject({ data: { done: 'n: Int = 3' } });
      expect(ran.text).toContain('which on a simulator is a program of this Mac');
    } finally {
      await expect(d.close()).resolves.toEqual({ cleanup: [] });
    }
    expect(debuggers.at(-1)?.running).toBe(true);
    expect(debuggers.at(-1)?.asked.at(-1)?.command).toBe('disconnect');
  });

  it('is refused under APPDYNO_ASK, as a program has no person to ask, but where it allows what runs here', async () => {
    vi.stubEnv('APPDYNO_ASK', '1');
    const evaluated = async (allowBuild: boolean) => {
      const d = library.connect({ app: 'dev.app', allowBuild });
      try {
        await d.tool('debug_app', { action: 'break', at: 'Cart.swift:31' });
        const lldb = debuggers.at(-1);
        lldb?.stop({ reason: 'breakpoint', hitBreakpointIds: [1] });
        if (lldb)
          lldb.answers.evaluate = () => ({ result: '3', type: 'Int', variablesReference: 0 });
        const r = d.tool('debug_app', { action: 'evaluate', expression: 'n' });
        if (allowBuild) await expect(r).resolves.toMatchObject({ data: { done: 'n: Int = 3' } });
        else await expect(r).rejects.toMatchObject({ code: 'PERMISSION_REQUIRED' });
        return lldb?.asked.some((a) => a.command === 'evaluate');
      } finally {
        await d.close();
      }
    };
    expect([await evaluated(false), await evaluated(true)]).toEqual([false, true]);
  });
});
