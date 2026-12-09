import { existsSync } from 'node:fs';
import {
  ago,
  clientCalls,
  forgetClientCall,
  NEEDS,
  needShown,
  usbPhones,
  type Check,
  type DeviceProvider,
  type Need,
} from '@appdyno/core';
import {
  apply,
  BROWSER_CLIENTS,
  changedLines,
  changes,
  clientRows,
  CLIENTS,
  DOCK_PATH,
  entryCommand,
  fileOf,
  outcomeFor,
  type Stdio,
} from '@appdyno/cli';
import { Adb, ownSwitches, PLATFORM_TOOLS } from '@appdyno/driver-android';
import { keptTeam, xcodeTeams, type XcodeTeam } from '@appdyno/driver-apple';
import { probeCommand, probeHttp, type Probe } from '@appdyno/mcp';
import type { Policy } from '@appdyno/ops';
import { runKeys } from '@appdyno/perf';
import { runPageOf, type HubServices } from '@appdyno/hub';
import { guideFor, listedPhones, runnerChecks } from './hub-connect.js';
import { HubHttp, httpToken, renewHttpToken } from './hub-http.js';
import { HubRuns } from './hub-run.js';
import { allowFlags } from './serve.js';

/** Doctor's command for adb, which Help says as the place in the app that gets it, its terms shown first. */
const ADB_COMMAND = /^appdyno tools install adb --accept-license, or /;

/** A need's fix as doctor says it, by the words a window says it in. */
const NEED_FIXES = new Map(
  (Object.keys(NEEDS) as Need[]).map((need): [string, string] => [
    NEEDS[need].fix,
    needShown(need).fix,
  ]),
);

/** A doctor's finding as Help says it: what it says to do names no command's flag where the app does it. */
export const doctorSaid = (c: Check): Check => {
  if (!c.fix) return c;
  const fix =
    NEED_FIXES.get(c.fix) ?? c.fix.replace(ADB_COMMAND, 'Get adb in Connect a Phone, or ');
  return fix === c.fix ? c : { ...c, fix };
};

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
} as const;

/** `fix`: Update, which writes the command whole, is what makes it work. */
type Tried = { ok: boolean; said: string; next: string; tail?: string; fix?: boolean };

/** What a try found, in a person's words. */
function triedWords(
  probe: Probe,
  o: { command?: string; connected: boolean; path?: string | undefined },
): Tried {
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

export type ServicesOptions = {
  /** Given, as `install` is: nothing but the caller can point this at a real home. */
  home: string;
  env: Record<string, string | undefined>;
  /** What a client runs, where it is not the npm package. */
  server?: Stdio;
  /** `appdyno mcp`, as this copy is run. */
  mcpCommand: string[];
  /** The hub's own devices and apps, by flag or variable, which the server it starts for a tunnel keeps to. */
  policy: Policy;
  doctor(): Promise<Check[]>;
  /** What `update --check` says, for a hub that is not the app's: the app's own process looks for itself. */
  lookForUpdate?(): Promise<string>;
  /** This copy of appdyno, for what a person runs from the window. */
  self?: string[];
  /** Who to ask of phones; none, for what has no phones to speak of. */
  providers?: DeviceProvider[];
  /** Which devices this hub may drive: one its allow list leaves out is asked nothing. */
  allowed?: (serial: string) => boolean;
  /** Where kept runs are, for the apps they were made of. */
  measurements?: string;
  /** The pool as Tools shows it: `pool status`, with what this Mac can copy and what runs. */
  pool?(): Promise<unknown>;
  /** Settled once `env` holds the PATH a person's commands are found by: each ask waits for it, the window does not. */
  ready?: Promise<unknown>;
};

/** How often the pool is told to a window that shows it: other processes boot, hold and wait for its devices. */
const POOL_MS = 2_000;

type Message = Record<string, unknown>;
type Say = (said: Message) => void;
/** How a change is taken back: only the one entry, by the same edit, as a client may have written its file since. */
type Undo = { back?: Record<string, unknown> };

/** Where the clients' files are, and what a client runs. */
type Where = Pick<ServicesOptions, 'home' | 'env' | 'server'>;

const clientNamed = (m: Message) => CLIENTS.find((c) => c.name === m.client);

/** A person's word on a client, read fresh: a client may have written its file since the preview. */
function planned(where: Where, m: Message, asked: Parameters<typeof outcomeFor>[2]) {
  const client = clientNamed(m);
  const file = client && fileOf(client, where);
  return client && file ? outcomeFor(client, file, { ...where, ...asked }) : undefined;
}

async function tryClient(
  o: ServicesOptions,
  where: Where,
  http: HubHttp,
  m: Message,
): Promise<Tried> {
  const name = String(m.client);
  if (BROWSER_CLIENTS.some((c) => c.name === name)) {
    if (!http.address) {
      const [said, next] = TRIED.noServer;
      return { ok: false, said, next };
    }
    return triedWords(await probeHttp(http.address, httpToken()), { connected: false });
  }
  const client = clientNamed(m);
  const entry = entryCommand(planned(where, m, {})?.had);
  if (!client || !entry) {
    const [said, next] = TRIED.missing;
    return { ok: false, said: said.replace('%@', name), next };
  }
  const env = {
    ...(o.env as Record<string, string>),
    ...(client.dock && { PATH: DOCK_PATH }),
    ...entry.env,
  };
  // the Dock's PATH holds no command of a person's: said as that, with what fixes it, and not tried
  if (client.dock && !entry.command.includes('/') && !entry.env?.PATH) {
    const [said, next] = TRIED.byName;
    return { ok: false, said: said.replace('%@', entry.command), next, fix: true };
  }
  const row = clientRows(where).find((r) => r.name === name);
  return triedWords(await probeCommand({ ...entry, env, cwd: o.home }), {
    command: entry.command,
    connected: row?.state === 'connected',
    path: env.PATH,
  });
}

/** The phone in a person's hand, and how far along they are, as the Connect place shows it. */
async function connectPlace(
  o: ServicesOptions,
  where: Where,
  known: Check[],
  fromApp: boolean,
  teams: () => Promise<XcodeTeam[] | undefined>,
) {
  const adb = new Adb();
  const phones = await listedPhones(o.providers ?? [], (s) => ownSwitches(adb, s), o.allowed);
  const has = (tool: string) => !known.some((c) => c.name === tool && !c.ok);
  const rows = clientRows(where);
  const guide = guideFor(o.providers ?? [], { usb: await usbPhones(), phones, has });
  // the teams that could sign an iPhone's runner, by their ids, and the one chosen
  const kept = keptTeam.read()?.team;
  const signing =
    guide.maker === 'apple' ? { teams: (await teams()) ?? [], ...(kept && { team: kept }) } : {};
  return {
    ...guide,
    ...signing,
    ...(guide.need && { needWords: needShown(guide.need) }),
    fromApp,
    terms: PLATFORM_TOOLS.terms,
    runner: runnerChecks(known),
    client: rows.some((r) => r.state === 'connected' || r.state === 'added'),
    prompt: clientCalls().length > 0,
  };
}

/** What the hub's AI Clients and Help ask of this Mac, from `install`'s own code. */
export function hubServices(o: ServicesOptions): HubServices {
  const where: Where = { home: o.home, env: o.env, ...(o.server && { server: o.server }) };
  const http = new HubHttp([...o.mcpCommand, ...allowFlags(o.policy)]);
  const runs = new HubRuns(o.self ?? o.mcpCommand.slice(0, -1), o.env, o.home);
  /** What `doctor` found, kept: it is slow, and a tool comes or goes only by what a person ran. */
  let checks: Promise<Check[]> | undefined;
  const found = (fresh: boolean) => {
    if (fresh || !checks) checks = o.doctor().catch(() => []);
    return checks;
  };
  let looking = false;
  /** Only an app has a command to put on the PATH. */
  const fromApp = o.env.APPDYNO_HELPERS !== undefined;
  const undos = new Map<string, Undo>();
  const notes = [...CLIENTS, ...BROWSER_CLIENTS].flatMap((c) =>
    Object.entries(c.notes ?? {}).map(([kind, said]) => ({
      client: c.name,
      ...(c.tr && { clientTr: c.tr }),
      kind,
      ...said,
    })),
  );

  const status = () => ({
    rows: clientRows(where).map((r) => ({
      ...r,
      undo: undos.has(r.name),
      ...(r.last && { lastSaid: ago(r.last, Date.now()) }),
    })),
    browser: BROWSER_CLIENTS.map((c) => c.name),
    server: http.state,
    notes,
  });

  /** Xcode's teams, read again as doctor's checks are: they change only by what a person did in Xcode. */
  let teams: Promise<XcodeTeam[] | undefined> | undefined;
  const look = async (fresh: boolean) => {
    if (fresh) teams = undefined;
    return connectPlace(o, where, await found(fresh), fromApp, () => (teams ??= xcodeTeams()));
  };

  /** The pool, told while a window watches it, one read at a time: a read that fails is told at the next. */
  let watching: ReturnType<typeof setInterval> | undefined;
  let reading = false;
  const tellPool = async (say: Say) => {
    if (reading || !o.pool) return;
    reading = true;
    await o
      .pool()
      .then(
        (pool) => say({ pool }),
        () => undefined,
      )
      .finally(() => {
        reading = false;
      });
  };

  const acts: Record<string, (m: Message, say: Say) => Promise<unknown> | undefined> = {
    list: (_, say) => {
      say(status());
    },
    connect: async (m, say) => {
      if (looking) return;
      looking = true;
      await look(m.fresh === true)
        .then((connect) => say({ connect }))
        .finally(() => {
          looking = false;
        });
    },
    run: (m, say) => {
      if (m.stop === true) runs.stop(String(m.name));
      else
        runs.start(String(m.name), m, (said) => {
          // a tool that just came changes what a person is asked
          if (typeof (said.run as Message | undefined)?.code === 'number') checks = undefined;
          say(said);
        });
      return undefined;
    },
    pool: async (m, say) => {
      clearInterval(watching);
      watching = undefined;
      if (m.watch !== true) return;
      watching = setInterval(() => void tellPool(say), POOL_MS);
      await tellPool(say);
    },
    runPage: (m, say) => {
      say({ runPage: runPageOf(String(m.folder)) });
    },
    apps: async (_, say) => {
      const kept = o.measurements ? await runKeys(o.measurements).catch(() => []) : [];
      say({ apps: [...new Set(kept.map((k) => k.app))], fromApp });
    },
    preview: (m, say) => {
      const plan = planned(where, m, { remove: m.remove === true });
      if (!plan) return;
      say({
        preview: {
          client: plan.client.name,
          remove: m.remove === true,
          file: plan.file,
          did: plan.did,
          backup: existsSync(plan.file),
          lines: changedLines(plan.before, plan.after),
          ...(plan.why && { why: plan.why }),
        },
      });
    },
    change: (m, say) => {
      const plan = planned(where, m, { remove: m.remove === true });
      if (!plan || !changes(plan)) {
        say(status());
        return;
      }
      const backup = apply(plan);
      undos.set(plan.client.name, plan.had === undefined ? {} : { back: plan.had as Undo['back'] });
      if (m.remove === true)
        for (const call of clientCalls())
          if (call.link === 'stdio' && plan.client.says.test(call.name)) forgetClientCall(call);
      say({
        ...status(),
        done: { client: plan.client.name, did: plan.did, file: plan.file, backup: backup ?? null },
      });
    },
    undo: (m, say) => {
      const undo = undos.get(String(m.client));
      if (!undo) return;
      const plan = planned(where, m, undo.back ? { back: undo.back } : { remove: true });
      // nothing changed, and it can be asked again; `line` is what keeps a window's Undo on the row
      if (!plan || plan.did === 'refused') {
        const now = status();
        const [said] = TRIED.notPutBack;
        // a file that cannot be read says why on its row, and one that cannot be written does not
        const shown = now.rows.find((r) => r.name === m.client)?.why;
        const next = shown ? '' : (plan?.why ?? '');
        say({ ...now, tested: { client: m.client, ok: false, said, next, line: said } });
        return;
      }
      if (changes(plan)) apply(plan);
      undos.delete(String(m.client));
      say({ ...status(), done: { client: m.client, did: 'undone' } });
    },
    test: async (m, say) =>
      say({ tested: { client: m.client, ...(await tryClient(o, where, http, m)) } }),
    start: async (_, say) => {
      await http
        .start()
        .catch((e: unknown) => say({ serverFailed: e instanceof Error ? e.message : String(e) }));
      say(status());
    },
    stop: async (_, say) => {
      await http.stop();
      say(status());
    },
    token: (_, say) => {
      say({ token: httpToken() });
    },
    copyToken: (_, say) => {
      say({ copy: httpToken(), concealed: true });
    },
    renewToken: async (_, say) => {
      const running = http.address !== undefined;
      await http.stop();
      renewHttpToken();
      if (running)
        await http
          .start()
          .catch((e: unknown) => say({ serverFailed: e instanceof Error ? e.message : String(e) }));
      say(status());
    },
    doctor: async (_, say) => say({ doctor: (await o.doctor()).map(doctorSaid) }),
    update: async (_, say) => say({ update: (await o.lookForUpdate?.()) ?? '' }),
  };

  return {
    act: (m, say) => {
      const run = () => acts[String(m.do)]?.(m, say);
      return o.ready ? o.ready.then(run) : run();
    },
    end: () => {
      clearInterval(watching);
      return Promise.all([http.stop(), runs.end()]).then(() => undefined);
    },
  };
}
