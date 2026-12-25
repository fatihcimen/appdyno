import { ago } from '@appdyno/core';
import { clientRows, DOCK_PATH, entryCommand, type Client, type ClientRow } from '@appdyno/cli';
import {
  probeCommand,
  probeHttp,
  type Probe,
  type ProbeStep,
  type ScreenProbe,
} from '@appdyno/mcp';

/** The end of what a server said, which is where the reason is: all of it is for the client's own log. */
const TAIL_SHOWN = 300;

/** Each in English, as the hub's table has it, with what to do next: `words.test.ts` holds them to that table. */
export const TRIED = {
  notPutBack: ['Not undone: its settings file cannot be edited.', ''],
  listed: ['It started, and lists %@ tools.', 'Restart it, then ask it to list the devices.'],
  connected: ['It started, and lists %@ tools.', ''],
  missing: ['It could not find %@.', 'It looked in %@.'],
  noFile: [
    'It could not find %@.',
    'No file is at that path: Update writes the one this copy runs.',
  ],
  byName: [
    'Its entry runs %@ by name, and an app opened from the Dock cannot find it.',
    'Update writes its full path, then restart the client.',
  ],
  registry: [
    "npm's registry has no appdyno.",
    'npm config get registry names the registry npm asks, and the public one is https://registry.npmjs.org/. Or use the Mac app. Then add this client again.',
  ],
  slow: [
    'It gave no answer in 60 s.',
    "A first run downloads what it needs. Try again, then read the client's log and run Doctor in Help.",
  ],
  ended: ['It stopped before it answered.', 'Read what it said here, and run Doctor in Help.'],
  noServer: ['The server is not running.', 'Start it below, then test again.'],
  serves: [
    'The server answers on this Mac, and lists %@ tools.',
    'Now run a tunnel to it, and give the client the address.',
  ],
  held: [
    'Another client holds the server.',
    "It is free 10 minutes after that client's last call, or when the server stops.",
  ],
  // the steps beside the server's own
  entry: ['Appdyno is in its settings file.', ''],
  noEntry: ['Appdyno is not in its settings file.', 'Add it, then test again.'],
  starting: ['Starting the server…', ''],
  called: ['Last call %@', ''],
  noCall: ['It has not called a tool yet.', ''],
  findingDevice: ['Looking for a device to read…', ''],
  reading: ['Reading the screen of %@…', ''],
  read: ['It read the screen of %@.', ''],
  free: ['%@ is free. Its screen is not read yet.', ''],
  noDevice: [
    'No device is free to read. Start a simulator or an emulator, or choose your phone, then test again.',
    '',
  ],
  noTool: ['No screen read: its entry leaves out the tools that read one.', ''],
  notHere: ['No screen read: a call would take the server from your client.', ''],
  refused: [
    'It could not read the screen of %@.',
    'Read what it said here, and run Doctor in Help.',
  ],
  noList: ['It could not list the devices.', 'Read what it said here, and run Doctor in Help.'],
  slowRead: [
    'It did not read the screen of %@ in 60 s.',
    'The first read of a device can take minutes. Ask the client to read it, then test again.',
  ],
  slowList: ['It did not list the devices in 60 s.', 'Run Doctor in Help, then test again.'],
} as const;

/**
 * One step of a test. `open`: not done, and no failure of the client's; `going`: under way. `read`: the device whose screen
 * a person can have read next.
 */
type Step = {
  what: 'entry' | 'server' | 'call' | 'screen';
  state: 'ok' | 'failed' | 'open' | 'going';
  said: string;
  read?: string;
};
/** `fix`: Update, which writes the command whole, is what makes it work. */
type Found = { ok: boolean; said: string; next: string; tail?: string; fix?: boolean };
/** What a test found, its words those of the first step that failed, else the server's. */
export type Tried = Found & { steps: Step[]; going?: true };

const step = (what: Step['what'], state: Step['state'], key: keyof typeof TRIED, value = '') =>
  ({ what, state, said: TRIED[key][0].replace('%@', value) }) satisfies Step;

/** What a try of the server found, in a person's words. */
function serverWords(
  probe: Probe,
  o: { command?: string; connected: boolean; path?: string | undefined },
): Found {
  if (probe.ok) {
    const [said, next] = o.command ? TRIED[o.connected ? 'connected' : 'listed'] : TRIED.serves;
    return { ok: true, said: said.replace('%@', String(probe.tools)), next };
  }
  if (probe.why === 'missing') {
    // a command by name was looked for along the PATH, which is said; one by its path was not there
    const [said, next] = TRIED[o.command?.includes('/') ? 'noFile' : 'missing'];
    const looked = (o.path ?? '').split(':').filter(Boolean).join(', ');
    return {
      ok: false,
      said: said.replace('%@', o.command ?? ''),
      next: next.replace('%@', looked),
    };
  }
  if (probe.why === 'ended' && /\b(E404|404)\b/.test(probe.tail ?? '')) {
    const [said, next] = TRIED.registry;
    return { ok: false, said, next };
  }
  const [said, next] = TRIED[probe.why];
  const tail = probe.tail?.slice(-TAIL_SHOWN);
  return { ok: false, said, next, ...(tail && { tail }) };
}

/** What came of the screen: its step, and where it failed what to do. */
function screenWords(screen: ScreenProbe): { step: Step; failed?: Found } {
  if (screen.state === 'read') return { step: step('screen', 'ok', 'read', screen.device) };
  if (screen.state === 'free')
    return { step: { ...step('screen', 'open', 'free', screen.device), read: screen.serial } };
  if (screen.state === 'none' || screen.state === 'noTool')
    return { step: step('screen', 'open', screen.state === 'none' ? 'noDevice' : 'noTool') };
  const { state, device } = screen;
  const slow = state === 'slow';
  const key = device ? (slow ? 'slowRead' : 'refused') : slow ? 'slowList' : 'noList';
  const failed = step('screen', 'failed', key, device);
  const tail = screen.state === 'refused' ? screen.tail.slice(-TAIL_SHOWN) : '';
  return {
    step: failed,
    failed: { ok: false, said: failed.said, next: TRIED[key][1], ...(tail && { tail }) },
  };
}

const callStep = (row: ClientRow | undefined) =>
  row?.last
    ? step('call', 'ok', 'called', ago(row.last, Date.now()))
    : step('call', 'open', 'noCall');

/** A client in a browser: the server on this Mac answers it or not, and its own call is its own to make. */
export async function tryBrowser(
  name: string,
  rows: ClientRow[],
  http: { address?: string | undefined; token: () => string },
): Promise<Tried> {
  const [said, next] = TRIED.noServer;
  const server = http.address
    ? serverWords(await probeHttp(http.address, http.token()), { connected: false })
    : { ok: false, said, next };
  return {
    ...server,
    steps: [
      { what: 'server', state: server.ok ? 'ok' : 'failed', said: server.said },
      callStep(rows.find((r) => r.name === name)),
      ...(server.ok ? [step('screen', 'open', 'notHere')] : []),
    ],
  };
}

/** A client on this Mac: what its entry runs, tried as that client would run it, each step told as it is found. */
export async function tryEntry(
  client: Client,
  had: unknown,
  o: {
    home: string;
    env: Record<string, string | undefined>;
    rows: ReturnType<typeof clientRows>;
    read?: string | undefined;
    near?: string | undefined;
  },
  tell: (now: Tried) => void,
): Promise<Tried> {
  const entry = entryCommand(had);
  if (!entry) {
    const [said, next] = TRIED.noEntry;
    return { ok: false, said, next, steps: [step('entry', 'failed', 'noEntry')] };
  }
  const row = o.rows.find((r) => r.name === client.name);
  const [own, call] = [step('entry', 'ok', 'entry'), callStep(row)];
  const env = {
    ...(o.env as Record<string, string>),
    ...(client.dock && { PATH: DOCK_PATH }),
    ...entry.env,
  };
  const going = (server: Step, screen?: Step) => {
    tell({
      ok: true,
      said: server.said,
      next: '',
      going: true,
      steps: [own, server, call, ...(screen ? [screen] : [])],
    });
  };
  const failed = (found: Found): Tried => ({
    ...found,
    steps: [own, { what: 'server', state: 'failed', said: found.said }, call],
  });
  // the Dock's PATH holds no command of a person's: said as that, with what fixes it, and not tried
  if (client.dock && !entry.command.includes('/') && !entry.env?.PATH) {
    const [said, next] = TRIED.byName;
    return failed({ ok: false, said: said.replace('%@', entry.command), next, fix: true });
  }
  going(step('server', 'going', 'starting'));
  const listed = (tools: number) => step('server', 'ok', 'connected', String(tools));
  const onStep = ({ tools, reading }: ProbeStep) => {
    going(
      listed(tools),
      reading === undefined
        ? step('screen', 'going', 'findingDevice')
        : step('screen', 'going', 'reading', reading),
    );
  };
  const probe = await probeCommand(
    { ...entry, env, cwd: o.home },
    { onStep, read: o.read, near: o.near },
  );
  const server = serverWords(probe, {
    command: entry.command,
    connected: row?.state === 'connected',
    path: env.PATH,
  });
  if (!probe.ok) return failed(server);
  const screen = probe.screen && screenWords(probe.screen);
  return {
    ...(screen?.failed ?? server),
    steps: [own, listed(probe.tools), call, ...(screen ? [screen.step] : [])],
  };
}
