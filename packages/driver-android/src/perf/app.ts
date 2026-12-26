import { rm } from 'node:fs/promises';
import { basename } from 'node:path';
import {
  must,
  modelledEnergy,
  sleep,
  type BuildType,
  type Measured,
  type NetworkReading,
  type EnergyReading,
  type ExitCounts,
  type ExitReading,
  type SizeReading,
  type DeviceVitals,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { assertPkg, shq } from '../adb.js';
import { parseDropbox, parseExitInfo, stampTime } from '../crashes.js';
import { BATTERY_BACK, BATTERY_GUARD } from '../settings.js';
import { traceProcessor } from '../tools.js';
import {
  parseBuildType,
  parseCsv,
  parseNetstatsUid,
  parseBatteryUsage,
  usageSince,
  parseDiskstats,
  parseVitals,
} from './parse.js';
import { cpu } from './cpu.js';
import { type PerfDevice, sh, uidOf, at } from './shared.js';
import { recordTrace, queryFile } from './perfetto.js';

/**
 * The app as it is built: what a number of this build can be compared with. Android 14 prints no
 * profileable flag in `dumpsys package` even for a profileable build; Perfetto's package list has it
 * (so without the trace processor a build that is not debuggable is unknown).
 */
export async function buildType(d: PerfDevice, pkg: string): Promise<BuildType> {
  assertPkg(pkg);
  const flags = parseBuildType(
    await sh(d, `dumpsys package ${pkg} | grep -E '^ *(pkg|private|privatePkg)?[fF]lags=\\['`),
  );
  if (flags !== 'release') return flags;
  try {
    await traceProcessor();
    const file = await recordTrace(d, pkg, 'packages', [
      'buffers { size_kb: 4096 }',
      'data_sources { config { name: "android.packages_list" } }',
      'duration_ms: 100',
    ]);
    try {
      const csv = await queryFile(
        file,
        `SELECT profileable_from_shell FROM package_list WHERE package_name = '${pkg}';`,
      );
      return parseCsv(csv).rows[0]?.[0] === '1' ? 'profileable' : 'release';
    } finally {
      await rm(file, { force: true });
    }
  } catch {
    return 'unknown';
  }
}

/**
 * What the app's uid sent and received over the window (Android's own traffic accounting). netstats
 * counts on poll: `--poll` first, and it prints nothing else, so the read is a second command.
 */
export async function network(
  d: PerfDevice,
  pkg: string,
  windowMs: number,
  during?: () => Promise<unknown>,
): Promise<Measured<NetworkReading>> {
  const uid = await uidOf(d, pkg);
  const read = async () => {
    await sh(d, 'dumpsys netstats --poll');
    return sh(d, 'dumpsys netstats --uid', 60_000);
  };
  const a = await read();
  const t0 = Date.now();
  await Promise.all([during?.(), sleep(windowMs)]);
  const b = await read();
  const [before, after] = [parseNetstatsUid(a, uid), parseNetstatsUid(b, uid)];
  return {
    value: {
      windowMs: Date.now() - t0,
      rxBytes: after.rxBytes - before.rxBytes,
      txBytes: after.txBytes - before.txBytes,
      note: `everything uid ${uid} moved over the network, IP and TCP headers included; not loopback, and not what another process fetched for the app`,
    },
    raw: `${a}\n---\n${b}`,
    at: at(),
  };
}

/** Less CPU than this may round to nothing in the count, on any device. */
const NOTICED_CPU_MS = 200;
/** A Xiaomi's profile counts about 0.03 mAh for a second of a busy core; an emulator's about 0.00004, or nothing. */
const LEAST_MAH_A_CPU_SECOND = 0.001;

/**
 * The charge batterystats estimates for the app over the window: the difference of its count since the last
 * charge, whose history is left alone. It counts on battery only, so the phone is told it is unplugged for the
 * time (and told the truth after). An estimate from the power profile's model, not a measure. A device whose power
 * profile computes nothing gets this tool's model, and so does every emulator: its profile is made up, all zeros up to
 * API 36, and on API 37 a ten-thousandth of a mAh for an idle screen and next to nothing for a busy core, so two reads
 * of one emulator would otherwise come in two units.
 */
export async function energy(
  d: PerfDevice,
  pkg: string,
  windowMs: number,
): Promise<Measured<EnergyReading>> {
  const uid = await uidOf(d, pkg);
  // a battery held unplugged already, as Doze holds it, stays as it is held: its own record puts it back. A level held
  // on a charger is no unplug, and is told it runs on battery for the reading as ever
  const battery = await sh(d, 'dumpsys battery');
  const stopped = battery.includes('UPDATES STOPPED');
  const held = stopped && !battery.includes('powered: true');
  // the level it is held at on its charger, as `battery` holds a phone's: the reset that plugs it in again lets it go
  const level = stopped && !held ? /^\s*level: (\d+)/m.exec(battery)?.[1] : undefined;
  let unplugged = false;
  try {
    // a build that does not take the guard is never told it is unplugged: that could reset its history
    const guarded = held || (await sh(d, BATTERY_GUARD)).includes('Enabled: no-auto-reset');
    if (guarded && !held) {
      unplugged = true;
      await sh(d, 'dumpsys battery unplug');
    }
    // Android 15 and later collect their samples first for this one, and it prints no more than the estimate
    const read = () => sh(d, 'dumpsys batterystats --usage', 60_000);
    const before = parseBatteryUsage(await read(), uid);
    const [used, moved] = await Promise.all([cpu(d, pkg, windowMs), network(d, pkg, windowMs)]);
    const raw = await read();
    const after = parseBatteryUsage(raw, uid);
    const cpuMs = (used.value.percent / 100) * used.value.windowMs;
    const usage = usageSince(before, after);
    // what it counts of the window: a busy core that grew next to nothing is no estimate of it
    const cpuGrew = usage.breakdown?.cpu ?? 0;
    const none =
      d.virtual ||
      after.mah === undefined ||
      !usage.mah ||
      (cpuMs > NOTICED_CPU_MS && cpuGrew < (cpuMs / 1000) * LEAST_MAH_A_CPU_SECOND);
    if (!guarded || none)
      return {
        value: modelledEnergy(cpuMs, moved.value.rxBytes + moved.value.txBytes),
        raw: `${raw}\n---\n${used.raw}\n---\n${moved.raw}`,
        at: at(),
      };
    return {
      value: {
        ...usage,
        modelled: true,
        note: 'model-based: batterystats multiplies time in each state by the power profile, it does not read a power meter',
      },
      raw,
      at: at(),
    };
  } finally {
    // only what this reading changed goes back, and a level that was held is held again
    if (unplugged)
      await sh(d, `${BATTERY_BACK}${level ? `; dumpsys battery set level ${level}` : ''}`);
  }
}

/** An ANR as the system filed it: only its headers, as an entry holds a whole trace of every thread. */
const ANR_HEADERS = `dumpsys dropbox --print data_app_anr | grep -E '^(=====|[0-9]{4}-[0-9]{2}-[0-9]{2} |Process: |Package: |Subject: )'`;

const USER_PERCEIVED = /Input dispatching timed out/i;

/**
 * An app that recovers ends in no exit, though the user waited all the same, and its ANR is only in the dropbox: three
 * in a row on a Xiaomi left none in the exits. A kill is in both, so what counts is the larger of the two, not their
 * sum. With the dropbox unread, none seen is no reading of none.
 */
function countsOf(
  ended: ReturnType<typeof parseExitInfo>,
  filed: ReturnType<typeof parseDropbox> | undefined,
): ExitCounts {
  const anrExits = ended.filter((e) => /\bANR\b/i.test(e.reason));
  const anrs = Math.max(anrExits.length, filed?.length ?? 0);
  return {
    crashes: ended.filter((e) => /CRASH/i.test(e.reason)).length,
    ...((filed !== undefined || anrs > 0) && {
      anrs,
      userAnrs: Math.max(
        anrExits.filter((e) => USER_PERCEIVED.test(e.detail ?? '')).length,
        (filed ?? []).filter((e) => USER_PERCEIVED.test(e.text)).length,
      ),
    }),
    total: ended.length,
  };
}

/** How far the system's stamps stand ahead of this Mac's clock, by what it reads now; NaN where that cannot be read. */
async function stampsAhead(d: PerfDevice) {
  const now = await sh(d, `date '+%Y-%m-%d %H:%M:%S'`).catch(() => '');
  return stampTime(now.trim()) - Date.now();
}

/**
 * How the app's processes ended, and its ANRs: what happened from `since` on, by the system's own stamps, and all it
 * still holds, as far back as it keeps them (16 exits by default, the dropbox by its own age).
 */
export async function exits(
  d: PerfDevice,
  pkg: string,
  since?: number,
): Promise<Measured<ExitReading>> {
  assertPkg(pkg);
  const raw = await sh(d, `dumpsys activity exit-info ${pkg}`, 30_000);
  const filed = await sh(d, ANR_HEADERS, 30_000).catch(() => undefined);
  const ended = parseExitInfo(raw);
  const anrFiled = filed === undefined ? undefined : parseDropbox(filed, pkg);
  const ahead = since === undefined ? NaN : await stampsAhead(d);
  const newer = ({ time }: { time: number }) => since !== undefined && time >= since + ahead;
  return {
    value: {
      ...(!Number.isNaN(ahead) && {
        run: countsOf(ended.filter(newer), anrFiled?.filter(newer)),
      }),
      held: countsOf(ended, anrFiled),
      recent: ended.slice(0, 10).map((e) => ({
        at: e.at,
        reason: e.reason,
        ...(e.detail && { description: e.detail }),
      })),
    },
    // the dropbox lists every app's ANRs: only the app's are kept with the measurement
    raw: `${raw}\n---\n${(anrFiled ?? []).map((d) => d.text).join('\n\n')}`,
    at: at(),
  };
}

/** The installed apks' bytes, each a part; with what `dumpsys diskstats` lists for the app, if it does. */
export async function size(d: PerfDevice, pkg: string): Promise<Measured<SizeReading>> {
  assertPkg(pkg);
  const paths = (await sh(d, `pm path ${pkg}`)).match(/(?<=^package:).+/gm) ?? [];
  if (paths.length === 0) throw new DeviceError('APP_NOT_RUNNING', `${pkg} is not installed`);
  const stat = await sh(d, `stat -c '%s %n' ${paths.map((p) => shq(p.trim())).join(' ')}`);
  const disk = await sh(d, 'dumpsys diskstats', 30_000);
  const parts: Record<string, number> = {};
  for (const [, bytes, path] of stat.matchAll(/^(\d+) (.+)$/gm))
    parts[basename(must(path, 'a path').trim())] = Number(bytes);
  if (Object.keys(parts).length === 0)
    throw new DeviceError('UNSUPPORTED', `no size of ${pkg} in: ${stat.trim().slice(0, 200)}`);
  const bytes = Object.values(parts).reduce((a, b) => a + b, 0);
  const listed = parseDiskstats(disk, pkg);
  return {
    value: {
      bytes,
      parts: { ...parts, ...listed },
      note:
        Object.keys(listed).length > 0
          ? '`bytes` counts the apks; code, data and cache are the last daily count of dumpsys diskstats'
          : '`bytes` counts the apks; dumpsys diskstats does not list the app yet',
    },
    raw: `${stat}\n---\n${disk}`,
    at: at(),
  };
}

/** Not near its head: the status is on the tenth line on phones of two makers. */
export const THERMAL_READ = 'dumpsys thermalservice 2>/dev/null | grep -m1 "Thermal Status"';

/** A second alone swung from 22 % to 99 % on a Xiaomi at work. */
const BUSY_WINDOW_S = 2;

/** The device's own state: load, CPU pressure, memory, thermal status, battery temperature, how busy its CPU is. */
export async function vitals(d: PerfDevice): Promise<Measured<DeviceVitals>> {
  const raw = await sh(
    d,
    'echo ==load==; cat /proc/loadavg; echo ==parked==; ps -A -o STAT,PID,PPID,WCHAN:24,NAME 2>/dev/null | grep "^D"; ' +
      'echo ==pressure==; cat /proc/pressure/cpu 2>/dev/null; ' +
      `echo ==mem==; head -3 /proc/meminfo; echo ==thermal==; ${THERMAL_READ}; ` +
      'echo ==battery==; dumpsys battery 2>/dev/null; ' +
      `echo ==stat==; head -1 /proc/stat; sleep ${BUSY_WINDOW_S}; head -1 /proc/stat`,
  );
  return { value: parseVitals(raw), raw, at: at() };
}
