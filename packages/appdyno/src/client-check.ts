import type { Check } from '@appdyno/core';
import { CLIENTS, entryCommand, entryEnv, fileOf, outcomeFor, type Client } from '@appdyno/cli';
import { lastWords, probeCommand, type Probe, type ScreenProbe } from '@appdyno/mcp';

type Where = {
  home: string;
  env: Record<string, string | undefined>;
  /** The device to have read through each client's server. */
  serial?: string;
};

type Found = Omit<Check, 'name'>;

const ended = (tail = '') => {
  const said = lastWords(tail);
  return said ? `: ${said}` : '';
};

/** Why a server gave no list of tools. */
function noServer(probe: Probe & { ok: false }, command: string): Found {
  if (probe.why === 'missing') return { ok: false, detail: `no ${command} to run` };
  const detail =
    probe.why === 'slow'
      ? 'it gave no answer in 60 s'
      : `it stopped before it answered${ended(probe.tail)}`;
  return { ok: false, detail, fix: 'appdyno doctor' };
}

/** What came of the device: only one a person named is called, and only then is a screen not read a failure. */
function screenFound(screen: ScreenProbe | undefined, lists: string, serial = ''): Found {
  const started = `its server started and ${lists}`;
  const named = serial !== '';
  if (screen?.state === 'read')
    return {
      ok: true,
      detail: `its server started, ${lists} and read the screen of ${screen.device}`,
    };
  if (screen?.state === 'free')
    return {
      ok: true,
      detail: `${started}. No device was called: --serial ${screen.serial} has ${screen.device} read`,
    };
  if (screen?.state === 'noTool')
    return {
      ok: !named,
      detail: `${started}. None of them reads a screen`,
      ...(named && { fix: 'take --toolsets out of its entry, or add core to it' }),
    };
  if (screen?.state === 'none')
    return named
      ? {
          ok: false,
          detail: `${started}, and ${serial} is not free to read`,
          fix: 'appdyno devices lists what is connected; one another session holds is free when that session ends',
        }
      : { ok: true, detail: `${started}. No device is free to call` };
  const what = screen?.device ? `did not read the screen of ${screen.device}` : 'listed no devices';
  const why = screen?.state === 'refused' ? ended(screen.tail) : ' in 60 s';
  return { ok: false, detail: `${started}, and it ${what}${why}`, fix: 'appdyno doctor' };
}

/** One client's entry, run as that client runs it. */
async function tried(client: Client, had: unknown, { home, env, serial }: Where): Promise<Found> {
  const entry = entryCommand(had);
  if (!entry) return { ok: false, detail: 'its entry names no command', fix: 'appdyno install' };
  const its = entryEnv(client, entry, env);
  if (!its)
    return {
      ok: false,
      detail: `its entry runs ${entry.command} by name, which an app opened from the Dock cannot find`,
      fix: 'appdyno install writes its full path, then restart the client',
    };
  const probe = await probeCommand(
    { ...entry, env: its, cwd: home },
    { onStep: () => undefined, read: serial },
  );
  if (!probe.ok) return noServer(probe, entry.command);
  const lists = `lists ${String(probe.tools)} tool${probe.tools === 1 ? '' : 's'}`;
  return screenFound(probe.screen, lists, serial);
}

/** `install --check`: each client that has Appdyno, its own entry tried one after another, as one device takes one at a time. */
export async function checkClients(where: Where): Promise<Check[]> {
  const checks: Check[] = [];
  for (const client of CLIENTS) {
    const file = fileOf(client, where);
    if (!file) continue;
    const { did, had, why } = outcomeFor(client, file, { env: where.env });
    if (had !== undefined) checks.push({ name: client.name, ...(await tried(client, had, where)) });
    else if (did === 'refused')
      checks.push({
        name: client.name,
        ok: false,
        detail: `${file} could not be read: ${String(why)}`,
      });
  }
  if (checks.length > 0) return checks;
  const detail = 'no MCP client here has appdyno in its settings';
  return [{ name: 'clients', ok: false, detail, fix: 'appdyno install' }];
}
