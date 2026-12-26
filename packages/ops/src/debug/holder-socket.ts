import { once } from 'node:events';
import { connect, createServer, type Socket } from 'node:net';
import { DeviceError, ERROR_CODES } from '@appdyno/protocol';
import { z } from 'zod';
import { ToolError } from '../tool.js';
import { Ask, Told } from './work.js';

/** An answer over the socket: what was told, or the refusal as the debugger's own process met it. */
const Answer = z.union([
  z.object({ told: Told }),
  z.object({
    refused: z.object({
      code: z.enum(ERROR_CODES),
      message: z.string(),
      hint: z.string().optional(),
    }),
  }),
]);
type Answer = z.infer<typeof Answer>;

/** All that comes until the other side has said its last word. */
async function whole(socket: Socket) {
  let said = '';
  socket.setEncoding('utf8').on('data', (part: string) => (said += part));
  await once(socket, 'end');
  return said;
}

/** Asks the process that holds a debugger: one ask to a connection, each a JSON text and the end. */
export async function askHolder(path: string, ask: Ask): Promise<Told> {
  const answer = await new Promise<Answer>((resolve, reject) => {
    const socket = connect(path);
    socket.once('error', reject);
    // the end of the ask alone: the answer still comes
    socket.end(JSON.stringify(ask));
    whole(socket)
      .then((said) => Answer.parse(JSON.parse(said)))
      .then(resolve, reject);
  }).catch(() => {
    throw new DeviceError(
      'CANCELLED',
      'the process that held the debugger has ended',
      'it let the app go: debug_app break puts a debugger on it anew',
    );
  });
  if ('told' in answer) return answer.told;
  const { code, message, hint } = answer.refused;
  throw new DeviceError(code, message, hint);
}

const refusalOf = (e: unknown): Answer => {
  const { message } = e as Error;
  const known = e instanceof DeviceError || e instanceof ToolError ? e : undefined;
  return {
    refused: {
      code: known?.code ?? 'INTERNAL',
      message,
      ...(known?.hint && { hint: known.hint }),
    },
  };
};

/** Listens at `path` for what `answer` answers. */
export async function listenAt(path: string, answer: (ask: Ask) => Promise<Told>) {
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    // a command ended while it waited: nobody reads the answer
    socket.on('error', () => socket.destroy());
    void whole(socket)
      .then((said) => answer(Ask.parse(JSON.parse(said))))
      .then((told): Answer => ({ told }), refusalOf)
      .then((a) => socket.end(JSON.stringify(a)));
  });
  server.listen(path);
  await once(server, 'listening');
  return server;
}
