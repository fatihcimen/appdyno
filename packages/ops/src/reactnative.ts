import {
  barred,
  CdpSession,
  devToolsTargets,
  onEndpoint,
  onLine,
  pause,
  quoted,
  type DevToolsTarget,
} from '@appdyno/core';
import { z } from 'zod';
import type { ServerContext } from './context.js';
import { boundLines } from './diagnose.js';
import { redactLog } from './policy.js';
import { ReactNativeOut } from './schemas.js';
import { definePart, DESTRUCTIVE, reply, ToolError } from './tool.js';

const DEFAULT_METRO = 'localhost:8081';
const DEFAULT_LOG_MS = 3_000;
/** How long `logs` may listen: a call answers within 45 s of its start. */
const MAX_LOG_MS = 40_000;
const MAX_LINES = 500;
/** How long the dev menu is looked for once asked: the app opens it on its own main thread. */
const MENU_MS = 3_000;
/** The dev menu's own title on both platforms, in React Native's iOS sheet and its Android strings. */
const MENU_TITLE = 'React Native Dev Menu';

/**
 * What the d key in Metro's own terminal does: one message on its `/message` socket, which Metro hands to every app
 * connected to it. Metro takes it from a socket of this Mac with no Origin, and a debug build alone opens the menu.
 */
const askMenu = (metro: string) =>
  new Promise<void>((done, fail) => {
    const ws = new WebSocket(`ws://${metro}/message`);
    const timer = setTimeout(() => {
      ws.close();
      fail(new Error('no answer in 5 s'));
    }, 5_000);
    // the message goes out before the close that follows it: Metro's answer to the close is not waited for
    ws.addEventListener('open', () => {
      clearTimeout(timer);
      ws.send(JSON.stringify({ version: 2, method: 'devMenu' }));
      ws.close();
      done();
    });
    ws.addEventListener('error', () => {
      clearTimeout(timer);
      fail(new Error('the connection failed'));
    });
  });

type Console = {
  type?: string;
  args?: { type?: string; value?: unknown; description?: string }[];
};

const shown = (a: { value?: unknown; description?: string; type?: string }) =>
  typeof a.value === 'string'
    ? a.value
    : a.value !== undefined
      ? JSON.stringify(a.value)
      : (a.description ?? a.type ?? '');

/** Metro on this Mac, and the Hermes runtime it fronts over the DevTools protocol. Needs no device. */
export function reactNativeOps(ctx: ServerContext) {
  const targetsAt = (base: string) =>
    devToolsTargets(base).catch((e: unknown) => {
      throw new ToolError(
        `no Metro answers at ${base}: ${e instanceof Error ? e.message : String(e)}. Start it (npx react-native start), or give metro`,
        'NOT_FOUND',
      );
    });

  const one = async (base: string, wanted: string | undefined) => {
    const all = (await targetsAt(base)).filter(
      (t): t is DevToolsTarget & { webSocketDebuggerUrl: string } => !!t.webSocketDebuggerUrl,
    );
    const hit = wanted ? all.find((t) => t.id === wanted) : all.at(-1);
    if (!hit)
      throw new ToolError(
        wanted
          ? `no target ${wanted} at ${base}`
          : `no app is connected to the Metro at ${base}: open the app with Hermes on`,
        'NOT_FOUND',
        wanted ? 'inspect_app rn_targets lists them' : undefined,
      );
    if (!onEndpoint(base, hit.webSocketDebuggerUrl))
      throw new ToolError(
        `the Metro at ${base} named ${hit.webSocketDebuggerUrl} for ${hit.id}, which is not on it: it was not opened`,
        'POLICY_DENIED',
      );
    return hit;
  };

  // the socket is opened where the list was read, as the dev menu's is: a name Metro gives, as `localhost`, may lead to
  // another process that holds the same port on ::1 alone. Metro opens a debugger's socket to a page of this Mac's
  // alone, by its Origin: `localhost` whatever `metro` spells
  const runtime = (base: string, t: DevToolsTarget & { webSocketDebuggerUrl: string }) => {
    const at = new URL(t.webSocketDebuggerUrl);
    at.host = new URL(base).host;
    return CdpSession.open(at.href, `http://localhost:${at.port}`).catch((e: unknown) => {
      throw new ToolError(
        `the Metro at ${base} did not open the runtime of ${t.id}: ${e instanceof Error ? e.message : String(e)}`,
        'AGENT_UNAVAILABLE',
        "Metro's own terminal says why; inspect_app rn_targets lists the apps connected to it now",
      );
    });
  };

  return [
    definePart({
      name: 'react_native',
      input: z
        .object({
          action: z.enum(['targets', 'logs', 'reload', 'dev_menu']),
          metro: z
            .string()
            .regex(
              /^(localhost|127\.0\.0\.1|\[::1\]):\d{1,5}$/,
              'Metro on this Mac: localhost:port',
            )
            .default(DEFAULT_METRO),
          target: z.string().max(200).optional(),
          ms: z.number().int().min(100).max(MAX_LOG_MS).default(DEFAULT_LOG_MS),
        })
        .strict(),
      output: ReactNativeOut,
      annotations: DESTRUCTIVE,
      run: async ({ action, metro, target, ms }) => {
        const base = `http://${metro}`;
        if (action === 'targets') {
          const list = await targetsAt(base);
          const t =
            list
              .map((x) => `${x.id} ${quoted(x.title ?? '')} ${onLine(x.description ?? '')}`.trim())
              .join('\n') || `no app is connected to the Metro at ${base}`;
          return reply(t, {
            done: t,
            targets: list.map((x) => ({ id: x.id, ...(x.title && { title: x.title }) })),
          });
        }
        if (action === 'dev_menu') {
          // the device in use is asked by its own way, which reaches it alone; else Metro, which reaches every app on it
          const s = await ctx.session().catch(() => undefined);
          const by = s?.device.devMenu ? await s.device.devMenu() : undefined;
          if (!by)
            await askMenu(metro).catch((e: unknown) => {
              throw new ToolError(
                `no Metro answers at ${base}: ${e instanceof Error ? e.message : String(e)}. Start it (npx react-native start), or give metro`,
                'NOT_FOUND',
              );
            });
          const asked = `the React Native dev menu was asked for ${by ? `by ${by}` : `through the Metro at ${base}, in every app connected to it`}`;
          const end = Date.now() + MENU_MS;
          let shown = false;
          while (s && !shown && Date.now() < end) {
            const screen = await s.read().catch(() => undefined);
            shown = !!screen?.elements.some((e) =>
              [e.label, e.text].some((w) => w?.includes(MENU_TITLE)),
            );
            if (!shown) await pause(200);
          }
          const t = !s
            ? asked
            : shown
              ? `${asked}, and it is on the screen`
              : `${asked}, and it did not appear on the screen: the app in front may be no debug React Native build${by ? '' : ', or not connected to this Metro'}`;
          return reply(t, { done: t, ...(s && { shown }) });
        }
        if (action === 'reload') {
          // Metro's own route reloads every app connected to it, so a target named goes by its runtime; a server without
          // the route has the runtime's too
          const r = target
            ? undefined
            : await fetch(`${base}/reload`, {
                method: 'POST',
                redirect: 'manual',
                signal: AbortSignal.timeout(5_000),
              }).catch(() => undefined);
          if (r?.ok) {
            const done = `reloaded every app connected to the Metro at ${base}`;
            return reply(done, { done });
          }
          const t = await one(base, target);
          const session = await runtime(base, t);
          try {
            await session.send('Page.reload');
          } finally {
            session.close();
          }
          return reply(`reloaded ${t.id}`, { done: `reloaded ${t.id}` });
        }
        const t = await one(base, target);
        const session = await runtime(base, t);
        const lines: string[] = [];
        try {
          session.on('Runtime.consoleAPICalled', (p) => {
            const c = p as Console;
            lines.push(`${c.type ?? 'log'}: ${(c.args ?? []).map(shown).join(' ')}`);
          });
          // the runtime replays what it kept from before anyone listened
          await session.send('Runtime.enable');
          await pause(ms);
        } finally {
          session.close();
        }
        const { kept, dropped } = boundLines(lines, MAX_LINES);
        const out = kept.map((l) => redactLog(ctx.policy, l));
        const head = `${out.length} console lines of ${t.id} in ${ms} ms${dropped ? ` (${dropped} older left out)` : ''}`;
        return reply([head, ...out.map(barred)].join('\n'), {
          done: head,
          lines: out.length,
          dropped,
        });
      },
    }),
  ];
}
