import { setTimeout as later } from 'node:timers/promises';
import {
  Client,
  StreamableHTTPClientTransport,
  type CallToolResult,
  type Transport,
} from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { CHECK_CLIENT } from '@appdyno/core';
import { DEFAULT_POLICY, DevicesOut, hiddenPref, redactLog, secretsOf } from '@appdyno/ops';

/** A first `npx` downloads the package before anything answers. */
const PROBE_MS = 60_000;
/** A screen's first read may start a helper on the device: longer than this, and a person is told so. */
const SCREEN_MS = 60_000;
const TAIL = 2_000;
/** As much of it as a person is shown. */
const SHOWN = 300;

/**
 * What keeps a device a person named from being read: `gone` from the list, `down` where it is listed and does not
 * answer, `notAllowed` by the entry, `pooled`, `inUse` by another session, or `blocked` till a person does what `need`
 * names. `why` and `fix` are a terminal's words for it; a window has its own, by the code.
 */
export type Kept = {
  by: 'gone' | 'down' | 'notAllowed' | 'pooled' | 'inUse' | 'blocked';
  why: string;
  fix?: string;
  need?: string;
};

/**
 * How far a screen is. `free`: a device that could be read, once a person asks for it. `none`: no device is, and why the
 * one a person named is not. `noTool`: the entry lists no tool for it, as with `--toolsets`. `refused`: with what the
 * server said.
 */
export type ScreenProbe =
  | { state: 'read'; device: string }
  | { state: 'free'; serial: string; device: string }
  | { state: 'none'; device?: string; kept?: Kept }
  | { state: 'noTool' }
  | { state: 'slow'; device: string }
  | { state: 'refused'; device?: string; tail: string };

/**
 * Whether a server answers as a client would find it. `missing`: no such command. `slow`: no answer in time. `ended`:
 * it stopped before it answered, with the end of what it said. `held`: another client has the server.
 */
export type Probe =
  | { ok: true; tools: number; screen?: ScreenProbe }
  | { ok: false; why: 'missing' | 'slow' | 'ended' | 'held'; tail?: string };

/** How far a try is: the server listed its tools, then the device whose screen it reads. */
export type ProbeStep = { tools: number; reading?: string };

export type ProbeOptions = {
  ms?: number;
  /** Given, a try goes on to the devices, and says each step as it comes. */
  onStep?: (step: ProbeStep) => void;
  /** The device whose screen to read, by its serial: a person asked for that one. Without it, nothing is done to any. */
  read?: string | undefined;
  /** The device a person last chose: named before another, and the one way a phone is. */
  near?: string | undefined;
  screenMs?: number;
};

/** The end of what a server said, for a person: without the stack of calls a crash ends in, as the reason is above it. */
export const lastWords = (tail: string) =>
  tail
    .split('\n')
    .filter((line) => line.trim() && !/^\s+at |^Node\.js v\d/.test(line))
    .join('\n')
    .trim()
    .slice(-SHOWN);

/** A refusal's words, from the first: it begins with its code and what is wrong. */
const textOf = (r: CallToolResult) =>
  r.content
    .flatMap((c) => (c.type === 'text' ? [c.text] : []))
    .join('\n')
    .slice(0, SHOWN);

type Listed = ReturnType<typeof DevicesOut.parse>['devices'][number];
/** What keeps a device from being read; nothing where it is free. An iPhone's state is `usb`: only `ready` says it is up. */
function keptBy({ blocked, ...d }: Listed): Kept | undefined {
  const waits = blocked && { need: blocked.need, fix: blocked.fix };
  if (d.ready === false)
    return {
      by: 'down',
      why: `its state is ${d.state}`,
      ...(blocked?.need !== 'not-connected' && waits),
    };
  if (!d.allowed) return { by: 'notAllowed', why: 'its entry does not allow it' };
  if (d.pool) return { by: 'pooled', why: "it is the pool's" };
  if (d.heldBy)
    return {
      by: 'inUse',
      why: 'another session holds it',
      fix: 'it is free when that session ends',
    };
  return waits && { by: 'blocked', why: blocked.title, ...waits };
}
const GONE: Kept = { by: 'gone', why: 'it is not connected' };

/** Names a device that nobody holds, by the server's own tools; reads its screen only where a person asked for that one. */
async function readScreen(
  client: Client,
  tools: readonly string[],
  { read, near }: ProbeOptions,
  onReading: (device: string) => void,
): Promise<ScreenProbe> {
  if (!tools.includes('list_devices') || !tools.includes('read_screen')) return { state: 'noTool' };
  const listed = await client.callTool({ name: 'list_devices', arguments: {} });
  if (listed.isError) return { state: 'refused', tail: textOf(listed) };
  const all = DevicesOut.safeParse(listed.structuredContent).data?.devices ?? [];
  const free = all.filter((d) => !keptBy(d));
  const one = read
    ? free.find((d) => d.serial === read)
    : (free.find((d) => d.serial === near) ?? free.find((d) => d.kind !== 'phone'));
  if (!one) {
    if (!read) return { state: 'none' };
    const named = all.find((d) => d.serial === read);
    const kept = named ? keptBy(named) : GONE;
    return { state: 'none', ...(named && { device: named.model ?? read }), ...(kept && { kept }) };
  }
  const { serial, model: device = serial } = one;
  if (!read) return { state: 'free', serial, device };
  onReading(device);
  const answer = await client.callTool({ name: 'read_screen', arguments: { device: serial } });
  return answer.isError
    ? { state: 'refused', device, tail: textOf(answer) }
    : { state: 'read', device };
}

/** Starts as a client, says who it is and asks for the list; then, where asked to, names or reads a device. */
async function listed(
  transport: Transport,
  heard: () => string,
  { ms = PROBE_MS, onStep, screenMs = SCREEN_MS, ...which }: ProbeOptions,
): Promise<Probe> {
  const client = new Client({ name: CHECK_CLIENT, version: '1' });
  const ended = new AbortController();
  /** What came in time, or `late` once the time has passed. */
  const within = <T>(time: number, asked: Promise<T>, late: () => T) =>
    Promise.race([asked, later(time, undefined, { signal: ended.signal }).then(late)]);
  const asked = async (): Promise<{ names: string[] } | (Probe & { ok: false })> => {
    try {
      await client.connect(transport);
      const { tools } = await client.listTools();
      return { names: tools.map((t) => t.name) };
    } catch (e) {
      if (e instanceof Error && 'code' in e && e.code === 'ENOENT')
        return { ok: false, why: 'missing' };
      const message = e instanceof Error ? e.message : String(e);
      if (/\b409\b/.test(message)) return { ok: false, why: 'held' };
      return { ok: false, why: 'ended', tail: heard() || message };
    }
  };
  try {
    const first = await within(ms, asked(), () => ({ ok: false, why: 'slow' }) as const);
    if (!('names' in first)) return first;
    const { names } = first;
    const tools = names.length;
    if (!onStep) return { ok: true, tools };
    onStep({ tools });
    let device = '';
    const reading = readScreen(client, names, which, (d) => {
      device = d;
      onStep({ tools, reading: d });
    }).catch((e: unknown): ScreenProbe => ({
      state: 'refused',
      ...(device && { device }),
      tail: heard() || (e instanceof Error ? e.message : String(e)),
    }));
    const screen = await within<ScreenProbe>(screenMs, reading, () => ({ state: 'slow', device }));
    return { ok: true, tools, screen };
  } finally {
    ended.abort();
    await client.close().catch(() => undefined);
  }
}

/** Hides in what a server said the secrets it was started with, which stand in the client's settings file, and any by its shape. */
function hiding({ APPDYNO_SECRETS_FILE: _, ...env }: Record<string, string>) {
  const named = Object.entries(env).filter(([k, v]) => v && hiddenPref(DEFAULT_POLICY, k, v));
  const policy = {
    ...DEFAULT_POLICY,
    secrets: secretsOf(
      env,
      named.map(([, v]) => v),
    ),
  };
  return (said: string) => redactLog(policy, said);
}

/** The command a client's entry runs, as that client would run it. */
export function probeCommand(
  o: { command: string; args: string[]; env: Record<string, string>; cwd?: string },
  how: ProbeOptions = {},
) {
  const transport = new StdioClientTransport({
    command: o.command,
    args: o.args,
    env: o.env,
    ...(o.cwd && { cwd: o.cwd }),
    stderr: 'pipe',
  });
  let said = '';
  transport.stderr?.on('data', (chunk: Buffer) => {
    said = (said + chunk.toString()).slice(-TAIL);
  });
  const hide = hiding(o.env);
  return listed(transport, () => hide(said.trim()), how);
}

/**
 * The server over HTTP, as a client on this Mac reaches it: what a tunnel would pass on. It calls no tool, as the first
 * client that calls one holds the server for minutes, and a person's own would find it taken.
 */
export function probeHttp(url: string, token: string, ms = PROBE_MS) {
  const headers = { authorization: `Bearer ${token}` };
  const transport = new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } });
  return listed(transport, () => '', { ms });
}
