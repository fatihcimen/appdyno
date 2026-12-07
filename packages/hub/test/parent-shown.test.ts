import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Device, Mirror, ViewerLink } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Parent } from '../src/parent.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-state-')));
});
afterEach(() => vi.unstubAllEnvs());

it('opens a device the room keeps out of sight with its stream told so, and tells it again as it shows', async () => {
  const shown = vi.fn();
  const mirror: Mirror = {
    check: () => Promise.resolve({ ok: true, routes: ['test'] }),
    // no stream comes: what counts is what the session was told before it asked for one
    open: () => new Promise(() => undefined),
    keyframe: () => Promise.resolve(),
    input: () => Promise.resolve(),
    keyOf: () => undefined,
    close: () => Promise.resolve(),
    watch: () => () => undefined,
    inSight: shown,
  };
  const hardware = { platform: 'ios', controls: [], model: 'iPhone 17', name: 'iPhone 17' };
  const device = {
    serial: 'S',
    mirror,
    hardware: () => Promise.resolve(hardware),
    close: vi.fn(),
  } as unknown as Device;
  const ctx = new ServerContext(DEFAULT_POLICY, []);
  vi.spyOn(ctx, 'deviceFor').mockReturnValue(device);
  const link: ViewerLink = { send: vi.fn(), onMessage: vi.fn(), onExit: vi.fn(), kill: vi.fn() };
  const parent = new Parent(ctx, {
    serials: [],
    max: 1,
    options: { quality: 'auto' },
    headless: true,
    viewer: () => () => Promise.resolve(link),
    noInput: false,
    focus: false,
    inputOnClick: false,
    log: () => undefined,
  });
  // left while it opened: kept ready, out of sight
  parent.shown('S', false);
  await parent.open('S');
  expect(shown.mock.calls).toEqual([[false]]);
  parent.shown('S', true);
  expect(shown.mock.calls).toEqual([[false], [true]]);
  await parent.stopAll('done');
});
