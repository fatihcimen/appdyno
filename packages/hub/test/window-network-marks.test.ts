import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captures } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { opened, running } from './network-running.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-marks-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

type Pane = ReturnType<typeof opened>;
const mark = (p: Pane, ids: number[], m: { color?: string; note?: string }) =>
  p.after(() => p.control({ name: 'networkMark', ids, ...m }));
const readAgain = (p: Pane) => p.after(() => p.control({ name: 'networkRead' }), true);
/** What a HAR has of each request's mark, by its id in the capture. */
const marksIn = (file: string) =>
  Object.fromEntries(
    (
      JSON.parse(readFileSync(file, 'utf8')) as {
        log: { entries: { _id: number; comment?: string; _color?: string }[] };
      }
    ).log.entries.flatMap((e) =>
      e.comment === undefined && e._color === undefined
        ? []
        : [[e._id, { color: e._color, note: e.comment }]],
    ),
  );
const save = async (p: Pane, name: string, ids?: number[]) => {
  const file = join(state, name);
  p.control({ name: 'networkSave', file, ...(ids && { ids }) });
  await expect.poll(() => p.answered()).toMatchObject({ ok: true, file });
  return file;
};

describe('a colour and a note on a request', () => {
  it('is told beside the list, one changed without the other, until it is taken off', async () => {
    const p = running(4);
    await readAgain(p);
    expect(p.list()).not.toHaveProperty('marks');
    expect(await mark(p, [1, 2], { color: 'red' })).toMatchObject({
      marks: { 1: { color: 'red' }, 2: { color: 'red' } },
    });
    expect(await mark(p, [2], { note: '  asks twice ' })).toMatchObject({
      marks: { 1: { color: 'red' }, 2: { color: 'red', note: 'asks twice' } },
    });
    expect(await readAgain(p)).toMatchObject({ marks: { 2: { note: 'asks twice' } } });
    expect((await mark(p, [1, 2], { color: '' })) as object).toMatchObject({
      marks: { 2: { note: 'asks twice' } },
    });
    expect((await mark(p, [2], { note: '' })) as { marks: object }).toHaveProperty('marks', {});
    expect(await readAgain(p)).not.toHaveProperty('marks');
    await p.network.end();
  });

  it('takes no colour it does not know, and hides in a note what is hidden elsewhere', async () => {
    const p = running(3);
    await readAgain(p);
    const told = await mark(p, [1], {
      color: 'url(x)',
      note: 'sent Authorization: Bearer abc.def.ghi',
    });
    expect(JSON.stringify(told)).not.toContain('abc.def');
    expect((told as { marks: Record<string, object> }).marks[1]).not.toHaveProperty('color');
    const file = await save(p, 'hidden.har');
    expect(readFileSync(file, 'utf8')).not.toContain('abc.def');
    await p.network.end();
  });

  it('is saved with the whole capture and with a few of it, while it runs and after its stop', async () => {
    const p = running(6, (id) => ({ responseBody: `{"n":${id}}` }));
    await readAgain(p);
    await mark(p, [2], { color: 'green', note: 'the right one' });
    await mark(p, [5], { color: 'red' });
    const all = { 2: { color: 'green', note: 'the right one' }, 5: { color: 'red' } };
    expect(marksIn(await save(p, 'live.har'))).toEqual(all);
    expect(marksIn(await save(p, 'some.har', [1, 2]))).toEqual({ 2: all[2] });
    p.control({ name: 'networkStop' });
    await expect.poll(() => p.list().capturing).toBe(false);
    expect(p.list()).toMatchObject({ marks: all });
    const whole = await save(p, 'whole.har');
    expect(marksIn(whole)).toEqual(all);
    expect(
      (JSON.parse(readFileSync(whole, 'utf8')) as { log: { entries: unknown[] } }).log.entries,
    ).toHaveLength(6);
    expect(marksIn(await save(p, 'few.har', [5]))).toEqual({ 5: all[5] });
  });

  it('comes back with the file that holds it, where it is changed and saved again', async () => {
    const p = running(4);
    await readAgain(p);
    await mark(p, [1], { color: 'blue', note: 'look here' });
    const file = await save(p, 'kept.har');
    const open = await p.after(() => p.control({ name: 'networkHar', file }), true);
    expect(open).toMatchObject({
      har: 'kept.har',
      marks: { 1: { color: 'blue', note: 'look here' } },
    });
    expect(await mark(p, [1], { note: 'seen' })).toMatchObject({
      marks: { 1: { color: 'blue', note: 'seen' } },
    });
    expect(marksIn(await save(p, 'again.har', [0, 1]))).toEqual({
      1: { color: 'blue', note: 'seen' },
    });
    // the capture under the file keeps its own
    expect(await p.after(() => p.control({ name: 'networkHar' }), true)).toMatchObject({
      marks: { 1: { note: 'look here' } },
    });
    await p.network.end();
  });

  it('goes with its capture, whose requests the next numbers anew', async () => {
    const p = running(3);
    await readAgain(p);
    await mark(p, [1], { color: 'red' });
    await p.network.end();
    const again = opened(p.t);
    expect(await readAgain(again)).toMatchObject({ marks: { 1: { color: 'red' } } });
    captures.write(p.t.device.serial, {
      via: 'probe',
      since: Date.now() + 5,
      handle: { via: 'probe' },
    });
    expect(await readAgain(again)).not.toHaveProperty('marks');
    await again.network.end();
  });
});
