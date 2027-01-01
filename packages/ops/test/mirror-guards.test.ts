import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Device, DeviceProvider } from '@appdyno/core';
import { noiseOf } from '@appdyno/perf';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppDied } from '../src/app-death.js';
import { activityFollower, activityFor, appendActivity } from '../src/activity.js';
import { inCall, must, startOf } from '@appdyno/core';
import { ServerContext } from '../src/context.js';
import { handoffDone, handoffOps, handoffRequest } from '../src/mirror/handoff.js';
import { removeMirrorFile, writeMirrorFile } from '../src/mirror-state.js';
import { CALL_MS } from '../src/context-options.js';
import { DEFAULT_POLICY } from '../src/policy.js';
import { reply, type Op } from '../src/tool.js';
import { z } from 'zod';
import { fakeTimed } from '@appdyno/testing/fake-time.js';

const dir = mkdtempSync(join(tmpdir(), 'appdyno-guards-'));
const before = process.env.APPDYNO_STATE_DIR;

beforeAll(() => {
  process.env.APPDYNO_STATE_DIR = dir;
});

afterAll(() => {
  if (before === undefined) delete process.env.APPDYNO_STATE_DIR;
  else process.env.APPDYNO_STATE_DIR = before;
  rmSync(dir, { recursive: true, force: true });
});

const op = (name: string, run: () => Promise<void> = () => Promise.resolve(undefined)): Op => ({
  name,
  title: name,
  description: name,
  input: z.object({}).loose(),
  output: z.object({}),
  annotations: { openWorldHint: false },
  handler: async () => {
    await run();
    return reply('ok', {});
  },
});

function context(
  hash: () => string = () => 'same',
  alertPerson?: (reason: string) => void,
  silent = false,
) {
  const device = {
    serial: 'guarded',
    open: () => Promise.resolve({}),
    close: () => undefined,
    tree: () => Promise.resolve({ hash: hash(), nodes: [], windows: [] }),
  } as unknown as Device;
  const provider: DeviceProvider = {
    list: () => Promise.resolve([{ serial: 'guarded', state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  };
  return new ServerContext({ ...DEFAULT_POLICY, secrets: ['hunter2'] }, [provider], {
    device: 'guarded',
    person: { ...(alertPerson && { alertPerson }), ...(silent && { silent }) },
  });
}

const activityFile = () => join(dir, 'activity/guarded.jsonl');
const readActivity = () =>
  readFileSync(activityFile(), 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l) as { tool: string; ok: boolean; ms: number; args: unknown });

describe('the activity of a device', () => {
  it('holds each call with how it went, typed text by its length and secrets hidden', async () => {
    const ctx = context();
    ctx.currentSerial = 'guarded';
    const wrap = activityFor(ctx);
    rmSync(activityFile(), { force: true });
    await wrap(op('type_text')).handler({ text: 'hello there' });
    await wrap(op('tap_screen')).handler({ selector: { text: 'hunter2' } });
    await expect(
      wrap(op('manage_app', () => Promise.reject(new Error('nope')))).handler({ action: 'stop' }),
    ).rejects.toThrow('nope');
    const lines = readActivity();
    expect(lines.map((l) => [l.tool, l.ok])).toEqual([
      ['type_text', true],
      ['tap_screen', true],
      ['manage_app', false],
    ]);
    expect(JSON.stringify(lines[0]?.args)).toContain('(11 characters)');
    expect(JSON.stringify(lines)).not.toContain('hello there');
    expect(JSON.stringify(lines)).not.toContain('hunter2');
  });

  it('holds what a call did that its app died under, beside how it was refused', async () => {
    rmSync(activityFile(), { force: true });
    const ctx = context();
    ctx.currentSerial = 'guarded';
    const died = new AppDied('tapped "Pay"; the app died: gone', 'APP_NOT_RUNNING');
    died.done = 'tapped "Pay"';
    died.app = 'dev.shop';
    const tap = activityFor(ctx)(op('tap_screen', () => Promise.reject(died)));
    await expect(tap.handler({})).rejects.toBe(died);
    expect(readActivity()[0]).toMatchObject({
      ok: false,
      code: 'APP_NOT_RUNNING',
      died: 'dev.shop',
      done: 'tapped "Pay"',
    });
  });

  it('names the client that drives, as a person knows it', async () => {
    rmSync(activityFile(), { force: true });
    const ctx = new ServerContext(DEFAULT_POLICY, [], {
      person: { clientNamed: (s) => `${s} by name` },
    });
    ctx.currentSerial = 'guarded';
    await inCall({ client: 'said' }, () => activityFor(ctx)(op('tap_screen')).handler({}));
    expect(readActivity()[0]).toMatchObject({ tool: 'tap_screen', client: 'said by name' });
  });

  it("says of a run a person started from the window that it is theirs, but not of a client's call in it", async () => {
    rmSync(activityFile(), { force: true });
    const ctx = new ServerContext(DEFAULT_POLICY, [], { byPerson: true });
    ctx.currentSerial = 'guarded';
    const tap = activityFor(ctx)(op('tap_screen'));
    await tap.handler({});
    await inCall({ client: 'said' }, () => tap.handler({}));
    const [run, client] = readActivity();
    expect(run).toMatchObject({ byPerson: true });
    expect(run).not.toHaveProperty('client');
    expect(client).toMatchObject({ client: 'said' });
    expect(client).not.toHaveProperty('byPerson');
  });

  it('leaves out what is no agent acting on the device', async () => {
    const ctx = context();
    ctx.currentSerial = 'guarded';
    const wrap = activityFor(ctx);
    rmSync(activityFile(), { force: true });
    await wrap(op('show_mirror')).handler({});
    await wrap(op('ask_person')).handler({});
    expect(existsSync(activityFile())).toBe(false);
  });

  it('a follower sees what comes after it began, and a line only when it is whole', () => {
    rmSync(activityFile(), { force: true });
    appendActivity('guarded', { at: 1, tool: 'old', ms: 1, ok: true, args: {} });
    const lines = activityFollower('guarded');
    expect(lines()).toEqual([]);
    appendActivity('guarded', { at: 2, tool: 'new', ms: 1, ok: true, args: {} });
    expect(lines().map((l) => l.tool)).toEqual(['new']);
    writeFileSync(activityFile(), `${readFileSync(activityFile(), 'utf8')}{"tool":"ha`);
    expect(lines()).toEqual([]);
    writeFileSync(activityFile(), `${readFileSync(activityFile(), 'utf8')}lf"}\n`);
    expect(lines().map((l) => l.tool)).toEqual(['half']);
  });

  it('a follower gets each line once when the older half goes, the one that made it go too', () => {
    rmSync(activityFile(), { force: true });
    const args = { pad: 'x'.repeat(1_000) };
    const add = (at: number) => {
      appendActivity('guarded', { at, tool: 't', ms: 1, ok: true, args });
    };
    for (let i = 0; i < 200; i++) add(i);
    const lines = activityFollower('guarded');
    const got: number[] = [];
    let trims = 0;
    for (let i = 200; i < 700; i++) {
      const before = statSync(activityFile()).size;
      add(i);
      if (statSync(activityFile()).size < before) trims++;
      // read at each line or now and then: the half that stays holds what it has had, or only part of it
      if (i < 450 || i % 37 === 0) got.push(...lines().map((l) => l.at));
    }
    got.push(...lines().map((l) => l.at));
    expect(trims).toBeGreaterThan(2);
    expect(got).toEqual(Array.from({ length: 500 }, (_, i) => i + 200));
    // one that has read nothing yet has all that was there behind it, whichever half it is in now
    const quiet = activityFollower('guarded');
    let next = 700;
    for (let size = 0; statSync(activityFile()).size > size;) {
      size = statSync(activityFile()).size;
      add(next++);
    }
    expect(quiet().map((l) => l.at)).toEqual(Array.from({ length: next - 700 }, (_, i) => i + 700));
    expect(readdirSync(dirname(activityFile()))).toEqual(['guarded.jsonl']);
  });

  it('stays small through a long session', () => {
    rmSync(activityFile(), { force: true });
    const args = { pad: 'x'.repeat(1_000) };
    for (let i = 0; i < 400; i++)
      appendActivity('guarded', { at: i, tool: 't', ms: 1, ok: true, args });
    expect(readFileSync(activityFile(), 'utf8').length).toBeLessThan(260 * 1024);
    expect(readActivity().at(-1)).toMatchObject({ tool: 't' });
  });
});

describe('hand_off', () => {
  const handOff = (ctx: ServerContext) => must(handoffOps(ctx)[0], 'hand_off');

  it('with a window: waits for a person to say done, and alerts by the window alone', async () => {
    const alert = vi.fn();
    const ctx = context(undefined, alert);
    writeMirrorFile({
      pid: process.pid,
      started: startOf(process.pid),
      session: 's',
      serial: 'guarded',
      status: { state: 'live', since: 1, inputDropped: 0, inputFailed: 0 },
    });
    try {
      const asked = handOff(ctx).handler({ reason: 'Face ID', timeoutS: 30 });
      const end = Date.now() + 5_000;
      while (!handoffRequest('guarded') && Date.now() < end)
        await new Promise((r) => setTimeout(r, 20));
      const request = must(handoffRequest('guarded'), 'the request');
      expect(request.reason).toBe('Face ID');
      handoffDone('guarded', 'another request');
      await new Promise((r) => setTimeout(r, 400));
      expect(handoffRequest('guarded')).toBeDefined();
      handoffDone('guarded', request.id);
      await expect(asked).resolves.toMatchObject({ data: { by: 'person' } });
      expect(alert).not.toHaveBeenCalled();
      expect(handoffRequest('guarded')).toBeUndefined();
    } finally {
      removeMirrorFile('guarded');
    }
  }, 30_000);

  it(
    'takes a person’s word that they cannot for an answer, with why where they say it',
    fakeTimed(async () => {
      const ctx = context();
      const answer = async (why: string) => {
        const asked = handOff(ctx).handler({ reason: 'Sign in', timeoutS: 300 });
        await vi.advanceTimersByTimeAsync(300);
        handoffDone('guarded', must(handoffRequest('guarded'), 'the request').id, why);
        return asked;
      };
      expect(await answer(' No account\nof that name here ')).toMatchObject({
        data: {
          by: 'person',
          cannot: true,
          done: 'a person said they cannot: No account of that name here',
        },
        blocks: [{ text: 'a person said they cannot: No account of that name here' }],
      });
      expect(handoffRequest('guarded')).toBeUndefined();
      expect(await answer('')).toMatchObject({ data: { done: 'a person said they cannot' } });
    }),
    30_000,
  );

  it(
    'says who asks and until when, for a window to show',
    fakeTimed(async () => {
      const ctx = new ServerContext(DEFAULT_POLICY, [], {
        device: 'guarded',
        person: { clientNamed: (s) => `${s} by name` },
      });
      const until = Date.now() + 1_000;
      const asked = inCall({ client: 'said' }, () =>
        handOff(ctx).handler({ reason: 'Face ID', timeoutS: 1 }),
      );
      await vi.advanceTimersByTimeAsync(100);
      expect(handoffRequest('guarded')).toMatchObject({ client: 'said by name', until });
      await asked;
    }),
    30_000,
  );

  it(
    'with no window: alerts by itself, and goes on once a changed screen is still, not at its first change',
    fakeTimed(async () => {
      const alert = vi.fn();
      let hash = 'before';
      const ctx = context(() => hash, alert);
      const asked = handOff(ctx).handler({ reason: 'Sign in', timeoutS: 60 });
      await vi.advanceTimersByTimeAsync(400);
      expect(alert).toHaveBeenCalledWith('Sign in');
      // as the keyboard comes up and an address is typed, a letter each second
      for (const typed of ['a', 'an', 'ann', 'ann@']) {
        hash = typed;
        await vi.advanceTimersByTimeAsync(1_000);
        expect(handoffRequest('guarded'), typed).toBeDefined();
      }
      // back as the ask found it is no change, however long it stands
      hash = 'before';
      await vi.advanceTimersByTimeAsync(5_000);
      expect(handoffRequest('guarded')).toBeDefined();
      hash = 'home';
      await vi.advanceTimersByTimeAsync(2_500);
      expect(handoffRequest('guarded')).toBeDefined();
      await expect(asked).resolves.toMatchObject({
        data: {
          by: 'screen',
          done: expect.stringMatching(
            /^the screen changed after 1\d s; read it to see whether it is done$/,
          ) as unknown,
        },
      });
    }),
    30_000,
  );

  it(
    'waits for the person’s word once a window is open on the device, whatever its screen does',
    fakeTimed(async () => {
      let hash = 'before';
      const ctx = context(() => hash);
      const asked = handOff(ctx).handler({ reason: 'Sign in', timeoutS: 60 });
      await vi.advanceTimersByTimeAsync(400);
      writeMirrorFile({
        pid: process.pid,
        started: startOf(process.pid),
        session: 's',
        serial: 'guarded',
        status: { state: 'live', since: 1, inputDropped: 0, inputFailed: 0 },
      });
      try {
        hash = 'half typed';
        await vi.advanceTimersByTimeAsync(10_000);
        handoffDone('guarded', must(handoffRequest('guarded'), 'the request').id);
        await expect(asked).resolves.toMatchObject({ data: { by: 'person' } });
      } finally {
        removeMirrorFile('guarded');
      }
    }),
    30_000,
  );

  it(
    'on a server run --silent, tells the window to show it with no sound',
    fakeTimed(async () => {
      const quiet = context(undefined, undefined, true);
      const asked = handOff(quiet).handler({ reason: 'Face ID', timeoutS: 1 });
      const end = Date.now() + 5_000;
      while (!handoffRequest('guarded') && Date.now() < end)
        await new Promise((r) => setTimeout(r, 20));
      expect(handoffRequest('guarded')).toMatchObject({ reason: 'Face ID', silent: true });
      await asked;
      const loud = context();
      const again = handOff(loud).handler({ reason: 'Face ID', timeoutS: 1 });
      while (!handoffRequest('guarded') && Date.now() < end)
        await new Promise((r) => setTimeout(r, 20));
      expect(handoffRequest('guarded')).not.toHaveProperty('silent');
      await again;
    }),
    30_000,
  );

  /** One call of a client, which is to be answered within its time. */
  const asClient = <T>(work: () => Promise<T>) => inCall({ deadline: Date.now() + CALL_MS }, work);

  it(
    'answers a client within its time, the request standing: the same ask made again takes a done given meanwhile, asked once',
    fakeTimed(async () => {
      const alert = vi.fn();
      const ctx = context(undefined, alert);
      writeMirrorFile({
        pid: process.pid,
        started: startOf(process.pid),
        session: 's',
        serial: 'guarded',
        status: { state: 'live', since: 1, inputDropped: 0, inputFailed: 0 },
      });
      try {
        const from = Date.now();
        await expect(
          asClient(() => handOff(ctx).handler({ reason: 'Face ID', timeoutS: 300 })),
        ).rejects.toMatchObject({
          code: 'TIMEOUT',
          message: expect.stringMatching(
            /^still waiting for a person after 45 s: Face ID; the request stands 255 s more, asked once$/,
          ) as unknown,
          hint: 'ask_person with the same reason goes on waiting, and takes what they did meanwhile',
        });
        expect(Date.now() - from).toBeLessThan(60_000);
        const { id } = must(handoffRequest('guarded'), 'the request, still shown');
        await vi.advanceTimersByTimeAsync(10_000);
        handoffDone('guarded', id);
        // answered, it is asked of nobody, though no call has come back for the answer yet
        expect(handoffRequest('guarded')).toBeUndefined();
        await expect(
          asClient(() => handOff(ctx).handler({ reason: 'Face ID', timeoutS: 300 })),
        ).resolves.toMatchObject({
          data: { by: 'person', waitedMs: expect.any(Number) as unknown },
          blocks: [{ text: 'a person said done after 55 s' }],
        });
        expect(alert).not.toHaveBeenCalled();
        expect(handoffRequest('guarded')).toBeUndefined();
      } finally {
        removeMirrorFile('guarded');
      }
    }),
    30_000,
  );

  it(
    'with no window, tells the person once, and a screen changed between two calls is the same ask done',
    fakeTimed(async () => {
      const alert = vi.fn();
      let hash = 'before';
      const ctx = context(() => hash, alert);
      const ask = () =>
        asClient(() => handOff(ctx).handler({ reason: 'the passcode', timeoutS: 300 }));
      await expect(ask()).rejects.toMatchObject({ code: 'TIMEOUT' });
      hash = 'after';
      await expect(ask()).resolves.toMatchObject({ data: { by: 'screen' } });
      expect(alert.mock.calls).toEqual([['the passcode']]);
    }),
    30_000,
  );

  it(
    'takes a read that failed for no change of the screen',
    fakeTimed(async () => {
      let hash = () => 'before';
      const ctx = context(() => hash());
      const asked = handOff(ctx).handler({ reason: 'the passcode', timeoutS: 3 });
      await vi.advanceTimersByTimeAsync(500);
      hash = () => {
        throw new Error('the runner is starting');
      };
      await expect(asked).resolves.toMatchObject({ data: { by: 'timeout' } });
    }),
    30_000,
  );

  it(
    'shows a request no call came back for no more once its time is up, and asks anew after',
    fakeTimed(async () => {
      const alert = vi.fn();
      const ctx = context(undefined, alert);
      const ask = (reason: string) =>
        asClient(() => handOff(ctx).handler({ reason, timeoutS: 60 }));
      await expect(ask('Face ID')).rejects.toMatchObject({
        message: expect.stringContaining('the request stands 15 s more') as unknown,
      });
      const { id } = must(handoffRequest('guarded'), 'the request');
      await vi.advanceTimersByTimeAsync(16_000);
      expect(handoffRequest('guarded')).toBeUndefined();
      await expect(ask('Face ID')).rejects.toMatchObject({ code: 'TIMEOUT' });
      expect(must(handoffRequest('guarded'), 'asked anew').id).not.toBe(id);
      // another reason is another request, which takes the place of the one that stands
      await expect(ask('Allow Paste')).rejects.toMatchObject({ code: 'TIMEOUT' });
      expect(handoffRequest('guarded')).toMatchObject({ reason: 'Allow Paste' });
      expect(alert.mock.calls).toEqual([['Face ID'], ['Face ID'], ['Allow Paste']]);
    }),
    30_000,
  );

  it(
    'at the time it was given it says no one came, and takes the request down',
    fakeTimed(async () => {
      const ctx = context();
      await expect(
        handOff(ctx).handler({ reason: 'Allow Paste', timeoutS: 1 }),
      ).resolves.toMatchObject({
        data: { by: 'timeout' },
      });
      expect(handoffRequest('guarded')).toBeUndefined();
    }),
    30_000,
  );
});

describe('a measure on a mirrored device', () => {
  it('is marked, naming the mirror', () => {
    const device = { virtual: false } as never;
    const load = { host: [1], hostCpus: 8 };
    const run = { device, build: 'release', thermal: 0 };
    expect(noiseOf({ load, ...run } as never)).toEqual([]);
    expect(noiseOf({ load: { ...load, mirrored: true }, ...run } as never)).toEqual(['mirrored']);
  });
});
