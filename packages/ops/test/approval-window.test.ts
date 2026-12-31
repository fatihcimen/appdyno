import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { InMemoryTransport, Client } from '@modelcontextprotocol/client';
import { inCall, must, stateDir, startOf, type Approval } from '@appdyno/core';
import { createServer } from '@appdyno/mcp';
import { describe, expect, it, vi } from 'vitest';
import {
  approvalAnswer,
  approvalQuestion,
  askInApp,
  DEFAULT_POLICY,
  handoffDone,
  liveMirror,
  mirrorLog,
  removeMirrorFile,
  ServerContext,
  writeMirrorFile,
} from '../src/index.js';
import { APPROVAL_MS } from '../src/mirror/approval-window.js';
import { CALL_MS } from '../src/context-options.js';
import type { Policy } from '../src/index.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { checkedOps, linkedClient, opCaller, REVISIONS } from '@appdyno/testing/calls.js';
import { fakeTimed, onFakeTime } from '@appdyno/testing/fake-time.js';
import { asHost, onHost } from '@appdyno/testing/fake-host.js';

// the window is a Mac's: this file holds what a Mac does, on any host
asHost('darwin');

/** A device whose data a clear loses, on a server a client started here: `alert` is how it reaches the person. */
function onDevice(
  alert = vi.fn(),
  mirrorCommand?: string[],
  serial = 'asked',
  policy: Policy = { ...DEFAULT_POLICY, asks: 'person' },
) {
  const done: string[] = [];
  const device = Object.assign(new FakeDevice(serial), {
    virtual: true,
    apps: {
      opener: () => Promise.resolve(undefined),
      appState: () => Promise.resolve('stopped'),
      clearData: () => (done.push('clear'), Promise.resolve()),
    },
  });
  const ctx = new ServerContext(
    policy,
    [
      {
        list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
        handles: () => true,
        open: () => device,
      },
    ],
    {
      app: 'dev.app',
      person: { alertPerson: alert, clientNamed: (said) => `${said} by name` },
      ...(mirrorCommand && { mirrorCommand }),
    },
  );
  return { ctx, done, alert, serial: device.serial };
}

/** A live window on `serial`, as its parent's file says, while `run` runs. */
async function withWindow<T>(serial: string, run: () => Promise<T>) {
  writeMirrorFile({
    pid: process.pid,
    started: startOf(process.pid),
    session: 's',
    serial,
    status: { state: 'live', since: 1, inputDropped: 0, inputFailed: 0 },
  });
  try {
    return await run();
  } finally {
    removeMirrorFile(serial);
  }
}

/** The question once it stands, as a window reads it. */
async function standing(serial: string) {
  // on the test's own clock: vitest's waitFor looks on the real one, and a fake one ran past the question between two looks
  const by = Date.now() + 5_000;
  while (!approvalQuestion(serial) && Date.now() < by) await new Promise((r) => setTimeout(r, 20));
  return must(approvalQuestion(serial), 'the question');
}

const about = (serial: string): Approval => ({
  serial,
  device: `Fake Phone (${serial})`,
  name: 'manage_app clear',
  doing: 'Clear the data of dev.app',
  lost: 'All it keeps there is lost for good',
});

const call = async (client: Client, name: string, args: Record<string, unknown>) => {
  const r = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content: { text?: string }[];
    structuredContent?: { code?: string };
  };
  return {
    error: r.isError === true,
    text: r.content.map((c) => c.text).join('\n'),
    ...r.structuredContent,
  };
};

describe.each(REVISIONS)('the Mac app asks where the client cannot, on %s', (revision) => {
  it('lays out the question in its parts in the live window, and clears on Allow Once', async () => {
    const { ctx, done, serial } = onDevice();
    const client = await linkedClient(ctx, undefined, undefined, revision, askInApp(ctx));
    await withWindow(serial, async () => {
      const r = call(client, 'manage_app', { action: 'clear' });
      const q = await standing(serial);
      expect(q).toMatchObject({
        client: 'test by name',
        name: 'manage_app clear',
        doing: 'Clear the data of dev.app',
        lost: 'All it keeps there is lost for good',
        device: `Fake Phone (${serial})`,
      });
      expect(q).not.toHaveProperty('silent');
      approvalAnswer(serial, q.id, true);
      expect((await r).error).toBe(false);
    });
    expect(done).toEqual(['clear']);
    expect(approvalQuestion(serial)).toBeUndefined();
  });

  it('does nothing on Deny, in the words of a question that got no yes', async () => {
    const { ctx, done, serial } = onDevice();
    const client = await linkedClient(ctx, undefined, undefined, revision, askInApp(ctx));
    await withWindow(serial, async () => {
      const r = call(client, 'manage_app', { action: 'clear' });
      approvalAnswer(serial, (await standing(serial)).id, false);
      const said = await r;
      expect(said.code).toBe('PERMISSION_REQUIRED');
      expect(said.text).toMatch(
        /^PERMISSION_REQUIRED: manage_app clear on .* was not allowed: its question got no yes, and nothing was done/,
      );
    });
    expect(done).toEqual([]);
  });

  it("answers the client within its request's time: a question unanswered there stands, and the call made again takes its answer", async () => {
    const { ctx, done, serial } = onDevice();
    const client = await linkedClient(ctx, undefined, undefined, revision, askInApp(ctx, 300));
    await withWindow(serial, async () => {
      const first = await call(client, 'manage_app', { action: 'clear' });
      expect(first.code).toBe('PERMISSION_REQUIRED');
      expect(first.text).toMatch(
        /^PERMISSION_REQUIRED: manage_app clear on Fake Phone \(asked\) waits for the person in appdyno's window, where its question stands 1\d\d s more: nothing was done yet\nhint: once they answer it there, make again the call that asked it, which takes that answer; or a person allows it ahead/,
      );
      const q = must(approvalQuestion(serial), 'the question');
      // asked by a step, it names the step's call, not the steps before it, which went
      const steps = await call(client, 'run_steps', {
        steps: [{ tool: 'read_screen' }, { tool: 'manage_app', action: 'clear' }],
      });
      expect(steps.text).toMatch(
        /^\w+: step 2 of \d, manage_app(?: \(\d after it not run\))?: manage_app clear on .* waits for the person in appdyno's window/,
      );
      expect(must(approvalQuestion(serial), 'the question').id).toBe(q.id);
      approvalAnswer(serial, q.id, true);
      expect((await call(client, 'manage_app', { action: 'clear' })).error).toBe(false);
    });
    expect(done).toEqual(['clear']);
    expect(approvalQuestion(serial)).toBeUndefined();
  });

  it(
    "answers ask_person within the client's request time, as the server serves every call",
    fakeTimed(async () => {
      const { ctx } = onDevice();
      const client = await linkedClient(ctx, undefined, undefined, revision);
      const from = Date.now();
      // a reason of its own: the other revision's request stands
      const r = await call(client, 'ask_person', { reason: `Face ID on ${revision}` });
      expect(Date.now() - from).toBeLessThan(60_000);
      expect(r.text).toMatch(
        /^TIMEOUT: still waiting for a person after 45 s: Face ID on [\d-]+; the request stands 255 s more/,
      );
    }),
  );

  it('with no window and none to open, refuses as before and tells the person once', async () => {
    const { ctx, done, alert, serial } = onDevice();
    const client = await linkedClient(ctx, undefined, undefined, revision, askInApp(ctx));
    const r = await call(client, 'manage_app', { action: 'clear' });
    expect(r.code).toBe('PERMISSION_REQUIRED');
    expect(r.text).toMatch(
      /^PERMISSION_REQUIRED: manage_app clear asks the person first, and this client cannot ask, nor could appdyno's window on this Mac \(this host cannot start a window\): nothing was done\nhint: a person allows it ahead/,
    );
    expect(alert.mock.calls).toEqual([
      [
        `A question went unanswered: Clear the data of dev.app on Fake Phone (${serial})? All it keeps there is lost for good.`,
      ],
    ]);
    expect(done).toEqual([]);
    expect(approvalQuestion(serial)).toBeUndefined();
  });

  it('on Linux, where a window could be started, refuses at once in the words of the host, and tells the person once', async () => {
    const { ctx, done, alert } = onDevice(vi.fn(), ['/no/such/appdyno', 'mirror']);
    const client = await linkedClient(ctx, undefined, undefined, revision, askInApp(ctx));
    const r = await onHost('linux', () => call(client, 'manage_app', { action: 'clear' }));
    expect(r.code).toBe('PERMISSION_REQUIRED');
    expect(r.text).toContain('(the live window needs a Mac; this host is Linux)');
    expect(alert).toHaveBeenCalledTimes(1);
    expect(done).toEqual([]);
  });
});

describe("the app's question", () => {
  it(
    'takes no answer but its own: an I am Done, another id or a word other than a yes is none, and 120 s of nothing is a no',
    fakeTimed(async () => {
      const { ctx, serial } = onDevice();
      await withWindow(serial, async () => {
        const said = askInApp(ctx)('q', about(serial));
        const q = await standing(serial);
        handoffDone(serial, q.id);
        approvalAnswer(serial, 'another', true);
        const file = join(stateDir(), 'handoff', `${serial}.approval.json.answer`);
        writeFileSync(file, JSON.stringify({ id: q.id, allow: 'yes' }));
        await vi.advanceTimersByTimeAsync(APPROVAL_MS / 2);
        expect(approvalQuestion(serial)).toBeDefined();
        writeFileSync(file, JSON.stringify({ id: q.id }));
        const from = Date.now();
        await expect(said).resolves.toBe(false);
        expect(Date.now() - from).toBeLessThanOrEqual(APPROVAL_MS / 2 + 1_000);
        expect(approvalQuestion(serial)).toBeUndefined();
      });
    }),
  );

  it(
    'stands for its own 120 s past the call that asked, then is shown no more and is asked anew',
    fakeTimed(async () => {
      const { ctx, serial } = onDevice();
      await withWindow(serial, async () => {
        const from = Date.now();
        await expect(askInApp(ctx, CALL_MS)('q', about(serial))).rejects.toMatchObject({
          code: 'PERMISSION_REQUIRED',
        });
        expect(Date.now() - from).toBeLessThan(60_000);
        const { id } = must(approvalQuestion(serial), 'the question');
        await vi.advanceTimersByTimeAsync(APPROVAL_MS - CALL_MS);
        expect(approvalQuestion(serial)).toBeUndefined();
        const again = askInApp(ctx, CALL_MS)('q', about(serial));
        const q = await standing(serial);
        expect(q.id).not.toBe(id);
        approvalAnswer(serial, q.id, false);
        await expect(again).resolves.toBe(false);
      });
    }),
  );

  it('is said on a server run --silent with no sound', async () => {
    const { ctx, serial } = onDevice();
    Object.assign(ctx.person, { silent: true });
    await withWindow(serial, async () => {
      const said = askInApp(ctx)('q', about(serial));
      const q = await standing(serial);
      expect(q.silent).toBe(true);
      approvalAnswer(serial, q.id, true);
      await expect(said).resolves.toBe(true);
    });
  });

  it('is no yes once its window closes, as a prompt closed is', async () => {
    const { ctx, serial } = onDevice();
    await withWindow(serial, async () => {
      const said = askInApp(ctx)('q', about(serial));
      await standing(serial);
      removeMirrorFile(serial);
      await expect(said).resolves.toBe(false);
      expect(approvalQuestion(serial)).toBeUndefined();
    });
  });
});

describe('with no window open', () => {
  /** What a window's parent does: writes its file, says how it was started, and stays until told. */
  const PARENT = `
    const { execFileSync } = require('node:child_process');
    const { mkdirSync, renameSync, rmSync, writeFileSync } = require('node:fs');
    const { join } = require('node:path');
    const started = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { encoding: 'utf8' }).trim();
    const serial = process.argv[process.argv.indexOf('--device') + 1];
    const to = join(process.env.APPDYNO_STATE_DIR, 'mirror', serial + '.json');
    mkdirSync(join(process.env.APPDYNO_STATE_DIR, 'mirror'), { recursive: true });
    writeFileSync(to + '.t', JSON.stringify({ pid: process.pid, started, session: 's', serial,
      status: { state: 'live', since: 1, inputDropped: 0, inputFailed: 0 } }));
    renameSync(to + '.t', to);
    console.log(process.argv.slice(2).join(' '));
    process.on('SIGTERM', () => { rmSync(to, { force: true }); process.exit(0); });
    setInterval(() => {}, 1000);
  `;

  it("opens the device's own window, its input waiting for a person's click, and asks there", async () => {
    const script = join(stateDir(), 'parent.cjs');
    writeFileSync(script, PARENT);
    const { ctx, serial } = onDevice(vi.fn(), [process.execPath, script], 'opened');
    const said = askInApp(ctx)('q', about(serial));
    const q = await standing(serial);
    const window = must(liveMirror(serial), 'the window');
    try {
      expect(window.pid).not.toBe(process.pid);
      expect(readFileSync(mirrorLog(serial), 'utf8')).toContain(
        `--device ${serial} --input-on-click`,
      );
      approvalAnswer(serial, q.id, true);
      await expect(said).resolves.toBe(true);
    } finally {
      process.kill(window.pid, 'SIGTERM');
    }
  });

  it('answers a client within its time while a first window builds, and the same call made again opens no other', async () => {
    const script = join(stateDir(), 'slow-parent.cjs');
    const pids = join(stateDir(), 'slow-parent.pids');
    // a parent that never says it is up, as one whose viewer is still being built
    writeFileSync(
      script,
      `require('node:fs').appendFileSync(${JSON.stringify(pids)}, process.pid + '\\n'); setInterval(() => {}, 1000);`,
    );
    const { ctx } = onDevice(vi.fn(), [process.execPath, script], 'slow');
    const open = () =>
      inCall({ deadline: Date.now() + CALL_MS }, () =>
        opCaller(checkedOps(ctx))('show_mirror', { action: 'open' }),
      );
    const started: string[] = [];
    vi.useFakeTimers();
    try {
      const from = Date.now();
      const first = await onFakeTime(open());
      expect(Date.now() - from).toBeLessThan(60_000);
      expect(first.text).toBe(
        'TIMEOUT: a window on slow is still opening, as a first one builds its viewer\nhint: show_mirror open again waits on for it, and opens no other',
      );
      expect((await onFakeTime(open())).data.code).toBe('TIMEOUT');
    } finally {
      vi.useRealTimers();
      // every parent it started ends here, whatever held: each says its pid as it starts, in its own time
      for (let i = 0; i < 50 && !existsSync(pids); i++)
        await new Promise((r) => setTimeout(r, 100));
      await new Promise((r) => setTimeout(r, 300));
      if (existsSync(pids)) started.push(...readFileSync(pids, 'utf8').trim().split('\n'));
      for (const pid of started) process.kill(Number(pid), 'SIGKILL');
    }
    expect(started).toHaveLength(1);
  });

  it('opens none on a server run --silent: refused at once, saying how a person is asked', async () => {
    const script = join(stateDir(), 'parent.cjs');
    writeFileSync(script, PARENT);
    const { ctx, alert, serial } = onDevice(vi.fn(), [process.execPath, script], 'unopened');
    Object.assign(ctx.person, { silent: true });
    await expect(askInApp(ctx)('q', about(serial))).rejects.toMatchObject({
      code: 'PERMISSION_REQUIRED',
      message:
        'manage_app clear asks the person first, and this server, run --silent, opens no window to ask in: nothing was done',
      hint: "a window a person opens on the device asks there (show_mirror open, or appdyno's hub)",
    });
    expect(existsSync(mirrorLog(serial))).toBe(false);
    expect(liveMirror(serial)).toBeUndefined();
    expect(alert).not.toHaveBeenCalled();
    expect(approvalQuestion(serial)).toBeUndefined();
  });

  it('where none can start, as on a Mac with no screen, refuses with its last word and one notification', async () => {
    const script = join(stateDir(), 'ends.cjs');
    writeFileSync(script, `console.log('stopped: no screen to open a window on');`);
    const { ctx, alert, serial } = onDevice(vi.fn(), [process.execPath, script], 'screenless');
    const said = askInApp(ctx)('Clear it on here? All is lost.', about(serial));
    await expect(said).rejects.toMatchObject({
      code: 'PERMISSION_REQUIRED',
      message: expect.stringContaining('no screen to open a window on') as string,
    });
    expect(alert.mock.calls).toEqual([
      ['A question went unanswered: Clear it on here? All is lost.'],
    ]);
    expect(approvalQuestion(serial)).toBeUndefined();
  });
});

describe('on a server started --locked', () => {
  it('refuses before anyone is asked: no sheet stands, as no client is a person there', async () => {
    const { ctx, done, serial } = onDevice(vi.fn(), undefined, 'locked', {
      ...DEFAULT_POLICY,
      locked: true,
    });
    const inApp = vi.fn(askInApp(ctx));
    const client = await linkedClient(ctx, undefined, undefined, undefined, inApp);
    await withWindow(serial, async () => {
      const r = await call(client, 'manage_app', { action: 'clear' });
      expect(r.code).toBe('POLICY_DENIED');
      expect(r.text).toContain('it was started with --locked');
    });
    expect(inApp).not.toHaveBeenCalled();
    expect(approvalQuestion(serial)).toBeUndefined();
    expect(done).toEqual([]);
  });
});

describe('over --http', () => {
  it('is never asked in the app: refused as before, with nothing written', async () => {
    const { ctx, done, serial } = onDevice();
    const inApp = vi.fn(askInApp(ctx));
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createServer(checkedOps(ctx), () => undefined, { client: 'far' }, inApp).connect(a);
    const client = new Client({ name: 'far', version: '0' });
    await client.connect(b);
    await withWindow(serial, async () => {
      const r = await call(client, 'manage_app', { action: 'clear' });
      expect(r.text).toMatch(
        /^PERMISSION_REQUIRED: manage_app clear asks the person first, and this client cannot ask: nothing was done/,
      );
    });
    expect(inApp).not.toHaveBeenCalled();
    expect(done).toEqual([]);
  });
});

describe("the hand-off's folder", () => {
  it("takes no file a tool call writes: the answer a window gives cannot be a model's", async () => {
    const { ctx, serial } = onDevice();
    const client = await linkedClient(ctx);
    const folder = join(stateDir(), 'handoff');
    mkdirSync(folder, { recursive: true });
    for (const file of [
      join(folder, `${serial}.approval.json.answer`),
      join(stateDir(), 'HandOff', 'x.png'),
      folder,
    ]) {
      const r = await call(client, 'take_screenshot', { file });
      expect(r.code, file).toBe('POLICY_DENIED');
      expect(r.text, file).toContain("is in appdyno's own state folder");
    }
    expect(() => readFileSync(join(folder, `${serial}.approval.json.answer`))).toThrow();
  });
});
