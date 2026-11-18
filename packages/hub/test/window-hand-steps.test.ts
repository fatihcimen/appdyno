import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DeviceEvents, NetworkControl, NetworkHandle } from '@appdyno/core';
import { parseFlow } from '@appdyno/flows';
import { captures } from '@appdyno/ops';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { windowNetwork } from '../src/window-network.js';
import { windowSends } from '../src/window-sends.js';
import { FORM_BUTTON, setup } from './window-setup.js';

const home = mkdtempSync(join(tmpdir(), 'appdyno-window-hand-'));

vi.mock('node:os', async (real) => ({
  ...(await real<typeof import('node:os')>()),
  homedir: () => home,
}));

afterAll(() => rmSync(home, { recursive: true, force: true }));

describe('what a person does by hand while a window records, beyond a touch on the screen', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    rmSync(join(home, 'Desktop'), { recursive: true, force: true });
  });

  it("writes the Push pane's send after what was being typed, and shows it at once", async () => {
    const t = setup();
    t.device.events = {
      pushRoutes: () => Promise.resolve([{ type: 'alert', route: 'by hand', fields: ['title'] }]),
      push: (app: string) => Promise.resolve(`pushed to ${app}`),
    } as unknown as DeviceEvents;
    const sends = windowSends(t.ctx, t.device, () => ({ tell: () => undefined }), t.flow.inOrder);
    t.device.screen = 'login';
    await t.toggle();
    await t.click(540, 150);
    await t.type('ada');
    sends.onWindow({
      op: 'control',
      name: 'push',
      args: { app: 'dev.app', type: 'alert', title: 'Order 42' },
    });
    await vi.waitFor(() => expect(t.lines().at(-1)).toBe('push alert title="Order 42"'));
    expect(t.lines()).toEqual([
      'launch',
      'tap id=user',
      'type "ada" replace',
      'push alert title="Order 42"',
    ]);
  });

  it("writes a rule the Network pane adds after what was being typed, as an agent's same call", async () => {
    const t = setup();
    const told: NetworkControl[] = [];
    Object.assign(t.device, {
      network: {
        paths: () => Promise.resolve([{ via: 'probe', sees: 'the requests' }]),
        start: () => Promise.resolve<NetworkHandle>({ via: 'probe' }),
        read: () => Promise.resolve({ entries: [] }),
        stop: () => Promise.resolve({ entries: [] }),
        control: (_: NetworkHandle, c: NetworkControl) => void told.push(c),
      },
    });
    captures.write(t.device.serial, {
      via: 'probe',
      since: Date.now(),
      handle: { via: 'probe', app: 'dev.app' },
    });
    const sends = windowSends(t.ctx, t.device, () => ({ tell: () => undefined }), t.flow.inOrder);
    const pane = windowNetwork(
      t.device,
      t.ctx.policy,
      () => ({ tell: () => undefined }),
      sends.call,
      {
        recording: t.flow.recording,
        measuring: () => false,
        inOrder: t.flow.inOrder,
      },
    );
    t.device.screen = 'login';
    await t.toggle();
    await t.click(540, 150);
    await t.type('ada');
    pane.onWindow({ op: 'control', name: 'networkRuleSave', rule: 'a.test/x status=503' });
    await vi.waitFor(() => expect(t.lines().at(-1)).toBe('mock "a.test/x" status=503'));
    expect(t.lines()).toEqual([
      'launch',
      'tap id=user',
      'type "ada" replace',
      'mock "a.test/x" status=503',
    ]);
    expect(told.at(-1)?.rules).toHaveLength(1);
  });

  it('writes a turn by the window as the orientation it came to, and only once it held', async () => {
    const t = setup();
    await t.toggle();
    await t.press('rotateLeft');
    expect(t.lines()).toEqual(['launch']);
    t.flow.turned(1);
    await t.settle();
    t.flow.turned(0);
    await t.settle();
    expect(t.lines().slice(1)).toEqual([
      'setting orientation landscape_left',
      'setting orientation portrait',
    ]);
  });

  it('writes a drag along no axis, and one after a hold, from what it took to the place it was let go', async () => {
    const t = setup();
    await t.toggle();
    await t.drag(FORM_BUTTON.x, FORM_BUTTON.y, 840, 750);
    // a finger that rested on what it took before it moved, as a card is picked up
    t.touch(0, FORM_BUTTON.x, FORM_BUTTON.y);
    await vi.advanceTimersByTimeAsync(700);
    t.touch(1, 540, 1650);
    await vi.advanceTimersByTimeAsync(300);
    t.touch(2, 540, 1650);
    await t.settle();
    const [along, held] = t.lines().slice(1);
    expect(along).toMatch(
      /^drag role=button text="Form" to="?840,750"? durationMs=50 screen=1080x2400 !coordinates$/,
    );
    expect(held).toMatch(
      /^drag role=button text="Form" to="?540,1650"? holdMs=700 durationMs=300 screen=1080x2400 !coordinates$/,
    );
    await t.toggle();
    expect(parseFlow(t.saved().text).steps.map((s) => s.action)).toEqual([
      'launch',
      'drag',
      'drag',
    ]);
  });
});
