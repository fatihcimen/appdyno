import {
  Client,
  InMemoryTransport,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { DEFAULT_POLICY, opsFor, ServerContext, ToolError } from '@appdyno/ops';
import { describe, expect, it } from 'vitest';
import type { Prompts } from '../src/prompts.js';
import { createServer } from '../src/server.js';

const ops = opsFor(new ServerContext(DEFAULT_POLICY, []));

const PROMPTS: Prompts = {
  list: [
    {
      name: 'a_goal',
      title: 'A goal',
      description: 'what it is for',
      arguments: [
        { name: 'app', description: 'the app' },
        { name: 'flow', description: 'the file', required: true },
      ],
    },
  ],
  get: (name, args) =>
    args.app === 'gone'
      ? Promise.reject(new ToolError('no app gone', 'NOT_FOUND', 'list the apps'))
      : Promise.resolve(`${name} for ${args.app ?? 'the selected app'}`),
};

/** A client of a server with these prompts, or none, on each revision the server serves. */
async function clientOf(revision: '2025-11-25' | '2026-07-28', prompts?: Prompts) {
  const server = () => createServer(ops, () => undefined, undefined, undefined, prompts);
  if (revision === '2025-11-25') {
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server().connect(a);
    const client = new Client({ name: 'test', version: '0' });
    await client.connect(b);
    return client;
  }
  const handler = createMcpHandler(server);
  const client = new Client(
    { name: 'test', version: '0' },
    { versionNegotiation: { mode: { pin: revision } } },
  );
  const fetch = (url: string | URL, init?: RequestInit) => handler.fetch(new Request(url, init));
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://in.process/mcp'), { fetch }),
  );
  return client;
}

describe.each(['2025-11-25', '2026-07-28'] as const)('prompts on %s', (revision) => {
  it('lists what the server is handed, and fills one in with what it is asked', async () => {
    const client = await clientOf(revision, PROMPTS);
    expect(client.getServerCapabilities()?.prompts).toBeDefined();
    expect((await client.listPrompts()).prompts).toEqual(PROMPTS.list);
    const got = await client.getPrompt({ name: 'a_goal', arguments: { app: 'com.example' } });
    expect(got.messages).toEqual([
      { role: 'user', content: { type: 'text', text: 'a_goal for com.example' } },
    ]);
    expect((await client.getPrompt({ name: 'a_goal' })).messages[0]?.content).toMatchObject({
      text: 'a_goal for the selected app',
    });
  });

  it("refuses a prompt it has not, and says a refusal in a tool's words", async () => {
    const client = await clientOf(revision, PROMPTS);
    await expect(client.getPrompt({ name: 'none' })).rejects.toThrow(/no prompt none/);
    await expect(client.getPrompt({ name: 'a_goal', arguments: { app: 'gone' } })).rejects.toThrow(
      /NOT_FOUND: no app gone/,
    );
  });

  it('costs a client that never asks nothing: the tools are listed byte for byte as without', async () => {
    const [plain, prompted] = await Promise.all([clientOf(revision), clientOf(revision, PROMPTS)]);
    expect(plain.getServerCapabilities()?.prompts).toBeUndefined();
    const [a, b] = await Promise.all([plain.listTools(), prompted.listTools()]);
    expect(JSON.stringify(b.tools)).toBe(JSON.stringify(a.tools));
  });
});
