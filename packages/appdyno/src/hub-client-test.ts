import { ago, type Need } from '@appdyno/core';
import { REFUSAL_WORDS } from '@appdyno/hub';
import { clientRows, entryCommand, entryEnv, type Client, type ClientRow } from '@appdyno/cli';
import {
  lastWords,
  probeCommand,
  probeHttp,
  type Probe,
  type ProbeStep,
  type ScreenProbe,
} from '@appdyno/mcp';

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
    "A first run downloads what it needs. Try again, then read the client's log and check the connection in Help.",
  ],
  ended: [
    'It stopped before it answered.',
    'Read what it said here, and check the connection in Help.',
  ],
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
  // why the device a person named was not read, by what keeps it
  gone: [
    'The screen was not read: the device is not connected.',
    'Connect it, or start it, then read its screen.',
  ],
  down: [
    'The screen of %@ was not read: the device does not answer.',
    'Plug it in again, or start it again, then read its screen.',
  ],
  notAllowed: [
    'The screen of %@ was not read: its entry does not allow the device.',
    'The entry in its settings file names the devices it may use. Add this one, then test again.',
  ],
  pooled: [
    'The screen of %@ was not read: the device belongs to the pool.',
    'Choose another device, then test again.',
  ],
  inUse: [
    'The screen of %@ was not read: another session uses the device.',
    'It is free when that session ends. Then read its screen.',
  ],
  blocked: [
    'The screen of %@ was not read: the device is not ready.',
    'Open its window to see what it needs, then read its screen.',
  ],
  locked: [
    'The screen of %@ was not read: the device is locked.',
    'Unlock it, then read its screen.',
  ],
  notTrusted: [
    'The screen of %@ was not read: the device does not trust this Mac.',
    'Unlock it and tap Trust, or accept the USB debugging prompt.',
  ],
  noDeveloper: [
    'The screen of %@ was not read: Developer Mode is off.',
    'Turn it on in Settings, Privacy & Security, Developer Mode.',
  ],
  oldOs: ['The screen of %@ was not read: its OS is too old.', 'Update the device.'],
  noToolRead: [
    'The screen was not read: its entry leaves out the tools that read one.',
    'Add the core tools to its entry, then test again.',
  ],
  notHere: ['No screen read: a call would take the server from your client.', ''],
  refused: [
    'It could not read the screen of %@.',
    'Read what it said here, and check the connection in Help.',
  ],
  noList: [
    'It could not list the devices.',
    'Read what it said here, and check the connection in Help.',
  ],
  slowRead: [
    'It did not read the screen of %@ in 60 s.',
    'The first read of a device can take minutes. Ask the client to read it, then test again.',
  ],
  slowList: [
    'It did not list the devices in 60 s.',
    'Check the connection in Help, then test again.',
  ],
} as const;

/** What a device needs of a person first, where it has words of its own. */
const NEEDED: Record<string, keyof typeof TRIED> = {
  locked: 'locked',
  'not-trusted': 'notTrusted',
  'developer-mode-off': 'noDeveloper',
  'os-too-old': 'oldOs',
  'not-connected': 'down',
} satisfies Partial<Record<Need, keyof typeof TRIED>>;

/**
 * One step of a test. `open`: not done, and no failure of the client's; `going`: under way. `read`: the device whose screen
 * a person can have read next, or once more where it was not.
 */
type Step = {
  what: 'entry' | 'server' | 'call' | 'screen';
  state: 'ok' | 'failed' | 'open' | 'going';
  said: string;
  read?: string;
};
/**
 * `fix`: Update, which writes the command whole, is what makes it work. `why`: what `tail` says, in a person's words: the
 * tail is then only its details.
 */
type Found = {
  ok: boolean;
  said: string;
  next: string;
  why?: string;
  tail?: string;
  fix?: boolean;
};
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
  const tail = lastWords(probe.tail ?? '');
  return { ok: false, said, next, ...(tail && { tail }) };
}

/** What came of a screen that was not read, or only looked for: no failure where nobody asked for one. */
function unread(screen: ScreenProbe, asked: boolean): [keyof typeof TRIED, device?: string] {
  if (screen.state === 'noTool') return [asked ? 'noToolRead' : 'noTool'];
  if (screen.state === 'none') {
    const { kept } = screen;
    return [NEEDED[kept?.need ?? ''] ?? kept?.by ?? 'noDevice', screen.device];
  }
  const slow = screen.state === 'slow';
  if (!screen.device) return [slow ? 'slowList' : 'noList'];
  return [slow ? 'slowRead' : 'refused', screen.device];
}

/** Why a tool refused, by the code its words begin with; none where they begin with no code. */
const refusal = (words: string) =>
  (REFUSAL_WORDS as Record<string, string | undefined>)[/^([A-Z_]+): /.exec(words)?.[1] ?? ''];

/**
 * What came of the screen: its step, and where it failed what to do. `read` is the device a person asked for: its screen
 * not read is what the test found then, whatever kept it, and it can be asked for again from there.
 */
function screenWords(
  screen: ScreenProbe,
  read: string | undefined,
): { step: Step; failed?: Found } {
  if (screen.state === 'read') return { step: step('screen', 'ok', 'read', screen.device) };
  if (screen.state === 'free')
    return { step: { ...step('screen', 'open', 'free', screen.device), read: screen.serial } };
  const [key, device] = unread(screen, read !== undefined);
  if (read === undefined && (screen.state === 'none' || screen.state === 'noTool'))
    return { step: step('screen', 'open', key) };
  const failed = { ...step('screen', 'failed', key, device), ...(read && { read }) };
  const words = screen.state === 'refused' ? screen.tail : '';
  const why = refusal(words);
  const tail = lastWords(words);
  // with why said in words there is nothing of the tool's to read first
  const next = why ? TRIED.slowList[1] : TRIED[key][1];
  return {
    step: failed,
    failed: { ok: false, said: failed.said, next, ...(why && { why }), ...(tail && { tail }) },
  };
}

/** What a tool refuses a read by that the device's own row says already. */
const DEVICES_OWN = /^(DEVICE_LOCKED|DEVICE_CLAIMED|DEVICE_GONE|SCREEN_OFF): /;

/** Whether the client read it; nothing where what kept it is the device's own, or another's who has it. */
function readBy(screen: ScreenProbe) {
  if (screen.state === 'read') return true;
  const isClients =
    screen.state === 'none'
      ? screen.kept?.by === 'notAllowed'
      : screen.state === 'slow'
        ? screen.device !== ''
        : screen.state === 'refused' && !!screen.device && !DEVICES_OWN.test(screen.tail);
  return isClients ? false : undefined;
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
    /** What came of the device a person asked to have read, where that is the client's own doing. */
    onRead?: ((serial: string, isRead: boolean) => void) | undefined;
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
  const env = entryEnv(client, entry, o.env);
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
  if (!env) {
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
  const came = probe.screen && readBy(probe.screen);
  if (o.read !== undefined && came !== undefined) o.onRead?.(o.read, came);
  const screen = probe.screen && screenWords(probe.screen, o.read);
  return {
    ...(screen?.failed ?? server),
    steps: [own, listed(probe.tools), call, ...(screen ? [screen.step] : [])],
  };
}
