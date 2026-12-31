import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  inCall,
  must,
  startOf,
  stateDir,
  thisOwner,
  type Approval,
  type Device,
  type DeviceProvider,
} from '@appdyno/core';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  approvalAnswer,
  approvalQuestion,
  askInApp,
  DEFAULT_POLICY,
  handoffDone,
  handoffRequest,
  ServerContext,
} from '../src/index.js';
import { CALL_MS } from '../src/context-options.js';
import { handoffOps } from '../src/mirror/handoff.js';
import { writeMirrorFile } from '../src/mirror-state.js';

const SERIAL = 'shared';
const file = (name: string) => join(stateDir(), 'handoff', `${SERIAL}${name}.json`);
const read = (name: string) => JSON.parse(readFileSync(file(name), 'utf8')) as object;

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-put-up-')));
});

/** A server of one client, on a device whose screen never changes. */
function server() {
  const device = {
    serial: SERIAL,
    open: () => Promise.resolve({}),
    close: () => undefined,
    tree: () => Promise.resolve({ hash: 'same', nodes: [], windows: [] }),
  } as unknown as Device;
  const provider: DeviceProvider = {
    list: () => Promise.resolve([{ serial: SERIAL, state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  };
  const ctx = new ServerContext(DEFAULT_POLICY, [provider], { device: SERIAL });
  const ask = must(handoffOps(ctx)[0], 'ask_person');
  return {
    ctx,
    asks: (reason: string, timeoutS = 60) => ask.handler({ reason, timeoutS }),
    /** The same as a client's call, which is to be answered within its time. */
    called: (reason: string, timeoutS = 60) =>
      inCall({ deadline: Date.now() + CALL_MS }, () => ask.handler({ reason, timeoutS })),
  };
}

/** A window that shows what is asked on the device. */
const windowUp = () =>
  writeMirrorFile({
    pid: process.pid,
    started: startOf(process.pid),
    session: 's',
    serial: SERIAL,
    status: { state: 'live', since: 1, inputDropped: 0, inputFailed: 0 },
  });

const about: Approval = {
  serial: SERIAL,
  device: 'Fake Phone',
  name: 'manage_app clear',
  doing: 'Clear the data of dev.app',
  lost: 'All it keeps there is lost for good',
};

const asked = () => must(handoffRequest(SERIAL), 'the request').reason;

describe('what a server puts to the person', () => {
  it('goes with that server, killed with no word, and off the disk, which the menu bar looks at', async () => {
    windowUp();
    const child = spawn('sleep', ['60'], { stdio: 'ignore' });
    const pid = must(child.pid, 'the server');
    const owner = { ...thisOwner('mcp'), pid, started: startOf(pid) };
    void server().asks('Sign in');
    void askInApp(server().ctx)('q', about);
    await vi.waitFor(() =>
      expect([handoffRequest(SERIAL), approvalQuestion(SERIAL)]).not.toContain(undefined),
    );
    // as another process's, which put them up as these did
    for (const name of ['', '.approval']) {
      expect(read(name)).toMatchObject({ owner: { pid: process.pid, tool: 'mcp' } });
      writeFileSync(file(name), JSON.stringify({ ...read(name), owner }));
    }
    expect([handoffRequest(SERIAL), approvalQuestion(SERIAL)]).not.toContain(undefined);
    child.kill('SIGKILL');
    await once(child, 'exit');
    expect([handoffRequest(SERIAL), approvalQuestion(SERIAL)]).toEqual([undefined, undefined]);
    expect([existsSync(file('')), existsSync(file('.approval'))]).toEqual([false, false]);
  });

  it('says nothing of the server to the window', async () => {
    windowUp();
    void server().asks('Sign in');
    void askInApp(server().ctx)('q', about);
    await vi.waitFor(() => expect(approvalQuestion(SERIAL)).toBeDefined());
    expect(handoffRequest(SERIAL)).not.toHaveProperty('owner');
    expect(approvalQuestion(SERIAL)).not.toHaveProperty('owner');
  });

  it(
    "goes as the server's session ends, one that no call waits on too, and another server's stays",
    fakeTimed(async () => {
      const [one, two] = [server(), server()];
      await expect(one.called('Sign in', 300)).rejects.toMatchObject({ code: 'TIMEOUT' });
      expect(asked()).toBe('Sign in');
      await two.ctx.end();
      expect(asked()).toBe('Sign in');
      await one.ctx.end();
      expect(handoffRequest(SERIAL)).toBeUndefined();
    }),
  );
});

describe('two that ask on one device', () => {
  it(
    'are shown one after the other, each until its own is answered',
    fakeTimed(async () => {
      windowUp();
      const first = server().asks('Sign in');
      await vi.advanceTimersByTimeAsync(300);
      const second = server().asks('Face ID');
      await vi.advanceTimersByTimeAsync(5_000);
      expect(asked()).toBe('Sign in');
      handoffDone(SERIAL, must(handoffRequest(SERIAL), 'the first').id);
      await expect(first).resolves.toMatchObject({ data: { by: 'person' } });
      await vi.advanceTimersByTimeAsync(600);
      expect(asked()).toBe('Face ID');
      handoffDone(SERIAL, must(handoffRequest(SERIAL), 'the second').id);
      await expect(second).resolves.toMatchObject({ data: { by: 'person' } });
      expect(handoffRequest(SERIAL)).toBeUndefined();
    }),
  );

  it(
    'say so where the time is up before the second was shown, and leave the first its own',
    fakeTimed(async () => {
      windowUp();
      const first = server().asks('Sign in\nnow', 30);
      await vi.advanceTimersByTimeAsync(300);
      await expect(server().asks('Face ID', 10)).rejects.toMatchObject({
        code: 'TIMEOUT',
        message: 'another request stands on this device: "Sign in\\nnow"; yours was not shown yet',
        hint: 'the same call again waits its turn',
      });
      expect(asked()).toBe('Sign in\nnow');
      await expect(first).resolves.toMatchObject({ data: { by: 'timeout' } });
      expect(handoffRequest(SERIAL)).toBeUndefined();
    }),
  );

  it(
    'take turns in what the app asks too, and one not shown is refused with nothing done',
    fakeTimed(async () => {
      windowUp();
      const first = askInApp(server().ctx)('first', { ...about, doing: 'first' });
      await vi.advanceTimersByTimeAsync(300);
      const second = askInApp(server().ctx)('second', { ...about, doing: 'second' });
      await expect(
        askInApp(server().ctx, 5_000)('third', { ...about, doing: 'third' }),
      ).rejects.toMatchObject({
        code: 'PERMISSION_REQUIRED',
        message:
          "manage_app clear asks the person first, and another question stands in appdyno's window on Fake Phone: nothing was done",
      });
      expect(approvalQuestion(SERIAL)).toMatchObject({ doing: 'first' });
      approvalAnswer(SERIAL, must(approvalQuestion(SERIAL), 'the first').id, false);
      await expect(first).resolves.toBe(false);
      await vi.advanceTimersByTimeAsync(600);
      expect(approvalQuestion(SERIAL)).toMatchObject({ doing: 'second' });
      approvalAnswer(SERIAL, must(approvalQuestion(SERIAL), 'the second').id, true);
      await expect(second).resolves.toBe(true);
      expect(approvalQuestion(SERIAL)).toBeUndefined();
    }),
  );
});
