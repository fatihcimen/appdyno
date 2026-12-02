// An appdyno MCP server as a client starts one, over stdio: what scripts/speed.mjs times and device-tests/soak-mcp.test.ts
// holds for a long run.
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';

/**
 * A tool's answer, as the server writes it: what of it is read here.
 * @typedef {{
 *   content: { type: string; text?: string }[];
 *   isError?: boolean;
 *   structuredContent?: {
 *     settleMs?: number;
 *     foreground?: string;
 *     changed?: boolean;
 *     matches?: { x: number; y: number }[];
 *     lines?: number;
 *   };
 * }} Result
 * @typedef {{ id: number; result?: Result & { tools?: unknown[] } }} Response
 */

/**
 * A server as a client starts one, over stdio, on one device and one app, and what it says of each call on stderr.
 * Its state folder is the caller's, and lasts as long as they keep it, as a user's does.
 * @param {{ serial: string; app: string; state: string }} on
 */
export function server({ serial, app, state }) {
  const child = spawn(
    process.execPath,
    [
      join(import.meta.dirname, '../packages/appdyno/dist/main.js'),
      'mcp',
      '--device',
      serial,
      '--allow-devices',
      `^${serial}$`,
      '--app',
      app,
      '--allow-apps',
      app,
    ],
    { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, APPDYNO_STATE_DIR: state } },
  );
  /** @type {Map<number, (message: Response) => void>} */
  const waiting = new Map();
  /** @type {number[]} */
  const served = [];
  let nextId = 1;
  /**
   * @param {import('node:stream').Readable} stream
   * @param {(line: string) => void} each
   */
  const lines = (stream, each) => {
    let buffered = '';
    stream.setEncoding('utf8').on('data', (/** @type {string} */ chunk) => {
      buffered += chunk;
      for (let at = buffered.indexOf('\n'); at >= 0; at = buffered.indexOf('\n')) {
        each(buffered.slice(0, at));
        buffered = buffered.slice(at + 1);
      }
    });
  };
  lines(child.stdout, (line) => {
    /** @type {unknown} */
    const parsed = JSON.parse(line);
    const message = /** @type {Response} */ (parsed);
    waiting.get(message.id)?.(message);
  });
  // the server's own time of each call, from its log
  lines(child.stderr, (line) => {
    /** @type {unknown} */
    const parsed = line.startsWith('{') ? JSON.parse(line) : {};
    const said = /** @type {{ tool?: string; ms: number }} */ (parsed);
    if (said.tool) served.push(said.ms);
  });
  /** @param {object} message */
  const write = (message) =>
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  /**
   * One request, timed around the whole round trip.
   * @param {string} method
   * @param {object} params
   */
  const request = async (method, params) => {
    const start = performance.now();
    /** @type {Response} */
    const message = await new Promise((done) => {
      const id = nextId++;
      waiting.set(id, done);
      write({ id, method, params });
    });
    return { ms: performance.now() - start, message };
  };
  const ended = new Promise((done) => child.once('exit', done));
  return {
    /** The server's own process: its memory is read by it. */
    pid: child.pid,
    request,
    write,
    /** What the server logged of the last call, once its line is in. */
    servedLast: async () => {
      for (let i = 0; served.length === 0 && i < 50; i++) await pause(10);
      return served.shift();
    },
    stop: async () => {
      // a server writes to its state folder as it ends
      child.kill();
      await ended;
    },
  };
}

/** A server started here: what its caller holds. @typedef {ReturnType<typeof server>} Server */

/** @param {number} ms */
export const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * What a server started that outlives it, as the iOS runner does for a user, names the state folder: xcodebuild keeps a
 * session's results there, and writes them as it ends. Each is stopped and waited for, so the folder can go.
 * @param {string} state
 */
export async function endWhatOutlives(state) {
  const left = () =>
    spawnSync('pgrep', ['-f', state], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean);
  for (const pid of left()) {
    try {
      process.kill(Number(pid), 'SIGTERM');
    } catch {
      // ended by itself
    }
  }
  for (let i = 0; i < 600 && left().length; i++) await pause(100);
  if (left().length) console.error(`pid ${left().join(', ')} still writes in ${state}`);
}
