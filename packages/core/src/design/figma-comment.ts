import { DeviceError } from '@appdyno/protocol';
import { figmaCaller, jsonOf, noteFigmaAnswer } from './figma-call.js';

/** Figma takes a comment's words up to this many characters. */
const MOST_COMMENT = 5_000;

/**
 * A comment a person wrote, posted on their click to the file of a frame, pinned to one of its nodes at `offset` from the
 * node's top left: Figma's `client_meta` `{node_id, node_offset}`. It needs the token's `file_comments:write`. Sent once,
 * whatever Figma answers, and refused in words of its own; its id, where Figma gave one.
 */
export async function postFigmaComment(
  at: { fileKey: string; nodeId: string },
  message: string,
  offset: { x: number; y: number },
): Promise<{ id?: string }> {
  const words = message.trim();
  if (!words || words.length > MOST_COMMENT)
    throw new DeviceError(
      'INVALID_ARGUMENT',
      `a comment is 1 to ${MOST_COMMENT} characters; this is ${words.length}`,
    );
  const { fileKey: key, nodeId } = at;
  const [x, y] = [offset.x, offset.y].map((n) => (Number.isFinite(n) ? Math.max(0, n) : 0));
  const { call } = await figmaCaller(key, nodeId);
  const posted = await jsonOf(
    await call(
      `/v1/files/${key}/comments`,
      {},
      {
        message: words,
        client_meta: { node_id: nodeId, node_offset: { x, y } },
      },
    ),
  );
  noteFigmaAnswer(200, `comment posted on node ${nodeId}`);
  return typeof posted.id === 'string' ? { id: posted.id } : {};
}
