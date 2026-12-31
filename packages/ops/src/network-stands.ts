import { callClient } from '@appdyno/core';
import type { Answers } from './answers.js';
import { WINDOW } from './context-options.js';
import { byNow, captures } from './network-capture.js';
import type { Session } from './session.js';
import { textOf, type ToolResult } from './tool.js';

/**
 * A call that may start a capture by the probe, which restarts its app to go into it: where it did, the answer comes
 * once the app stands, with its screen, as `launch_app` answers. An app takes some 3 s to show anything, and a read made
 * meanwhile found the home screen, as after a crash. What the app asks for as it starts is no action's: under `strict` a
 * request that fails then would refuse the start of a capture that runs. A person's window shows the screen itself, and a
 * flow sets its rules ahead of its `launch`: neither waits for it.
 */
export async function onceItStands(
  s: Session,
  { changing, afterChange }: Pick<Answers, 'changing' | 'afterChange'>,
  start: () => Promise<ToolResult>,
): Promise<ToolResult> {
  const before = captures.read(s.device.serial)?.since;
  const { result, was } = await changing(s, start);
  const now = captures.read(s.device.serial);
  const app = now?.via === 'probe' && now.since !== before ? now.handle?.app : undefined;
  if (typeof app !== 'string' || callClient() === WINDOW || byNow().startsWith('flow '))
    return result;
  const front = {
    met: (x: { foreground?: string | undefined }) => x.foreground === app,
    otherwise: `${app} is not in front yet`,
  };
  const screen = await afterChange(
    s,
    { ...was, started: true, apart: true },
    textOf(result.blocks),
    'diff',
    app,
    front,
  );
  return { ...screen, data: { ...screen.data, ...result.data } };
}
