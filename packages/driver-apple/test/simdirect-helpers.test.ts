import { describe, expect, it, vi } from 'vitest';
import { must, stoppable } from '@appdyno/core';
import type { ActParams } from '@appdyno/protocol';
import { directChecks } from '../src/provider.js';
import { DirectSim } from '../src/simdirect.js';
import { onKeyboard, sameTree } from '../src/simtree.js';
import { HID_FIRST_ANSWER_MS, type HelperProcess } from '../src/simhelper.js';
import { KEYBOARD_MS } from '../src/sim-keyboard.js';
import { cell, app, tree } from './sim-trees.js';

describe('the helpers prove themselves', () => {
  type Answer = (q: Record<string, unknown>) => Record<string, unknown>;
  /** A helper, and the mock of what it was asked. */
  const helping = (answer: Answer) => {
    const call = vi.fn((q: Record<string, unknown>) => Promise.resolve(answer(q)));
    return { call, helper: { closed: false, call, close: vi.fn() } as unknown as HelperProcess };
  };
  const helper = (answer: Answer) => helping(answer).helper;
  const ax = () =>
    helper((q) =>
      q.op === 'read'
        ? { ok: true, tree: app(cell('A', 0)), screen: [402, 874], touchesEnded: 2, ms: 3 }
        : { ok: true },
    );

  it('starts both helpers when warmed, the read one through its hello, and neither of one turned off', async () => {
    const started: string[] = [];
    const hello = () =>
      helper((q) =>
        q.op === 'hello'
          ? { ok: true, osVersion: '27.2', model: 'iPhone18,1', scale: 3, screen: [402, 874] }
          : { ok: true },
      );
    const starting = (tag: string) => ({
      ax: () => Promise.resolve((started.push(`${tag} read`), hello())),
      hid: () => Promise.resolve((started.push(`${tag} input`), ax())),
    });
    const d = new DirectSim('u', starting('on'));
    d.warm();
    await vi.waitFor(() => expect(d.screenKnown).toBe(true));
    new DirectSim('u', starting('off'), 'off').warm();
    new DirectSim('u', starting('read'), 'read').warm();
    expect(started.sort()).toEqual(['on input', 'on read', 'read read']);
  });

  it('keeps away from a read until asked, and off when told', async () => {
    const off = new DirectSim(
      'u',
      { ax: () => Promise.resolve(ax()), hid: () => Promise.resolve(ax()) },
      'off',
    );
    expect(await off.read('a.b')).toEqual({ refused: 'APPDYNO_SIM_DIRECT=off' });
    expect(await off.send({ kind: 'tap', x: 1, y: 1 })).toBe(false);
  });

  it('says hello from the helper, in portrait only, and knows the screen from it', async () => {
    const answer = (size: number[]) =>
      helper((q) =>
        q.op === 'hello'
          ? { ok: true, osVersion: '26.5', model: 'iPhone18,1', scale: 3, screen: size }
          : { ok: true },
      );
    const d = new DirectSim('u', {
      ax: () => Promise.resolve(answer([402, 874])),
      hid: () => Promise.resolve(ax()),
    });
    expect(d.screenKnown).toBe(false);
    expect(await d.hello()).toMatchObject({
      platform: 'ios',
      osVersion: '26.5',
      model: 'iPhone18,1',
      screen: { w: 402, h: 874, density: 3, rotation: 0 },
    });
    expect(d.screenKnown).toBe(true);
    const wide = new DirectSim('u', {
      ax: () => Promise.resolve(answer([874, 402])),
      hid: () => Promise.resolve(ax()),
    });
    await expect(wide.hello()).rejects.toThrow(/turned/);
    const none = new DirectSim('u', {
      ax: () => Promise.resolve(answer([0, 0])),
      hid: () => Promise.resolve(ax()),
    });
    await expect(none.hello()).rejects.toThrow(/no screen size/);
    const off = new DirectSim(
      'u',
      { ax: () => Promise.resolve(ax()), hid: () => Promise.resolve(ax()) },
      'off',
    );
    await expect(off.hello()).rejects.toThrow(/APPDYNO_SIM_DIRECT=off/);
  });

  it("sends a touch to a foldable's inner display while it is the one shown, and to the cover once it is closed", async () => {
    // the system frame as the helper gives it: the cover's closed, another once the device is open
    let open = false;
    const main = [466, 678];
    const look = () => ({ screen: open ? [155.33, 226] : main, main, orientation: open ? 4 : 1 });
    const sent: { events?: { x: number; y: number }[]; target?: number }[] = [];
    const reader = helper((q) =>
      q.op === 'read'
        ? { ok: true, tree: app(cell('A', 0)), ...look() }
        : { ok: true, osVersion: '27.2', model: 'iPhone19,4', scale: 3, ...look() },
    );
    const hid = helper((q) => (sent.push(q), { ok: true }));
    const inner = { id: 3, active: true, main: false, w: 669, h: 951, px: '2007x2853', scale: 3 };
    const cover = { id: 1, active: false, main: true, w: 466, h: 678, px: '1398x2034', scale: 3 };
    const d = new DirectSim(
      'u',
      { ax: () => Promise.resolve(reader), hid: () => Promise.resolve(hid) },
      undefined,
      () => Promise.resolve([cover, inner]),
    );
    const tap = async (x: number, y: number) => {
      sent.length = 0;
      expect(await d.send({ kind: 'tap', x, y })).toBe(true);
      const touch = must(
        sent.find((q) => q.events),
        'a touch',
      );
      const at = must(touch.events?.[0], 'a point');
      return [at.x.toFixed(3), at.y.toFixed(3), touch.target];
    };
    expect((await d.hello()).screen).toMatchObject({ w: 466, h: 678 });
    expect(await tap(233, 339)).toEqual(['0.500', '0.500', undefined]);
    // opened by a person or another process: nothing told this one, and the helper's next look says so
    open = true;
    expect(await tap(40, 129)).toEqual(['0.193', '0.958', 3]);
    expect(d.reads).toBe(false);
    expect(await d.read('a.b')).toEqual({ refused: 'other-display' });
    // closed again: the cover, in its own size
    open = false;
    expect(await tap(233, 339)).toEqual(['0.500', '0.500', undefined]);
    expect(d.reads).toBe(true);
    // a session that begins on the open device leaves its hello to the runner, and its touches still go
    open = true;
    const late = new DirectSim(
      'u',
      { ax: () => Promise.resolve(reader), hid: () => Promise.resolve(hid) },
      undefined,
      () => Promise.resolve([cover, inner]),
    );
    await expect(late.hello()).rejects.toThrow(/other display/);
    expect(late.screenKnown).toBe(true);
  });

  it('turns a touch as a window turns one, by what the app in front says of itself', async () => {
    const touch = async (screen: number[], orientation: number) => {
      const sent: { events?: { x: number; y: number }[] }[] = [];
      const answer = helper((q) =>
        q.op === 'orientation'
          ? { ok: true, orientation }
          : { ok: true, osVersion: '26.5', model: 'x', scale: 3, screen },
      );
      const hid = helper((q) => {
        sent.push(q);
        return { ok: true };
      });
      const d = new DirectSim('u', {
        ax: () => Promise.resolve(answer),
        hid: () => Promise.resolve(hid),
      });
      // a turned screen is refused, and known all the same
      await d.hello().catch(() => undefined);
      // as in a process of its own after the turn: nothing told it, and it reads what is
      if (must(screen[0], 'a width') < must(screen[1], 'a height'))
        d.setRotation(orientation === 1 ? 0 : 1);
      expect(await d.send({ kind: 'tap', x: 753, y: 210 })).toBe(true);
      // after the input helper's first ask, a ping
      return must(sent.find((q) => q.events)?.events?.[0], 'a touch');
    };
    const [across, down] = [753 / 874, 210 / 402];
    const right = await touch([402, 874], 3);
    expect(right.x).toBeCloseTo(1 - down, 5);
    expect(right.y).toBeCloseTo(across, 5);
    const left = await touch([402, 874], 4);
    expect(left.x).toBeCloseTo(down, 5);
    expect(left.y).toBeCloseTo(1 - across, 5);
    const already = await touch([874, 402], 3);
    expect(already.x).toBeCloseTo(1 - down, 5);
    expect(already.y).toBeCloseTo(across, 5);
    const portrait = await touch([402, 874], 1);
    expect(portrait.x).toBeCloseTo(753 / 402, 5);
    expect(portrait.y).toBeCloseTo(210 / 874, 5);
  });

  it('leaves a turned touch to the runner if the app in front will not say how it stands', async () => {
    const answer = helper((q) =>
      q.op === 'orientation'
        ? { ok: false, refused: 'no-answer' }
        : { ok: true, osVersion: '26.5', model: 'x', scale: 3, screen: [402, 874] },
    );
    const d = new DirectSim('u', {
      ax: () => Promise.resolve(answer),
      hid: () => Promise.resolve(helper(() => ({ ok: true }))),
    });
    await d.hello();
    d.setRotation(1);
    expect(await d.send({ kind: 'tap', x: 10, y: 10 })).toBe(false);
  });

  it('asks the app when its animations are over, and tells what that took', async () => {
    const asked: unknown[] = [];
    const answer = helper((q) => {
      asked.push(q);
      return { ok: true, ms: 473, over: 1 };
    });
    const d = new DirectSim('u', {
      ax: () => Promise.resolve(answer),
      hid: () => Promise.resolve(ax()),
    });
    expect(await d.animationsOver()).toBe(473);
    expect(asked).toMatchObject([{ op: 'animations', within: 1 }]);
    const refused = helper(() => ({ ok: false, refused: 'no-report' }));
    const none = new DirectSim('u', {
      ax: () => Promise.resolve(refused),
      hid: () => Promise.resolve(ax()),
    });
    expect(await none.animationsOver()).toBeUndefined();
    vi.stubEnv('APPDYNO_ANIMATION_WAIT', '0');
    expect(await d.animationsOver()).toBeUndefined();
    expect(asked).toHaveLength(1);
    vi.unstubAllEnvs();
  });

  it('after a touch, asks for the app to have handled it before anything counts as still', async () => {
    const asked: Record<string, unknown>[] = [];
    const answer = helper((q) => {
      asked.push(q);
      return { ok: true, touchesEnded: q.op === 'arm' ? 4 : 6, ms: 300, screen: [402, 874] };
    });
    const hid = helper(() => ({ ok: true }));
    const d = new DirectSim('u', {
      ax: () => Promise.resolve(answer),
      hid: () => Promise.resolve(hid),
    });
    await d.hello();
    await d.touchHandled();
    expect(asked.map((q) => q.op)).toEqual(['hello']);
    await d.arm();
    expect(await d.send({ kind: 'tap', x: 1, y: 1 })).toBe(true);
    await d.touchHandled();
    expect(asked.at(-1)).toMatchObject({ op: 'touched', touches: 6 });
    // handled now: nothing to ask, and the next wait has nothing to wait for first
    await d.touchHandled();
    expect(asked.filter((q) => q.op === 'touched')).toHaveLength(1);
    await d.animationsOver();
    expect(asked.at(-1)).toMatchObject({ op: 'animations', touches: 6 });
  });

  it('leaves the simulator as it found it, unless a runner stays and needs it so', async () => {
    const asked: unknown[] = [];
    const answer = () =>
      helper((q) => {
        asked.push(q.op);
        return { ok: true, screen: [402, 874], osVersion: '26.5', model: 'x', scale: 3 };
      });
    const gone = new DirectSim('u', {
      ax: () => Promise.resolve(answer()),
      hid: () => Promise.resolve(ax()),
    });
    await gone.hello();
    gone.close();
    await vi.waitFor(() => expect(asked).toEqual(['hello', 'leave']));
    asked.length = 0;
    const stays = new DirectSim('u', {
      ax: () => Promise.resolve(answer()),
      hid: () => Promise.resolve(ax()),
    });
    await stays.hello();
    stays.close(true);
    await new Promise((r) => setTimeout(r, 10));
    expect(asked).toEqual(['hello']);
  });

  // a hub's window closes its device while the app in front is still being asked, and waits for that answer no more
  it('lets go a read helper still starting as it closes, and starts none for the read that waited', async () => {
    const asked: unknown[] = [];
    const close = vi.fn();
    const call = vi.fn((q: Record<string, unknown>) =>
      Promise.resolve((asked.push(q.op), { ok: true, bundle: 'dev.app' })),
    );
    const reader = { closed: false, call, close } as unknown as HelperProcess;
    let starts = 0;
    let started: (h: HelperProcess) => void = () => undefined;
    const d = new DirectSim('u', {
      ax: () => (starts++, new Promise<HelperProcess>((r) => (started = r))),
      hid: () => Promise.resolve(ax()),
    });
    const front = d.front().catch(() => undefined);
    await vi.waitFor(() => expect(starts).toBe(1));
    d.close();
    started(reader);
    await front;
    await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(asked).toContain('leave');
    expect(starts).toBe(1);
  });

  it('believes a read that says what the runner says, and not one that does not', async () => {
    const d = new DirectSim(
      'u',
      { ax: () => Promise.resolve(ax()), hid: () => Promise.resolve(ax()) },
      undefined,
    );
    const r = await d.read('a.b');
    if ('refused' in r) throw new Error(r.refused);
    expect(d.screenKnown).toBe(true);
    const other = tree(app(cell('B', 200))).tree;
    expect(d.checkRead(r.tree, other)).toBe(false);
    expect(d.checkRead(r.tree, structuredClone(r.tree))).toBe(true);
    expect(d.touchesEnded).toBe(2);
    // once believed, a screen it reads differently goes to the runner, the helper stays on
    for (let i = 0; i < 4; i++) expect(d.checkRead(r.tree, other)).toBe(false);
    expect('tree' in (await d.read('a.b'))).toBe(true);
  });

  it('gives up after three reads that never agreed', async () => {
    const d = new DirectSim(
      'u',
      { ax: () => Promise.resolve(ax()), hid: () => Promise.resolve(ax()) },
      undefined,
    );
    const r = await d.read('a.b');
    if ('refused' in r) throw new Error(r.refused);
    const other = tree(app(cell('B', 200))).tree;
    for (let i = 0; i < 3; i++) d.checkRead(r.tree, other);
    expect('refused' in (await d.read('a.b'))).toBe(true);
    expect(d.status().read).toMatch(/differed/);
  });

  it('forgives a clock on screen when it compares', () => {
    const rows = (t: string) =>
      app(
        cell('A', 0),
        cell('B', 60),
        cell('C', 120),
        cell('D', 180),
        cell('E', 240),
        cell(t, 300),
      );
    expect(sameTree(tree(rows('12:00')).tree, tree(rows('12:01')).tree)).toBe(true);
  });

  it('sends a touch once the screen is known, and leaves input to the runner after a lost one', async () => {
    const { call, helper: hid } = helping(() => ({ ok: true }));
    const d = new DirectSim(
      'u',
      { ax: () => Promise.resolve(ax()), hid: () => Promise.resolve(hid) },
      undefined,
    );
    expect(await d.send({ kind: 'tap', x: 1, y: 1 })).toBe(false);
    await d.read('a.b');
    expect(await d.send({ kind: 'tap', x: 1, y: 1 })).toBe(true);
    expect(call).toHaveBeenCalledWith(expect.objectContaining({ op: 'touch' }), expect.any(Number));
    expect(await d.send({ kind: 'key', key: 'enter' })).toBe(true);
    expect(call).toHaveBeenCalledWith({ op: 'key', page: 7, usage: 0x28 }, expect.any(Number));
    expect(await d.send({ kind: 'key', key: 'a', modifiers: ['command', 'shift'] })).toBe(true);
    expect(call).toHaveBeenLastCalledWith(
      { op: 'key', page: 7, usage: 0x04, modifiers: [0xe3, 0xe1] },
      expect.any(Number),
    );
    expect(await d.send({ kind: 'key', key: 'back' })).toBe(false);
    d.touchLost();
    expect(await d.send({ kind: 'tap', x: 1, y: 1 })).toBe(false);
    expect(d.status().input).toMatch(/did not reach the app/);
  });

  it('asks the helper for a US keyboard before a run of keys that type a character, once a run', async () => {
    let clock = 10_000;
    // the first give waits out what is left of another helper's 4 s: the keys after it are still of its run
    const { call, helper: hid } = helping((q) => {
      if (q.op === 'keyboard' && clock === 10_000) clock += 4_000;
      return { ok: true };
    });
    const d = new DirectSim('u', {
      ax: () => Promise.resolve(ax()),
      hid: () => Promise.resolve(hid),
    });
    await d.read('a.b');
    const now = vi.spyOn(Date, 'now').mockImplementation(() => clock);
    const keys = async (...sent: ActParams[]) => {
      for (const a of sent) expect(await d.send(a)).toBe(true);
    };
    try {
      // a key that types no character is the same on any keyboard
      await keys({ kind: 'key', key: 'delete' }, { kind: 'key', key: 'arrowLeft' });
      // a text typed by keys, its field emptied first, as `typeByKeys` sends it
      await keys(
        { kind: 'key', key: 'a', modifiers: ['command'] },
        { kind: 'key', key: 'delete' },
        { kind: 'key', key: '@', modifiers: ['shift'] },
      );
      clock += 900;
      await keys({ kind: 'key', key: 'i' }, { kind: 'key', key: 'enter' });
      // a key pressed a while after: a window may have given the keyboard another language meanwhile
      clock += 1_100;
      await keys({ kind: 'key', key: '2', modifiers: ['shift'] });
    } finally {
      now.mockRestore();
    }
    const asked = call.mock.calls.map(([q]) => (q.op === 'key' ? String(q.usage) : String(q.op)));
    // each key by its usage: delete 42, the left arrow 80, a 4, 2 and @ 31, i 12, enter 40
    expect(asked.join(' ')).toBe('ping 42 80 keyboard 4 42 31 12 40 keyboard 31');
    expect(call).toHaveBeenCalledWith({ op: 'keyboard', text: true }, KEYBOARD_MS);
  });

  it('sends a key where the keyboard could not be given, and leaves it to the runner where the ask ended the helper', async () => {
    const no = "this Xcode's CoreSimulator gives a keyboard no language";
    const { call, helper: hid } = helping((q) =>
      q.op === 'keyboard' ? { ok: false, error: no } : { ok: true },
    );
    const d = new DirectSim('u', {
      ax: () => Promise.resolve(ax()),
      hid: () => Promise.resolve(hid),
    });
    await d.read('a.b');
    expect(await d.send({ kind: 'key', key: 'a' })).toBe(true);
    expect(call.mock.calls.map(([q]) => q.op)).toEqual(['ping', 'keyboard', 'key']);
    // an ask that ran out ends its helper, which takes no key
    const ending = helping((q) => {
      if (q.op !== 'keyboard') return { ok: true };
      ending.helper.closed = true;
      return { ok: false, refused: 'timeout' };
    });
    const e = new DirectSim('u', {
      ax: () => Promise.resolve(ax()),
      hid: () => Promise.resolve(ending.helper),
    });
    await e.read('a.b');
    expect(await e.send({ kind: 'key', key: 'a' })).toBe(false);
    expect(ending.call.mock.calls.map(([q]) => q.op)).toEqual(['ping', 'keyboard']);
    expect(e.status().input).toBe('runner: the input helper ended');
  });

  it('sends no touch for a call stopped while it waited on the helpers', async () => {
    const { call, helper: hid } = helping(() => ({ ok: true }));
    const stop = new AbortController();
    const reading = helper((q) => {
      // the stop comes as the turns are asked, the last wait before the stroke
      if (q.op === 'orientation') stop.abort();
      return q.op === 'read'
        ? { ok: true, tree: app(cell('A', 0)), screen: [402, 874], touchesEnded: 2, ms: 3 }
        : { ok: true };
    });
    const d = new DirectSim('u', {
      ax: () => Promise.resolve(reading),
      hid: () => Promise.resolve(hid),
    });
    await d.read('a.b');
    await expect(
      stoppable(stop.signal, () => d.send({ kind: 'tap', x: 1, y: 1 })),
    ).rejects.toMatchObject({ code: 'CANCELLED' });
    expect(call.mock.calls.map(([q]) => q.op)).toEqual(['ping']);
  });

  it('leaves input to the runner when the app cannot report touches, not when one app says no', async () => {
    const refusing = (refused: string) =>
      helper((q) =>
        q.op === 'read'
          ? { ok: true, tree: app(cell('A', 0)), screen: [402, 874], touchesEnded: 0 }
          : { ok: false, refused },
      );
    const blind = new DirectSim(
      'u',
      {
        ax: () => Promise.resolve(refusing('the observer did not start')),
        hid: () => Promise.resolve(ax()),
      },
      undefined,
    );
    await blind.read('a.b');
    expect(await blind.arm()).toBe(false);
    expect(await blind.send({ kind: 'tap', x: 1, y: 1 })).toBe(false);
    const other = new DirectSim(
      'u',
      { ax: () => Promise.resolve(refusing('no-report')), hid: () => Promise.resolve(ax()) },
      undefined,
    );
    await other.read('a.b');
    expect(await other.arm()).toBe(false);
    expect(await other.send({ kind: 'tap', x: 1, y: 1 })).toBe(true);
  });

  it('knows a point on the keyboard', () => {
    const n = tree(app({ a: 19, f: [0, 500, 402, 374] }, cell('Row', 0))).tree.nodes;
    expect(onKeyboard(n, 10, 600)).toBe(true);
    expect(onKeyboard(n, 10, 10)).toBe(false);
  });

  it("waits for the input helper's first answer longer than the helper waits for it", async () => {
    const { call, helper: hid } = helping(() => ({ ok: true }));
    const d = new DirectSim('u', {
      ax: () => Promise.resolve(ax()),
      hid: () => Promise.resolve(hid),
    });
    d.warm();
    await vi.waitFor(() => expect(call).toHaveBeenCalledOnce());
    expect(call.mock.calls[0]).toEqual([{ op: 'ping' }, HID_FIRST_ANSWER_MS + 2_000]);
    expect(d.status().input).not.toMatch(/^runner/);
  });

  it('leaves the first touch to the runner, unsent, where the daemon left the warm-up unanswered', async () => {
    const { call, helper: hid } = helping(() => ({ ok: false, error: 'dtuhidd did not answer' }));
    const d = new DirectSim(
      'u',
      { ax: () => Promise.resolve(ax()), hid: () => Promise.resolve(hid) },
      undefined,
    );
    d.warm();
    await vi.waitFor(() => expect(d.status().input).toMatch(/^runner: .*did not answer/));
    await d.read('a.b');
    expect(await d.send({ kind: 'tap', x: 1, y: 1 })).toBe(false);
    expect(call).toHaveBeenCalledOnce();
  });

  it('says a touch with no answer may have gone through, and leaves the next to the runner', async () => {
    for (const answer of [
      { ok: false, error: 'dtuhidd did not answer after the touches' },
      { ok: false, refused: 'timeout' },
      { ok: false, refused: 'helper-gone' },
    ]) {
      const { call, helper: hid } = helping((q) => (q.op === 'ping' ? { ok: true } : answer));
      const d = new DirectSim(
        'u',
        { ax: () => Promise.resolve(ax()), hid: () => Promise.resolve(hid) },
        undefined,
      );
      await d.read('a.b');
      await expect(d.send({ kind: 'tap', x: 1, y: 1 })).rejects.toMatchObject({
        code: 'TIMEOUT',
        sent: true,
      });
      expect(await d.send({ kind: 'tap', x: 1, y: 1 })).toBe(false);
      expect(call.mock.calls.map(([q]) => q.op)).toEqual(['ping', 'touch']);
    }
  });

  it('starts the input helper anew where it ended between two touches, as with a simulator shut down and booted', async () => {
    const helpers = [helping(() => ({ ok: true })), helping(() => ({ ok: true }))];
    const hid = vi.fn(() =>
      Promise.resolve(must(helpers[hid.mock.calls.length - 1], 'a helper').helper),
    );
    const d = new DirectSim('u', { ax: () => Promise.resolve(ax()), hid }, undefined);
    await d.read('a.b');
    const ops = () => helpers.map(({ call }) => call.mock.calls.map(([q]) => q.op));
    expect(await d.send({ kind: 'tap', x: 1, y: 1 })).toBe(true);
    must(helpers[0], 'a helper').helper.closed = true;
    expect(await d.send({ kind: 'tap', x: 1, y: 1 })).toBe(true);
    // the new one is asked first too, and none is started while it is up
    expect(await d.send({ kind: 'tap', x: 1, y: 1 })).toBe(true);
    expect(ops()).toEqual([
      ['ping', 'touch'],
      ['ping', 'touch', 'touch'],
    ]);
    expect(d.status().input).toBe('direct');
  });

  it('leaves the first touch to the runner, unsent, where the helper ended as it connected, warmed or not', async () => {
    for (const warmed of [false, true]) {
      const { call, helper: hid } = helping(() => ({ ok: false, refused: 'helper-gone' }));
      const d = new DirectSim(
        'u',
        { ax: () => Promise.resolve(ax()), hid: () => Promise.resolve(hid) },
        undefined,
      );
      await d.read('a.b');
      if (warmed) d.warm();
      expect(await d.send({ kind: 'tap', x: 1, y: 1 }), String(warmed)).toBe(false);
      expect(call.mock.calls.map(([q]) => q.op)).toEqual(['ping']);
      expect(d.status().input).toMatch(/^runner: the input helper's first ask: helper-gone/);
    }
  });

  it('turns both off in landscape: only portrait is verified', async () => {
    const d = new DirectSim(
      'u',
      { ax: () => Promise.resolve(ax()), hid: () => Promise.resolve(ax()) },
      undefined,
    );
    d.setRotation(1);
    expect(await d.read('a.b')).toEqual({ refused: 'no-target' });
    await expect(d.send({ kind: 'tap', x: 1, y: 1 })).resolves.toBe(false);
  });

  it('says how the app in front stands in landscape too, where it reads nothing, and nothing turned off', async () => {
    const standing = (orientation: number | undefined, mode?: string) => {
      const answer = helper((q) =>
        q.op === 'orientation' && orientation ? { ok: true, orientation } : { ok: false },
      );
      const d = new DirectSim(
        'u',
        { ax: () => Promise.resolve(answer), hid: () => Promise.resolve(ax()) },
        mode,
      );
      d.setRotation(1);
      return d.turnsNow();
    };
    expect(await standing(3)).toBe(1);
    expect(await standing(4)).toBe(3);
    expect(await standing(undefined)).toBeUndefined();
    expect(await standing(3, 'off')).toBeUndefined();
  });

  it('is reported by the doctor, a failure as a warning', async () => {
    const good = new DirectSim(
      'u',
      { ax: () => Promise.resolve(ax()), hid: () => Promise.resolve(ax()) },
      undefined,
    );
    expect((await directChecks('u', good)).every((c) => c.ok)).toBe(true);
    const bad = new DirectSim(
      'u',
      {
        ax: () =>
          Promise.resolve(helper(() => ({ ok: false, refused: 'the snapshot call is missing' }))),
        hid: () => {
          return Promise.reject(new Error('no CoreSimulator'));
        },
      },
      undefined,
    );
    const checks = await directChecks('u', bad);
    expect(checks.every((c) => !c.ok && c.warn)).toBe(true);
    expect(checks[0]?.detail).toContain('no CoreSimulator');
  });
});
