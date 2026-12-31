import { onLine } from '@appdyno/core';
import { z } from 'zod';
import type { Answers } from './answers.js';
import type { ServerContext } from './context.js';
import { DoneOut } from './schemas.js';
import { ACT, definePart, reply, ToolError } from './tool.js';

/** What the clipboard holds, or the words put on it. */
export function clipboardOp(ctx: ServerContext, { clean }: Answers) {
  return definePart({
    name: 'clipboard',
    input: z.object({ text: z.string().min(1).max(2_000).optional() }).strict(),
    output: DoneOut,
    annotations: ACT,
    run: async ({ text: value }) => {
      const s = await ctx.session();
      if (value === undefined) {
        const now = await s.device.getClipboard();
        const shown = now === undefined ? 'the clipboard is empty' : onLine(clean(now));
        return reply(shown, { done: shown });
      }
      if (ctx.policy.secrets.some((x) => x && value.includes(x)))
        throw new ToolError('a secret is never put on the clipboard', 'POLICY_DENIED');
      await s.device.setClipboard(value);
      const done = `on the clipboard (${Array.from(value).length} characters)`;
      return reply(done, { done });
    },
  });
}
