import { NEEDS, onMac, type Check, type DeviceProvider, type Need } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { Adb, cableSerial, overNetwork } from './adb.js';
import { androidGuide } from './guide.js';
import { agentApk } from './agent.js';
import { AndroidDevice } from './device.js';
import { leanSerials } from './emulator-lean.js';
import { PoolEmulators } from './emulator-pool.js';
import { gpuCheck } from './emulator-gpu.js';
import { avdDir } from './emulators.js';
import type { InstallAnswers } from './install-consent.js';
import { needOfState } from './mirror.js';
import { everyPhone, silentNeed, unheardPhones, type OnCable } from './unheard.js';
import { queryTrace } from './perf/perfetto.js';
import { linuxChecks } from './linux-checks.js';
import { traceProcessorCheck } from './tools.js';
import { wirelessCheck } from './wireless.js';
import { kindOf, must, run, unlisted } from '@appdyno/core';

/**
 * What this machine (and, with `serial`, that device) needs: adb, the agent build; on the device the agent
 * starting and answering, no other UI automation owner, and an emulator on the host GPU.
 */
export async function androidChecks(
  adb: Adb,
  serial?: string,
  onCable: OnCable = () => Promise.resolve([]),
): Promise<Check[]> {
  const checks: Check[] = [];
  const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
  checks.push(
    sdk
      ? { name: 'android sdk', ok: true, detail: sdk }
      : {
          name: 'android sdk',
          ok: false,
          warn: true,
          detail: 'ANDROID_HOME is not set',
          fix: 'set ANDROID_HOME to the Android SDK (Android only)',
        },
  );
  // what an emulator needs of a Linux host, which a phone does not
  if (!onMac()) checks.push(...(await linuxChecks()));
  try {
    const { stdout } = await run(adb.bin, ['version'], { timeout: 10_000 });
    checks.push({ name: 'adb', ok: true, detail: must(stdout.split('\n')[0], 'a line').trim() });
  } catch {
    checks.push({
      name: 'adb',
      ok: false,
      warn: true,
      blocks: true,
      detail: `not found at ${adb.bin}`,
      fix: 'appdyno tools install adb --accept-license, or install the Android SDK platform-tools and set ANDROID_HOME (Android only)',
    });
    return checks;
  }
  try {
    const apk = await agentApk();
    checks.push({
      name: 'android agent',
      ok: true,
      detail: `${apk.path} (${apk.sha256.slice(0, 12)})`,
    });
  } catch (e) {
    checks.push({
      name: 'android agent',
      ok: false,
      detail: (e as Error).message,
      fix: (e as DeviceError).hint ?? '',
    });
  }
  checks.push(traceProcessorCheck());
  const listed = await adb.devices().catch((e: unknown) => {
    checks.push({
      name: 'adb server',
      ok: false,
      warn: true,
      blocks: true,
      detail: saidWhole(e),
      fix: (e as DeviceError).hint ?? 'run `adb devices` in a terminal: it says why',
    });
    return [];
  });
  checks.push(
    await wirelessCheck(
      adb,
      listed.map((d) => d.serial),
    ),
  );
  for (const d of listed)
    checks.push({
      name: `android ${d.serial}`,
      ok: d.state === 'device',
      detail: `${d.state}${d.props.model ? `, ${d.props.model}` : ''}`,
      ...(d.state === 'unauthorized' && { fix: 'accept the USB debugging prompt on the phone' }),
      ...(d.state === 'offline' && {
        fix: overNetwork(d.serial)
          ? 'join the phone to this network, with Wireless debugging on'
          : 'reconnect the cable, or restart the emulator',
      }),
    });
  // a phone may be plugged in to charge alone: worth a word, and no failure of this Mac's
  for (const d of await unheardPhones(onCable, listed)) {
    const { title, fix } = NEEDS[silentNeed(d.state) ?? 'debugging-off'];
    checks.push({
      name: `android ${d.serial}`,
      ok: false,
      warn: true,
      detail: [d.model, title].filter(Boolean).join(': '),
      fix,
    });
  }
  if (!serial) return checks;
  const dev = listed.find((d) => d.serial === serial);
  if (dev?.state !== 'device') {
    checks.push({
      name: `device ${serial}`,
      ok: false,
      detail: dev ? `state ${dev.state}` : 'not connected',
      fix:
        dev?.state === 'unauthorized'
          ? 'accept the USB debugging prompt on the phone'
          : 'connect the device (adb devices)',
    });
    return checks;
  }
  checks.push({ name: `device ${serial}`, ok: true, detail: dev.props.model ?? 'connected' });
  const gpu = serial.startsWith('emulator-') ? await gpuCheck(serial) : undefined;
  if (gpu) checks.push(gpu);
  checks.push(await animationsCheck(adb, serial));
  const d = new AndroidDevice(serial, adb);
  try {
    const t = Date.now();
    const hello = await d.open();
    checks.push({
      name: 'agent',
      ok: true,
      detail: `${hello.agentVersion} on Android ${hello.osVersion} (SDK ${String(hello.sdk)}), ${d.lastStartWasCold ? 'started' : 'already running'} in ${Date.now() - t} ms`,
    });
    const tree = await d.tree();
    checks.push({
      name: 'screen read',
      ok: tree.nodes.length > 0,
      detail: `${tree.nodes.length} nodes in ${tree.elapsedMs} ms`,
    });
  } catch (e) {
    const de = e as Partial<DeviceError>;
    checks.push({
      name: 'agent',
      ok: false,
      detail: `${de.code ?? 'ERROR'}: ${String(de.message)}`,
      ...(de.hint && { fix: de.hint }),
    });
  } finally {
    d.close();
  }
  return checks;
}

const SCALES = ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'];

/** Animations left off (a session with `--animations off` that could not put them back) make timing lie. */
async function animationsCheck(adb: Adb, serial: string): Promise<Check> {
  const out = await adb
    .exec(serial, SCALES.map((k) => `settings get global ${k}`).join('; '))
    .catch(() => '');
  const off = out.split(/\s+/).some((v) => Number(v) === 0 && v !== '');
  return {
    name: 'animations',
    ok: !off,
    warn: off,
    detail: off ? `off (${out.trim().replace(/\s+/g, ', ')})` : 'on',
    ...(off && {
      fix: `unless a session with --animations off is running: adb -s ${serial} shell settings put global window_animation_scale 1 (and transition_animation_scale, animator_duration_scale)`,
    }),
  };
}

/** The agent's `minSdk`. */
const AGENT_MIN_SDK = 26;

/**
 * What keeps a listed device from being driven. `deviceLocked` is 1 only behind a PIN, a pattern or a password: a
 * keyguard with none is no block, as `ensureAwake` passes it.
 */
export async function androidNeed(
  adb: Adb,
  d: { serial: string; state: string },
): Promise<Need | undefined> {
  const need = needOfState(d.state);
  if (need) return need;
  const out = await adb.exec(
    d.serial,
    "getprop ro.build.version.sdk; dumpsys trust | grep -m1 -o 'deviceLocked=[01]'",
  );
  if (Number(out.trim().split('\n')[0]) < AGENT_MIN_SDK) return 'os-too-old';
  return out.includes('deviceLocked=1') ? 'locked' : undefined;
}

/**
 * A Xiaomi's two switches of its own, as the phone reads them: `1` is on, and nothing means this maker has none. Reading
 * asks the phone nothing a person would see.
 */
export async function ownSwitches(adb: Adb, serial: string) {
  const out = await adb.exec(
    serial,
    'getprop persist.security.adbinput; echo /; getprop persist.security.adbinstall',
  );
  const [input = '', install = ''] = out.split('/').map((s) => s.trim());
  return { input, install };
}

/** adb's own release, as the second line of `adb version` says it: what a test run's record names. */
async function adbTools(adb: Adb): Promise<Record<string, string>> {
  const { stdout } = await run(adb.bin, ['version'], { timeout: 10_000 });
  const version = /^Version (\S+)/m.exec(stdout)?.[1];
  return version ? { adb: version } : {};
}

const unlistedByAdb = (e: unknown): never => {
  throw unlisted('Android devices', e, 'run `adb devices` in a terminal: it says why', 'adb: ');
};

/** All a failed list said, on one line: a person who asks doctor is after why. */
const saidWhole = (e: unknown) => {
  const { cause, message } = e as Error;
  const said = typeof cause === 'string' ? cause : cause instanceof Error ? cause.message : message;
  return said
    .trim()
    .split(/\s*\n\s*/)
    .join(' | ')
    .slice(0, 1_000);
};

/**
 * Android devices over adb, which takes any serial no later provider claims. `usb`: this Mac's own, for a phone on the
 * cable that adb does not list.
 */
export function androidProvider(
  adb: Adb = new Adb(),
  opts: {
    takeover?: boolean;
    animations?: 'on' | 'off';
    installAnswers?: InstallAnswers;
    usb?: OnCable;
  } = {},
): DeviceProvider {
  const onCable = opts.usb ?? (() => Promise.resolve([]));
  const waited = new Set<string>();
  return {
    list: async () => {
      // a Mac set up for iOS alone has no adb, which is no failure of the list
      const { heard, silent } = await everyPhone(adb, onCable, waited).catch(unlistedByAdb);
      const devices = heard ?? [];
      // an emulator running lean is said so, by the flags it runs with, in words that cost no field of their own
      const lean = await leanSerials(
        devices.map((d) => d.serial),
        avdDir(),
      );
      const listed = devices.map((d) => {
        const sameAs = cableSerial(d.serial);
        return {
          serial: d.serial,
          state: d.state,
          ready: d.state === 'device',
          ...(d.props.model && { model: `${lean.has(d.serial) ? 'lean ' : ''}${d.props.model}` }),
          // an emulator is joined to no cable
          ...(kindOf(d) === 'phone' && {
            link: overNetwork(d.serial) ? ('Wi-Fi' as const) : ('USB' as const),
          }),
          ...(sameAs && { sameAs }),
          // the port's path stays its name whichever phone is put in it
          ...(d.props.usb && { port: `usb:${d.props.usb}` }),
        };
      });
      return [...listed, ...silent];
    },
    handles: () => true,
    onCable: cableSerial,
    need: (d) => androidNeed(adb, d),
    guide: androidGuide,
    virtual: new PoolEmulators(adb),
    // a phone unplugged for a moment (or rebooting) is waited for, up to 30 s, on read-only calls
    open: (serial) =>
      new AndroidDevice(serial, new Adb(), {
        reconnectWaitMs: 30_000,
        takeover: opts.takeover,
        animations: opts.animations,
        installAnswers: opts.installAnswers,
        usb: opts.usb,
      }),
    doctor: (serial) => androidChecks(adb, serial, opts.usb),
    tools: () => adbTools(adb),
    queryTrace,
  };
}
