import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { captures, openHar, opsFor, ruleId } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { takeBack, undoable, windowUndo, UNDO_GONE } from '../src/window-undo.js';
import { running } from './network-running.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-undo-'));
  vi.stubEnv('APPDYNO_STATE_DIR', state);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(state, { recursive: true, force: true });
});

describe('what a window takes back', () => {
  it('is put back once, by its number, and says why where it cannot be', async () => {
    const done: (string | undefined)[] = [];
    const { undo } = undoable('dataSet', ({ file }) => done.push(file));
    const failed: string[] = [];
    const { onWindow } = windowUndo(() => ({
      tell: (m) => {
        if (m.op === 'toast') failed.push(m.text);
      },
    }));
    const press = (id: number, file?: string) =>
      onWindow({ op: 'control', name: 'undo', id, ...(file && { file }) });
    expect(press(undo, '/p/x.har')).toBe(true);
    expect(press(undo)).toBe(true);
    await expect.poll(() => failed).toEqual([UNDO_GONE]);
    expect(done).toEqual(['/p/x.har']);
    press(undoable('dataSet', () => Promise.reject(new Error('the device is gone'))).undo);
    await expect.poll(() => failed.at(-1)).toBe('the device is gone');
    // another part's message is left to it
    expect(onWindow({ op: 'control', name: 'networkClear' })).toBe(false);
  });

  it('is the latest twenty alone', async () => {
    const first = undoable('dataSet', () => undefined).undo;
    const rest = Array.from({ length: 20 }, () => undoable('dataSet', () => undefined).undo);
    await expect(takeBack(first)).rejects.toThrow(UNDO_GONE);
    await expect(takeBack(rest[0])).resolves.toBeUndefined();
  });
});

describe('the Network pane, which asks nothing before an act', () => {
  const held = (p: ReturnType<typeof running>) => captures.read(p.t.device.serial);
  const lines = (p: ReturnType<typeof running>) => held(p)?.rules ?? [];
  const agent = (p: ReturnType<typeof running>, args: Record<string, unknown>) =>
    must(opsFor(p.t.ctx).capture_network, 'the op').handler(args);
  const undoOf = async (p: ReturnType<typeof running>) => {
    await expect.poll(() => p.answered().undo).toEqual(expect.any(Number));
    return p.answered().undo as number;
  };
  const ids = ['a.test/a status=500', 'a.test/b status=501', 'a.test/c status=502'].map(ruleId);
  const three = ['"a.test/a" status=500', '"a.test/b" status=501', '"a.test/c" status=502'];

  it('deletes a rule at once, and puts it back where it stood, whatever was done to the rest meanwhile', async () => {
    const p = running(2);
    await agent(p, { action: 'mock', rules: three });
    p.control({ name: 'networkRuleRemove', id: ids[1] });
    const back = await undoOf(p);
    expect(lines(p)).toEqual([three[0], three[2]]);
    // the one after it turned off by another hand stays off
    p.control({ name: 'networkRuleSwitch', id: ids[2], on: false });
    await expect.poll(() => lines(p)[1]).toBe('"a.test/c" status=502 off');
    await takeBack(back);
    expect(lines(p)).toEqual([three[0], three[1], '"a.test/c" status=502 off']);
    expect(p.answered()).toMatchObject({ ok: true, text: 'Rule restored' });
    // the last one goes back after the rest
    p.control({ name: 'networkRuleRemove', id: ids[2] });
    await expect.poll(() => lines(p)).toHaveLength(2);
    await takeBack(await undoOf(p));
    expect(lines(p)[2]).toBe('"a.test/c" status=502 off');
    // and one of a capture that ended is put in no other
    p.control({ name: 'networkRuleRemove', id: ids[0] });
    await expect.poll(() => lines(p)).toHaveLength(2);
    const late = await undoOf(p);
    captures.write(p.t.device.serial, { ...must(held(p), 'the capture'), since: 5 });
    await expect(takeBack(late)).rejects.toThrow(UNDO_GONE);
    // a rule that was gone already leaves nothing to undo
    p.control({ name: 'networkRuleRemove', id: 'gone00' });
    await expect.poll(() => p.answered().ok).toBe(false);
    expect(p.answered()).not.toHaveProperty('undo');
    await p.network.end();
  });

  it('stops at once, and starts it again with the rules, the speed and the rest that ended with it', async () => {
    const p = running(2);
    await agent(p, { action: 'mock', rules: three, unmatched: 'fail' });
    await agent(p, { action: 'throttle', throttle: '3g' });
    const was = must(held(p), 'the capture');
    const started: unknown[] = [];
    const start = p.source.start.bind(p.source);
    p.source.start = (via, app) => {
      started.push([via, app]);
      return start(via, app);
    };
    p.control({ name: 'networkStop' });
    const again = await undoOf(p);
    expect(p.answered()).toMatchObject({
      ok: true,
      text: 'Capture stopped',
      undoes: 'networkStop',
    });
    expect(held(p)).toBeUndefined();
    await takeBack(again);
    // of the app it was of, whichever is in front now
    expect(started).toEqual([['probe', 'dev.app']]);
    expect(held(p)).toMatchObject({
      via: 'probe',
      bodies: true,
      rules: three,
      unmatched: 'fail',
      throttle: was.throttle,
    });
    await p.network.end();
  });

  it('offers no other start of a capture that held nothing, as Start is there', async () => {
    const p = running(2);
    p.control({ name: 'networkStop' });
    await expect.poll(() => p.answered()).toMatchObject({ ok: true, text: 'Capture stopped' });
    expect(p.answered()).not.toHaveProperty('undo');
  });

  it('starts the next capture at once, and saves what was pinned of the last one after all', async () => {
    const p = running(5, (id) => ({ responseBody: `{"n":${id}}` }));
    await p.after(() => p.control({ name: 'networkRead' }), true);
    p.control({ name: 'networkPin', ids: [1, 3], on: true });
    await expect.poll(() => p.last().pins).toEqual([1, 3]);
    p.control({ name: 'networkStop' });
    await expect.poll(() => p.list().capturing).toBe(false);
    p.control({ name: 'networkStart', via: 'probe' });
    const save = await undoOf(p);
    expect(p.answered()).toMatchObject({ ok: true, text: 'Capture started' });
    await expect.poll(() => p.list().capturing).toBe('probe');
    expect(p.list()).not.toHaveProperty('pins');
    const file = join(state, 'pinned.har');
    await takeBack(save, { file });
    expect(p.answered()).toMatchObject({ ok: true, text: 'HAR saved: 2 requests', file });
    expect((await openHar(file)).entries.map((e) => e.url)).toEqual([
      'https://a.test/item/1',
      'https://a.test/item/3',
    ]);
    await p.network.end();
    const kept = join(state, 'exports');
    expect(existsSync(kept) ? readdirSync(kept) : []).toEqual([]);
  });
});
