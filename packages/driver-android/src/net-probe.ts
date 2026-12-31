import { readFile } from 'node:fs/promises';
import { deviceState, inCall, inPackage, pause } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { z } from 'zod';
import { amStartError, assertPkg, shq, type Adb } from './adb.js';
import { launcherArg } from './launcher.js';
import { DebuggerSilent, EVENT, Jdwp } from './jdwp.js';

/** Android 14 brought `am start --suspend`: the app waits for its debugger, held at once, with no time to settle. */
export const PROBE_SDK = 34;
/** The probe's class, which the dex holds, and its one call. */
const PROBE = 'dev.appdyno.netprobe.Probe';
const INIT = '(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;';
const NEW_APPLICATION =
  '(Ljava/lang/ClassLoader;Ljava/lang/String;Landroid/content/Context;)Landroid/app/Application;';
/** How long the app's process has to show, and its debugger connection to open: a loaded host's start takes 2 s. */
const ATTACH_MS = 15_000;
/** How long a start may take to reach its Application, held for its debugger. */
const START_MS = 30_000;
/** A file in the app's code cache per capture: while it is there, the probe in the app is on. */
const MARKER = /^appdyno-net-[0-9a-f]{8}$/;

/** What a launch of the app puts in: the proxy's port on the device, the capture's CA, and the file that keeps it on. */
const Probed = z.object({
  app: z.string(),
  port: z.number(),
  ca: z.string(),
  marker: z.string(),
  /** The process the probe went into last. */
  pid: z.number().optional(),
});
export type Probed = z.infer<typeof Probed>;

/** The probe a capture holds in each launch of its app by this tool, by device: none once it stops. */
export const probed = deviceState('android-probe', Probed);

/** The probe's classes, as the package ships them. */
async function probeDex() {
  const file = inPackage('netprobe', 'netprobe.dex');
  if (!file)
    throw new DeviceError(
      'UNSUPPORTED',
      'the network probe is not built',
      'build it: (cd android && ./gradlew :netprobe:assembleRelease), then pnpm build',
    );
  return readFile(file);
}

/** A promise whose failure is taken by whoever waits for it, and by no one if nothing does. */
const later = <T>(p: Promise<T>) => {
  p.catch(() => undefined);
  return p;
};

/**
 * The probe loaded into the app held at its start: what the load needs is asked of the VM at once, the breakpoint at
 * `Instrumentation.newApplication` set, and the app let go; the dex goes up while it binds. At the breakpoint, the app's
 * main thread is held only for the load and `Probe.init`, the proxy and trust being the framework's by then. What
 * `init` said.
 */
export async function injectProbe(j: Jdwp, dex: Buffer, marker: string, port: number, pem: string) {
  await j.idSizes();
  const type = (sig: string) => later(j.classBySignature(sig));
  const method = (t: Promise<bigint>, name: string, sig: string) =>
    later(t.then((id) => j.method(id, name, sig)));
  const instrumentation = type('Landroid/app/Instrumentation;');
  const breakpoint = later(
    method(instrumentation, 'newApplication', NEW_APPLICATION).then(async (m) =>
      j.breakpoint(await instrumentation, m),
    ),
  );
  const started = later(j.nextEvent(START_MS));
  const buffers = type('Ljava/nio/ByteBuffer;');
  const wrap = method(buffers, 'wrap', '([B)Ljava/nio/ByteBuffer;');
  const memory = type('Ldalvik/system/InMemoryDexClassLoader;');
  const made = method(memory, '<init>', '(Ljava/nio/ByteBuffer;Ljava/lang/ClassLoader;)V');
  const loaders = type('Ljava/lang/ClassLoader;');
  const loadClass = method(loaders, 'loadClass', '(Ljava/lang/String;)Ljava/lang/Class;');
  const array = later(j.byteArray(dex));
  const strings = later(Promise.all([PROBE, marker, String(port), pem].map((s) => j.string(s))));
  await breakpoint;
  if ((await started).kind !== EVENT.vmStart)
    throw new DeviceError('INTERNAL', 'the app was not held at its start for its debugger');
  await j.resume();
  const { thread, kind } = await j.nextEvent(START_MS);
  if (kind !== EVENT.breakpoint)
    throw new DeviceError('INTERNAL', `the app stopped for its debugger on event ${kind}`);
  const [name, ...args] = await strings;
  const buffer = await j.invokeStatic(await buffers, thread, await wrap, [await array], 'wrap');
  if (typeof buffer !== 'bigint') throw new DeviceError('INTERNAL', 'wrap made nothing');
  // sent before the next call, which the VM takes after it: no answer is waited for
  void later(j.keep(buffer));
  // its parent is the boot class path: the probe sees the platform's classes, and none of the app's
  const loader = await j.newInstance(await memory, thread, await made, [buffer, 0n], 'the loader');
  void later(j.keep(loader));
  const cls = await j.invoke(loader, thread, await loaders, await loadClass, [must(name)], 'load');
  if (typeof cls !== 'bigint') throw new DeviceError('INTERNAL', 'the probe class did not load');
  const probe = await j.reflectedType(cls);
  const init = await j.method(probe, 'init', INIT);
  const said = await j.invokeStatic(probe, thread, init, args, 'the probe');
  return typeof said === 'bigint' && said ? j.stringValue(said) : 'no answer';
}

const must = (id: bigint | undefined) => {
  if (id === undefined) throw new DeviceError('INTERNAL', 'a string was not made');
  return id;
};

/** A command in the device's shell, its errors in its answer. */
const shell = (adb: Adb, serial: string, c: string) => adb.exec(serial, `${c} 2>&1`);

/** Why the app takes no probe, from what `run-as` said, if it said so. */
function refusedBy(app: string, said: string) {
  if (said.includes('not debuggable'))
    return new DeviceError(
      'UNSUPPORTED',
      `${app} is not a debuggable build: the probe goes into one alone`,
      "a release build's requests go through appdyno's proxy: via proxy",
    );
  if (/unknown package|is unknown|not found/i.test(said))
    return new DeviceError('APP_NOT_RUNNING', `${app} is not installed`);
  return new DeviceError('INTERNAL', `run-as ${app}: ${said.trim().slice(0, 200)}`);
}

/** Whether `app` is a debug build, which `run-as` alone lets in; one of the system's own is none. */
export async function letsProbeIn(adb: Adb, serial: string, app: string) {
  const said = await shell(adb, serial, `run-as ${shq(assertPkg(app))} true`);
  if (!said.trim()) return true;
  if (/not debuggable|not an application/.test(said)) return false;
  throw refusedBy(app, said);
}

/**
 * The file that keeps the probe on, made in the app's code cache by `run-as`, which only a debuggable build allows:
 * its path in the app, as the probe is told it. A capture's earlier file there goes.
 */
export async function stageProbe(adb: Adb, serial: string, app: string, id: string) {
  const name = `appdyno-net-${id}`;
  if (!MARKER.test(name)) throw new DeviceError('INVALID_ARGUMENT', `not a capture's name: ${id}`);
  const steps = `mkdir -p code_cache && rm -f code_cache/appdyno-net-* && touch code_cache/${name} && echo "dir=$PWD"`;
  const said = await shell(adb, serial, `run-as ${shq(assertPkg(app))} sh -c ${shq(steps)}`);
  const dir = /^dir=(\/\S+)$/m.exec(said)?.[1];
  if (!dir) throw refusedBy(app, said);
  return `${dir}/code_cache/${name}`;
}

/** The capture's file taken out of the app, which turns the probe in a running app off; nothing where the app is gone. */
export async function unstageProbe(adb: Adb, serial: string, p: Probed) {
  const name = p.marker.split('/').at(-1) ?? '';
  if (!MARKER.test(name))
    throw new DeviceError('INVALID_ARGUMENT', `not a probe's file: ${p.marker}`);
  await shell(adb, serial, `run-as ${shq(assertPkg(p.app))} rm -f code_cache/${name}`);
}

/** The app's process as it shows after a start, asked on the device until it does, in one call. */
const pidAfter = (app: string) =>
  `i=0; until pidof ${shq(app)}; do i=$((i+1)); [ $i -gt 300 ] && break; sleep 0.01; done`;

/** A debugger's connection to the app's process, as soon as the app has one to give. */
async function attach(adb: Adb, serial: string, app: string, first: string | undefined) {
  const end = Date.now() + ATTACH_MS;
  let pid = first;
  for (;;) {
    try {
      if (!pid) throw new DeviceError('APP_NOT_RUNNING', `${app} has no process`);
      const { socket, rest } = await adb.open(serial, `jdwp:${pid}`);
      return { j: await Jdwp.open(socket, rest), pid: Number(pid) };
    } catch (e) {
      if (Date.now() > end) throw e;
      await pause(10);
      pid = /^\d+$/m.exec(await adb.exec(serial, `pidof ${shq(app)}`))?.[0];
    }
  }
}

/**
 * The probe loaded into `p.app` as it starts held for its debugger (`am start -D --suspend`), its process `first` where
 * that is known: the process it is in. A load that fails leaves the app stopped, never held for a debugger.
 */
export async function loadProbe(adb: Adb, serial: string, p: Probed, first?: string) {
  const app = assertPkg(p.app);
  let j: Jdwp | undefined;
  try {
    const [dex, pem] = await Promise.all([probeDex(), readFile(p.ca, 'utf8')]);
    const attached = await attach(adb, serial, app, first);
    j = attached.j;
    const said = await injectProbe(j, dex, p.marker, p.port, pem);
    if (said !== 'ready') throw new DeviceError('INTERNAL', `the probe did not start: ${said}`);
    await j.dispose();
    return attached.pid;
  } catch (e) {
    j?.close();
    await stopHeld(adb, serial, app);
    throw e;
  }
}

/**
 * The app stopped, where a start held it for its debugger: outside the call, whose cancel would keep it held. A start
 * stopped before its process came leaves Android's hold of that one start standing: the app's next start, anyone's,
 * waits for a debugger, and the next held start makes the hold its lasting one. So a hold of this app still standing
 * goes too. shortcut: that takes back a debug app a person set for good too, which a held start had set aside; put it
 * back from `orig=` if a person ever keeps one.
 */
const stopHeld = (adb: Adb, serial: string, app: string) =>
  inCall({}, () =>
    adb.exec(
      serial,
      `am force-stop ${app}; dumpsys activity processes | grep -F 'mDebugApp=${app}/' | grep -q 'mDebugTransient=true' && am clear-debug-app`,
    ),
  ).catch(() => undefined);

/**
 * `app` started anew with the probe in it: stopped, started under its debugger with `extra` for `am start`, and the
 * probe loaded. The process it is in. Where the app's debugger falls silent on the way, once more: a new process has a
 * new one.
 */
export async function startProbed(adb: Adb, serial: string, p: Probed, extra: string[] = []) {
  try {
    return await startOnce(adb, serial, p, extra);
  } catch (e) {
    if (!(e instanceof DebuggerSilent)) throw e;
    return startOnce(adb, serial, p, extra);
  }
}

async function startOnce(adb: Adb, serial: string, p: Probed, extra: string[]) {
  const app = assertPkg(p.app);
  const activity = await launcherArg((c) => adb.exec(serial, c), app);
  let out: string;
  try {
    out = await adb.exec(
      serial,
      `am start -S -D --suspend ${activity} ${extra.join(' ')} 2>&1; ${pidAfter(app)}`,
    );
  } catch (e) {
    // a start sent and then cancelled holds the app all the same
    await stopHeld(adb, serial, app);
    throw e;
  }
  const error = amStartError(out);
  if (error) throw new DeviceError('APP_NOT_RUNNING', `${app} did not start: ${error}`);
  return loadProbe(adb, serial, p, /^(\d+)\s*$/m.exec(out)?.[1]);
}
