import { ProtocolError, ProtocolErrorCode, type McpServer } from '@modelcontextprotocol/server';
import { refusalText, ToolError } from '@appdyno/ops';

/** Prompts a server lists and fills in: each by its name, with arguments that are strings, each of which may be left out where it is not `required`. */
export type Prompts = {
  list: {
    name: string;
    title: string;
    description: string;
    arguments: { name: string; description: string; required?: boolean }[];
  }[];
  get(name: string, args: Record<string, string>): Promise<string>;
};

/**
 * The `prompts` capability over `prompts`. A prompt is in no `tools/list`, so a client that never asks for one pays
 * nothing for it; a refusal is the error of the request, in the words a tool's would have.
 */
export function servePrompts(server: McpServer, prompts: Prompts) {
  server.server.registerCapabilities({ prompts: {} });
  server.server.setRequestHandler('prompts/list', () => ({ prompts: prompts.list }));
  server.server.setRequestHandler('prompts/get', async ({ params }) => {
    const prompt = prompts.list.find((p) => p.name === params.name);
    if (!prompt)
      throw new ProtocolError(ProtocolErrorCode.InvalidParams, `no prompt ${params.name}`);
    const text = await prompts.get(params.name, params.arguments ?? {}).catch((e: unknown) => {
      if (e instanceof ToolError)
        throw new ProtocolError(ProtocolErrorCode.InvalidParams, refusalText(e));
      throw e;
    });
    return {
      description: prompt.description,
      messages: [{ role: 'user' as const, content: { type: 'text' as const, text } }],
    };
  });
}
