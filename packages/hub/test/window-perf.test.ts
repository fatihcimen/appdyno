import { describe, expect, it, vi } from 'vitest';
import type { Device } from '@appdyno/core';
import type { WindowParts } from '../src/controls.js';
import type { WindowMeasures } from '../src/measures.js';
import { windowPerf } from '../src/window-perf.js';

describe("the Performance pane's app", () => {
  it('follows the app its measures read with that second, before its look every 5 s', async () => {
    // the look never comes here, and a wait on vi.waitFor would move it on: only a reading can tell
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      let front = 'dev.app';
      const told: { op: string; app?: string }[] = [];
      const device = {
        serial: 'emulator-5554',
        foreground: () => Promise.resolve(front),
        // the numbers are not what this is about: each read says it has none
        measure: new Proxy(
          { slowReads: [] },
          {
            get: (t, k) =>
              k === 'slowReads' ? t.slowReads : () => Promise.reject(new Error('none')),
          },
        ),
        apps: {
          listApps: () =>
            Promise.resolve([
              { id: 'dev.app', name: 'App' },
              { id: 'dev.other', name: 'Other' },
            ]),
        },
      } as unknown as Device;
      const parts = {
        device,
        hardware: undefined,
        session: () => ({ tell: (m: { op: string; app?: string }) => told.push(m) }),
        ready: () => Promise.resolve(),
        note: () => undefined,
      } as unknown as WindowParts;
      const perf = windowPerf(parts, {
        history: () => Promise.resolve([]),
      } as unknown as WindowMeasures);
      const named = () => told.filter((m) => m.op === 'results').at(-1)?.app;
      const until = async (app: string) => {
        for (let i = 0; i < 60 && named() !== app; i++) await new Promise((r) => setTimeout(r, 50));
      };
      await perf.want(true);
      await until('App');
      expect(named()).toBe('App');
      front = 'dev.other';
      await until('Other');
      expect(named()).toBe('Other');
      await perf.want(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
