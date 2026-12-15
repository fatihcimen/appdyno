import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  Client,
  InMemoryTransport,
  StreamableHTTPClientTransport,
  type ElicitResult,
} from '@modelcontextprotocol/client';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { must } from '@appdyno/core';
import { createServer, GOALS, type Prompts } from '@appdyno/mcp';
import { latestRuns, runKeys } from '@appdyno/perf';
import {
  DEFAULT_POLICY,
  opsFor,
  refusalText,
  strictOutput,
  ServerContext,
  textOf,
  ToolError,
  type Op,
  type OpFields,
  type OpName,
} from '@appdyno/ops';
import { FakeDevice } from './fake-device.js';

/** The operations, each held to its output schema: an answer must be what that says, no more and no less. */
export const checkedOps = (ctx: ServerContext): Record<string, Op> =>
  Object.fromEntries(
    Object.entries(opsFor(ctx)).map(([name, op]) => [
      name,
      {
        ...op,
        handler: async (args) => {
          const r = await op.handler(args);
          strictOutput(op).parse(r.data);
          return r;
        },
      },
    ]),
  );

/**
 * Calls operations as their tools do: through their input schema, with their text and data back. `on` runs each call,
 * as `onFakeTime` does on a faked clock.
 */
export const callerOf = (
  ctx: ServerContext,
  on: (work: Promise<OpResult>) => Promise<OpResult> = (work) => work,
) => {
  const ops = checkedOps(ctx);
  return async <N extends OpName>(name: N, args: Record<string, unknown> = {}) => {
    const op = must(ops[name], `the op ${name}`);
    const r = await on(op.handler(op.input.parse(args)));
    return { text: textOf(r.blocks), data: r.data as OpFields<N> };
  };
};

type OpResult = Awaited<ReturnType<Op['handler']>>;

/** What a client sees: the op's data, or with `error` its refusal's code. */
export type Answer<D = unknown> = { error: boolean; text: string; data: D & { code?: string } };

export type Call = <N extends OpName>(
  name: N,
  args?: Record<string, unknown>,
) => Promise<Answer<OpFields<N>>>;

/**
 * Calls an operation as a client sees it: through its input schema, a refusal as an answer, in the words an MCP client
 * reads, its code first and its hint last.
 */
export const opCaller =
  (ops: Record<string, Op>): Call =>
  async <N extends OpName>(
    name: N,
    args: Record<string, unknown> = {},
  ): Promise<Answer<OpFields<N>>> => {
    const op = must(ops[name], `the op ${name}`);
    try {
      const r = await op.handler(op.input.parse(args));
      return {
        error: false,
        text: textOf(r.blocks),
        data: r.data as OpFields<N> & { code?: string },
      };
    } catch (e) {
      if (!(e instanceof ToolError)) throw e;
      return {
        error: true,
        text: refusalText(e),
        data: { code: e.code } as OpFields<N> & { code?: string },
      };
    }
  };

/** One tool on a phone that answers `measures`: its answer, and what was kept of it, none if nothing was. */
export async function keptBy(
  tool: OpName,
  args: Record<string, unknown>,
  measures: Record<string, unknown>,
  device = new FakeDevice(),
): Promise<{
  lines: string[];
  data: Record<string, unknown>;
  kept: { kind: string; value: number; source: string }[];
}> {
  device.virtual = false;
  Object.defineProperty(device, 'measure', {
    value: { ...device.measure, ...measures },
  });
  const measurements = mkdtempSync(join(tmpdir(), 'appdyno-kept-'));
  const ctx = new ServerContext(
    DEFAULT_POLICY,
    [
      {
        list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
        handles: () => true,
        open: () => device,
      },
    ],
    { device: device.serial, app: 'dev.app', storage: { measurements, perf: measurements } },
  );
  const { text, data } = await callerOf(ctx)(tool, args);
  const [key] = await runKeys(measurements, { app: 'dev.app' });
  const run = key ? must((await latestRuns(measurements, key, 1))[0], 'the newest run') : [];
  return {
    lines: text.split('\n'),
    data,
    kept: run.map(({ kind, value, source }) => ({ kind, value, source })),
  };
}

/**
 * The goals a server with every tool lists, so its instructions are the ones a client of `appdyno mcp` reads. Their
 * steps are written in the hub, which no package under it imports: one asked for here is refused.
 */
const GOAL_PROMPTS: Prompts = {
  list: GOALS.map((name) => ({ name, title: name, description: name, arguments: [] })),
  get: (name) => Promise.reject(new Error(`${name}'s steps are not in a test's server`)),
};

/** The revisions the server serves: the newest of 2025's, and 2026-07-28, where no request goes back to a client. */
export const REVISIONS = ['2025-11-25', '2026-07-28'] as const;
export type Revision = (typeof REVISIONS)[number];

/**
 * A client of this context's server, in this process, on `revision`; with `answer`, one that shows the server's
 * questions to a person. No in-memory entry serves 2026-07-28: the HTTP one does, its fetch called here.
 */
export async function linkedClient(
  ctx: ServerContext,
  log: Parameters<typeof createServer>[1] = () => undefined,
  answer?: (question: string) => ElicitResult['action'],
  revision: Revision = '2025-11-25',
  /** How the Mac app asks where the client cannot, as a server a client started over stdio has it. */
  inApp?: Parameters<typeof createServer>[3],
) {
  const ops = checkedOps(ctx);
  const client = new Client(
    { name: 'test', version: '0' },
    {
      ...(answer && { capabilities: { elicitation: {} } }),
      ...(revision === '2026-07-28' && { versionNegotiation: { mode: { pin: revision } } }),
    },
  );
  if (answer)
    client.setRequestHandler('elicitation/create', (r) => ({ action: answer(r.params.message) }));
  if (revision === '2026-07-28') {
    const handler = createMcpHandler(() => createServer(ops, log, undefined, inApp, GOAL_PROMPTS));
    const fetch = (url: string | URL, init?: RequestInit) => handler.fetch(new Request(url, init));
    await client.connect(
      new StreamableHTTPClientTransport(new URL('http://in.process/mcp'), { fetch }),
    );
  } else {
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createServer(ops, log, undefined, inApp, GOAL_PROMPTS).connect(a);
    await client.connect(b);
  }
  return client;
}
