import { spawn } from 'node:child_process';
import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { adapterOf, adapterOver, dapMessages } from '../src/index.js';

// the base protocol: https://microsoft.github.io/debug-adapter-protocol/overview#base-protocol
const framed = (message: object) => {
  const body = Buffer.from(JSON.stringify(message));
  return Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`), body]);
};

/** An adapter's two streams, and what was asked of it. */
function wired() {
  const [toAdapter, fromAdapter] = [new PassThrough(), new PassThrough()];
  const asked: { seq: number; command: string; arguments?: unknown }[] = [];
  toAdapter.on(
    'data',
    dapMessages((m) => asked.push(m as (typeof asked)[number])),
  );
  const adapter = adapterOver({ to: toAdapter, from: fromAdapter });
  const say = (message: object) => fromAdapter.write(framed(message));
  return { adapter, asked, say, fromAdapter };
}

describe('the debug adapter protocol', () => {
  it('reads messages cut anywhere, by their length in bytes', () => {
    const heard: unknown[] = [];
    const read = dapMessages((m) => heard.push(m));
    const all = Buffer.concat([framed({ name: 'Süt' }), framed({ name: 'Çay' })]);
    for (const byte of all) read(Buffer.from([byte]));
    read(all);
    expect(heard).toEqual([{ name: 'Süt' }, { name: 'Çay' }, { name: 'Süt' }, { name: 'Çay' }]);
  });

  it('answers each request by its number, whichever comes first', async () => {
    const { adapter, asked, say } = wired();
    const [threads, scopes] = [
      adapter.request('threads'),
      adapter.request('scopes', { frameId: 1 }),
    ];
    await expect.poll(() => asked.length).toBe(2);
    expect(asked[1]).toMatchObject({
      type: 'request',
      command: 'scopes',
      arguments: { frameId: 1 },
    });
    say({ type: 'response', request_seq: asked[1]?.seq, success: true, body: { scopes: [] } });
    say({ type: 'response', request_seq: asked[0]?.seq, success: true, body: { threads: [] } });
    expect(await threads).toEqual({ threads: [] });
    expect(await scopes).toEqual({ scopes: [] });
  });

  it('refuses in the words of the adapter, from either place it writes them', async () => {
    const { adapter, asked, say } = wired();
    const attach = adapter.request('attach');
    const evaluate = adapter.request('evaluate');
    await expect.poll(() => asked.length).toBe(2);
    const format = 'tried to attach to process already being debugged';
    say({
      type: 'response',
      request_seq: asked[0]?.seq,
      success: false,
      body: { error: { id: 3, format, showUser: true } },
    });
    say({
      type: 'response',
      request_seq: asked[1]?.seq,
      success: false,
      message: "error: <EXPR>:6:1: cannot find 'nosuch' in scope\nnosuch\n^~~~~~\n",
      body: {},
    });
    await expect(attach).rejects.toThrow(format);
    await expect(evaluate).rejects.toThrow("cannot find 'nosuch' in scope");
  });

  it('gives events to who listens, until they stop', () => {
    const { adapter, say, fromAdapter } = wired();
    const heard: unknown[] = [];
    const stop = adapter.listen((e) => heard.push(e));
    say({ type: 'event', event: 'stopped', body: { reason: 'breakpoint' } });
    fromAdapter.read();
    return expect
      .poll(() => heard)
      .toEqual([{ event: 'stopped', body: { reason: 'breakpoint' } }])
      .then(() => {
        stop();
      });
  });

  it('gives up a request at its time, and every one when the adapter ends', async () => {
    const { adapter, fromAdapter } = wired();
    await expect(adapter.request('attach', {}, 20)).rejects.toMatchObject({ code: 'TIMEOUT' });
    const left = adapter.request('threads');
    fromAdapter.end();
    await expect(left).rejects.toThrow('the debugger ended');
    await expect(adapter.request('threads')).rejects.toThrow('the debugger ended');
    await adapter.ended;
  });
});

describe('an adapter as a process', () => {
  const STAYS = `process.stdin.resume(); setInterval(() => {}, 1000);`;

  it('is ended by its stdin, and killed where that does not end it', async () => {
    for (const [body, how] of [
      [`process.stdin.on('end', () => process.exit(0)); process.stdin.resume();`, 0],
      [STAYS, 'SIGKILL'],
    ] as const) {
      const child = spawn(process.execPath, ['-e', `${body} console.error('up')`], {
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      await new Promise((up) => child.stderr.once('data', up));
      const adapter = adapterOf(child, 200);
      expect(adapter.pid).toBe(child.pid);
      await adapter.close();
      expect(child.exitCode ?? child.signalCode).toBe(how);
    }
  });

  it('says that it did not start', async () => {
    const adapter = adapterOf(
      spawn('/nonexistent/lldb-dap', { stdio: ['pipe', 'pipe', 'pipe'] }),
      200,
    );
    await expect(adapter.request('initialize')).rejects.toThrow(/did not start|ended/);
    await adapter.close();
  });
});
