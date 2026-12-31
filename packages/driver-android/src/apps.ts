import { existsSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import {
  type AppManager,
  type AppEntry,
  type BuildRequest,
  type Framework,
  type LaunchOptions,
  must,
  TIMEOUTS,
} from '@appdyno/core';
import { DeviceError, type ErrorCode } from '@appdyno/protocol';
import { type Adb, amStartError, assertPkg, shq } from './adb.js';
import { downloadData, replaceData } from './app-data.js';
import { AndroidData } from './app-files.js';
import { launcherArg } from './launcher.js';
import { apkId, apkNames } from './apk-names.js';
import { apksFor, inFolder } from './bundle.js';
import { buildVariant } from './build.js';
import { androidLive, stopIfHeld } from './crashes.js';
import { runJobs } from './jobs.js';
import { androidLinks } from './links.js';
import { probed, startProbed, type Probed } from './net-probe.js';
import { AndroidPermissions } from './permissions.js';
import { engineShipped, shipsRead } from './views.js';
import { WAKE } from './wake.js';
import {
  answerInstallPrompts,
  CONSENT_TAPPED,
  readyForInstall,
  type InstallAnswers,
  type InstallScreen,
} from './install-consent.js';

/** `pm` prints Success, or the reason, and exits 0 on some versions either way. */
const success = (out: string, what: string) => {
  if (!/^Success/m.test(out))
    throw new DeviceError('INTERNAL', `${what}: ${out.trim().slice(0, 300)}`);
};

/**
 * The packages of tests `pm list instrumentation` names, each with the app it tests:
 * `instrumentation:dev.app.test/androidx.test.runner.AndroidJUnitRunner (target=dev.app)`. One that tests itself is an app.
 */
export function testPackages(listed: string) {
  const tests = new Set<string>();
  for (const m of listed.matchAll(/^instrumentation:([\w.]+)\/\S+ \(target=([\w.]+)\)/gm))
    if (m[1] !== m[2]) tests.add(m[1] ?? '');
  return tests;
}

const UNINSTALL_FIRST =
  'uninstalling it first takes the installed app away with all it keeps on the device; nothing uninstalls it by itself';

/** `adb install`'s refusals a person can act on, by the reason it names: the code, what it means and what to do. */
const REFUSED: Record<string, [ErrorCode, string, string]> = {
  INSTALL_FAILED_UPDATE_INCOMPATIBLE: [
    'PERMISSION_REQUIRED',
    'the app on the device is signed with another key',
    `install a build signed with the installed app's key; or ${UNINSTALL_FIRST}`,
  ],
  INSTALL_FAILED_VERSION_DOWNGRADE: [
    'INVALID_ARGUMENT',
    'the file is an older version than the app on the device',
    `install a build whose versionCode is at least the installed one's; or ${UNINSTALL_FIRST}`,
  ],
  INSTALL_FAILED_INSUFFICIENT_STORAGE: [
    'UNSUPPORTED',
    'the device has no room for it',
    'a person frees space on the device (Settings, Storage), then install again',
  ],
  INSTALL_FAILED_OLDER_SDK: [
    'UNSUPPORTED',
    "the device's Android is older than the app's minSdk",
    'install it on a device with a newer Android, or build it with a lower minSdk',
  ],
  INSTALL_FAILED_NO_MATCHING_ABIS: [
    'UNSUPPORTED',
    "its native libraries are for another processor than the device's",
    "build it for the device's ABI (adb shell getprop ro.product.cpu.abilist), or install it on another device",
  ],
};

/** The makers whose phones refuse an install over USB with no prompt while their own switch for it is off. */
const XIAOMI = /\b(xiaomi|redmi|poco)\b/i;
/** A refusal sooner than this had no prompt for anyone to answer: a phone that asks gives a person 10 s. */
const AT_ONCE_MS = 5_000;

/** What Android 17 warns of a `.dm` it cannot load, after it installed the app; alone, a refusal for it. */
const WRONG_PROFILE = 'The profile is in the wrong format';

const INSTALLED = /^(Success|Completed with warning\(s\))$/;

/** What the device warned of, in its own words, where it says after it that it installed the app all the same. */
const warningOf = (out: string) => {
  const at = out.search(/^Warning\b/m);
  const lines = out
    .slice(at)
    .split('\n')
    .map((l) => l.trim());
  if (at < 0 || !lines.some((l) => INSTALLED.test(l))) return undefined;
  return lines
    .filter((l) => l && !INSTALLED.test(l))
    .join(' ')
    .replace(/^Warning:?\s*/, '');
};

/** What a start prints after `am start` where the app has no process then. */
const NO_PROCESS = 'Process: none';

export class AndroidApps implements AppManager {
  readonly languageStays = true;
  readonly installs = ['apk', 'aab'] as const;

  constructor(
    private readonly adb: Adb,
    private readonly serial: string,
    private readonly screen: InstallScreen,
    private readonly answers: InstallAnswers = { prompts: true, warnings: false },
    /** What the agent knows of names; with no agent up, nothing. */
    private readonly labels: () => Promise<{ id: string; name: string }[]> = () =>
      Promise.resolve([]),
  ) {}

  private sh = (c: string, ms: number = TIMEOUTS.app) =>
    this.adb.exec(this.serial, `${c} 2>&1`, { timeoutMs: ms });

  /** What each app's package ships, read once: an app's id keeps its framework through a rebuild. */
  private readonly engines = new Map<string, Framework | undefined>();
  /** The engine the app's package ships, Flutter's or React Native's, by the files only they leave in it. */
  async framework(app: string) {
    if (!this.engines.has(app))
      this.engines.set(app, engineShipped(await this.screen.shell(shipsRead(app))));
    return this.engines.get(app);
  }

  private files: AndroidData | undefined;
  get data() {
    return (this.files ??= new AndroidData(this.adb, this.serial, this.sh));
  }

  /**
   * Installs the file, or one app's APKs and `.dm` files together, or the APKs of an `.aab` or `.apks` this device takes;
   * what it did and answered on the phone along the way, and what the device warned of, in words for the caller to keep.
   */
  async install(
    path: string | string[],
    allowed?: (app: string) => unknown,
    fetching?: (what: string) => Promise<void>,
  ): Promise<string[]> {
    const [bundle = '', more] = [path].flat();
    const ios = /\.(ipa|app|xcarchive)$/.exec(bundle)?.[0];
    if (ios && !more)
      throw new DeviceError('UNSUPPORTED', `${bundle} is an iOS app (${ios}), and this is Android`);
    if (!bundle || more || !/\.(aab|apks)$/.test(bundle))
      return this.installApks([path].flat(), allowed);
    if (!existsSync(bundle)) throw new DeviceError('INVALID_ARGUMENT', `no such file: ${bundle}`);
    const dir = await mkdtemp(join(tmpdir(), 'appdyno-bundle-'));
    // bundletool only picks the split set: the install is this one's, which reads the id first and answers the prompts
    return inFolder(dir, async () => {
      const made = await apksFor(bundle, { adb: this.adb.bin, serial: this.serial, dir, fetching });
      return [...made.said, ...(await this.installApks(made.files, allowed, bundle))];
    });
  }

  /** One app's APKs and `.dm` files, in one session; `what` names them in what is said. */
  private async installApks(
    files: string[],
    allowed?: (app: string) => unknown,
    what = files.join(' with '),
  ): Promise<string[]> {
    const apks = files.filter((f) => f.endsWith('.apk'));
    for (const f of files)
      if (!(files.length > 1 ? /\.(apk|dm)$/ : /\.apk$/).test(f) || !existsSync(f))
        throw new DeviceError(
          'INVALID_ARGUMENT',
          `not a local ${files.length > 1 ? '.apk or .dm' : '.apk, .aab or .apks'} file: ${f}`,
        );
    // the device takes a .dm only beside the APK of its name, and installs the app without it otherwise
    const stems = new Set(apks.map((f) => basename(f, '.apk')));
    const lone = files.find((f) => f.endsWith('.dm') && !stems.has(basename(f, '.dm')));
    if (lone)
      throw new DeviceError(
        'INVALID_ARGUMENT',
        `${lone} has no APK of its name among the files: the device takes a .dm only beside ${basename(lone, '.dm')}.apk, and drops it otherwise`,
        'give it with the APK it was built for, under the names the build gave them',
      );
    // shortcut: the files are read for their id and then installed, so one swapped in between goes in; copy them first if that matters
    const ids = await Promise.all(apks.map(apkId));
    const id = must(ids[0], 'an APK');
    if (ids.some((x) => x !== id))
      throw new DeviceError(
        'INVALID_ARGUMENT',
        `the files are of different apps: ${apks.map((f, i) => `${f} is ${String(ids[i])}`).join(', ')}`,
        "one install takes one app's APKs and .dm files: install each app by itself",
      );
    if (allowed) await allowed(id);
    const { screen, answers } = this;
    if (answers.prompts) await readyForInstall(screen);
    // a Xiaomi asks on its screen, and asleep it would not say no by itself
    else await this.sh(WAKE);
    const said: string[] = [];
    const stop = new AbortController();
    let pending = true;
    const began = Date.now();
    const installing = this.adb
      .run(
        [
          '-s',
          this.serial,
          ...(files.length > 1 ? ['install-multiple'] : ['install']),
          '-r',
          ...files,
        ],
        300_000,
        stop.signal,
      )
      // adb 37 exits 1 where the device installed the app and warned
      .catch((e: unknown) => {
        const { cause } = e as Error;
        if (typeof cause === 'string' && warningOf(cause)) return cause;
        throw e;
      })
      .then((out) => {
        const warned = warningOf(out);
        if (warned) said.push(`the device installed it and warned: ${warned}`);
      })
      .finally(() => (pending = false));
    // settles only by refusing: an install that ends waits for no last look at the phone
    const refusal = new Promise<never>((_, refuse) => {
      if (answers.prompts)
        answerInstallPrompts(
          screen,
          // a split APK has no label of its own: the base one's is among these
          async () => {
            const all = await Promise.all(apks.map(apkNames));
            return { id, names: [...new Set(all.flatMap((n) => n.names))] };
          },
          answers.warnings,
          () => pending,
          said,
        ).catch(refuse);
    });
    try {
      await Promise.race([installing, refusal]);
      return said;
    } catch (e) {
      stop.abort();
      const also = said.length > 0 ? `. ${said.join('. ')}` : '';
      const { message, cause } = e as Error;
      const adbSaid = `${message} ${typeof cause === 'string' ? cause : ''}`;
      if (adbSaid.includes('INSTALL_FAILED_USER_RESTRICTED'))
        throw said.some((s) => s.includes(CONSENT_TAPPED))
          ? new DeviceError(
              'PERMISSION_REQUIRED',
              `the phone said no to the install over USB though its prompt was tapped${also}`,
              'the system can block injected touches on that window: see "USB debugging (Security settings)" in Developer options, or answer it on the phone within 10 s',
            )
          : await this.restricted(Date.now() - began, also);
      const reason = /\bINSTALL_FAILED_\w+/.exec(adbSaid)?.[0];
      const refused = reason && REFUSED[reason];
      if (refused)
        throw new DeviceError(
          refused[0],
          `${what} was not installed: ${refused[1]} (${reason})${also}`,
          refused[2],
        );
      // a device that said it with no word of an install refused for it: Android 17 installs the app and warns
      if (adbSaid.includes(WRONG_PROFILE))
        throw new DeviceError(
          'INVALID_ARGUMENT',
          `${what} was not installed: the device cannot load the profile its .dm holds ("${WRONG_PROFILE}"), as one made for another range of API${also}`,
          "install the .dm made for this device's API: a build's baselineProfiles folder holds one for each range",
        );
      if (e instanceof DeviceError) throw new DeviceError(e.code, `${e.message}${also}`, e.hint);
      throw e;
    }
  }

  /**
   * Why the phone refused an install over USB that no one tapped yes on. A Xiaomi, Redmi or POCO with "Install via USB"
   * off refuses each at once, with no prompt, and its switch reads so; a refusal sooner than a person answers, or the
   * maker of a phone with no such switch to read, says the same. One that asked on its screen waited for a person.
   */
  private async restricted(tookMs: number, also: string) {
    const read = await this.sh(
      'getprop persist.security.adbinstall; echo /; getprop ro.product.manufacturer; getprop ro.product.brand',
    ).catch(() => '');
    const [install = '', maker = ''] = read.split('/').map((s) => s.trim());
    const off = install !== '' && install !== '1';
    if (!off && tookMs >= AT_ONCE_MS && (install || !XIAOMI.test(maker)))
      return new DeviceError(
        'PERMISSION_REQUIRED',
        `the phone asked on its screen whether to install over USB, and no one said yes in time${also}`,
        'install again and answer it on the phone within 10 s; ticking its remember box stops it asking',
      );
    return new DeviceError(
      'PERMISSION_REQUIRED',
      `the phone refused the install over USB without asking on its screen${off ? `: Developer options › "Install via USB" is off` : ''}${also}`,
      'turn on Developer options › "Install via USB" on the phone, then install again; on HyperOS it can ask for a Mi account to be signed in first',
    );
  }

  async buildAndInstall(request: BuildRequest) {
    const built = await buildVariant(request);
    await this.install(built.path);
    return built.id;
  }

  async uninstall(app: string) {
    success(await this.sh(`pm uninstall ${assertPkg(app)}`), `uninstall ${app}`);
  }

  async clearData(app: string) {
    success(await this.sh(`pm clear ${assertPkg(app)}`), `clear ${app}`);
  }

  downloadData(app: string, to: string) {
    return downloadData(this.adb, this.serial, this.sh, app, to);
  }

  replaceData(app: string, from: string) {
    return replaceData(this.adb, this.serial, this.sh, app, from);
  }

  async listApps(all: boolean): Promise<AppEntry[]> {
    const [out, instruments] = await Promise.all([
      this.sh(`pm list packages${all ? '' : ' -3'}`),
      this.sh('pm list instrumentation').catch(() => ''),
    ]);
    const tests = testPackages(instruments);
    const labels: { id: string; name: string }[] = await this.labels().catch(() => []);
    // an app with two launcher activities, as LeakCanary adds one, is named by the first, its own, which `start` starts
    const names = new Map(labels.toReversed().map((a) => [a.id, a.name]));
    return out
      .split('\n')
      .flatMap((l) => {
        if (!l.startsWith('package:')) return [];
        const id = l.slice(8).trim();
        const name = names.get(id);
        return [{ id, ...(name && { name }), ...(tests.has(id) && { test: true as const }) }];
      })
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  async appInfo(app: string) {
    const out = await this.sh(`dumpsys package ${assertPkg(app)}`);
    const version = /versionName=(\S+)/.exec(out)?.[1];
    const build = /versionCode=(\d+)/.exec(out)?.[1];
    // written at each install, an update's too
    const installed = /lastUpdateTime=(\S+ \S+)/.exec(out)?.[1];
    return {
      ...(version && { version }),
      ...(build && { build }),
      ...(installed && { installed }),
    };
  }

  async appState(app: string) {
    if (!(await this.sh(`pm path ${assertPkg(app)}`)).includes('package:')) return 'not_installed';
    return (await this.sh(`pidof ${app}`)).trim() ? 'running' : 'stopped';
  }

  async permission(app: string, grant: boolean, service: string): Promise<undefined> {
    await new AndroidPermissions(this.sh).grant(app, grant, service);
  }

  links(app: string) {
    return androidLinks((c) => this.sh(c), assertPkg(app));
  }

  runJobs(app: string, job?: string) {
    return runJobs((c) => this.sh(c), app, job);
  }

  /** `-p` holds a link to the app named; with none, the system's own pick, `android` where it is its chooser. */
  async opener(url: string, app?: string) {
    if (app) return app;
    const out = await this.sh(
      `cmd package resolve-activity --brief -a android.intent.action.VIEW -d ${shq(url)}`,
    );
    const component = out.trim().split('\n').at(-1) ?? '';
    return component.includes('/') ? component.slice(0, component.indexOf('/')) : undefined;
  }

  async launchWith(app: string, opts: LaunchOptions) {
    if (opts.env && Object.keys(opts.env).length > 0)
      throw new DeviceError(
        'UNSUPPORTED',
        'an Android app is not started with an environment: give args, which become intent extras',
      );
    const extras = (opts.args ?? []).map((a) => {
      const eq = a.indexOf('=');
      if (eq < 1)
        throw new DeviceError('INVALID_ARGUMENT', `an Android launch argument is key=value: ${a}`);
      return `--es ${shq(a.slice(0, eq))} ${shq(a.slice(eq + 1))}`;
    });
    await this.start(app, ['-S', ...extras]);
  }

  /**
   * Whether the app runs in the process the probe went into. After a crash it does not: the system holds the dead
   * process for its crash dialog, or starts the app again by itself for the screen under the one that crashed, with no
   * probe in it. A plain start would bring either to the front, and the capture would see none of its requests.
   */
  private async probeIn({ app, pid }: Probed) {
    const live = await androidLive(this.adb, this.serial, app);
    return pid === undefined ? live.length > 0 : live.includes(pid);
  }

  /**
   * Starts the app's launcher activity and waits for it (`am start -W`); a start of a new process puts in the network
   * probe a capture holds for the app, as does a start of an app whose process is not the one the probe went into.
   */
  async start(app: string, args: string[] = []) {
    const probe = probed.read(this.serial);
    if (probe?.app === app && (args.includes('-S') || !(await this.probeIn(probe)))) {
      const pid = await startProbed(
        this.adb,
        this.serial,
        probe,
        args.filter((a) => a !== '-S'),
      );
      probed.write(this.serial, { ...probe, pid });
      return;
    }
    const activity = await launcherArg((c) => this.sh(c), app);
    const pkg = shq(app);
    const out = await this.sh(
      `${stopIfHeld(app)}; am start -W ${activity} ${args.join(' ')} 2>&1; pidof ${pkg} >/dev/null || echo '${NO_PROCESS}'`,
    );
    const error = amStartError(out);
    if (error) throw new DeviceError('APP_NOT_RUNNING', `${app} did not start: ${error}`);
    // another app's window at the top of the app's task, as a permission prompt the app's end left there, is what a
    // start brings to the front: the app gets no process, and that read as its death
    const front = /^Activity: ([^/\s]+)\//m.exec(out)?.[1];
    if (front && front !== app && out.includes(NO_PROCESS))
      throw new DeviceError(
        'APP_NOT_RUNNING',
        `${app} did not start: the start brought ${front} to the front, whose window was left in the app's task when the app ended`,
        'a read of the elements on the screen has that window: once it is answered or closed, the app starts',
      );
  }
}
