import type { AppData } from './app-data.js';
import type { Owner } from './owner.js';

/** `test`: a package of another app's tests, which runs inside that app and is no app a person opens. */
export type AppEntry = { id: string; name?: string; version?: string; test?: true };

export type AppState = 'not_installed' | 'stopped' | 'running' | 'foreground';

/** What to do about an app a device does not have, as each platform refuses one. */
export const INSTALLED_APPS = 'manage_app list names the installed apps';

/** `probe`: the view probe in the app, which `Device.views` reads, held in this tool's later launches of it too. */
export type LaunchOptions = {
  args?: string[];
  env?: Record<string, string>;
  language?: string;
  probe?: boolean;
};

/**
 * What each launch of an app by this tool carries until it is let go, kept on this Mac as a condition is: a probe held
 * in the app. A launch made elsewhere carries none.
 */
export type LaunchHolds = {
  /** Who answers for what is held from now: a session's owner; none, a command line's, holds until restore. */
  owner: Owner | undefined;
  /** Who holds what launches carry, where anything is held. */
  holder(): { owner?: Owner | undefined } | undefined;
  /**
   * What launches carried, let go, each named: a probe stays in its app until the app next starts. `capturing`: the app
   * of a network capture that still runs, whose probe stays held with no holder to answer for it, as the capture's stop
   * lets it go.
   */
  letGo(capturing?: string): string[];
};

/**
 * A link an installed app opens: one of its URL schemes, a domain it opens web links of (an App Link's, with Android's
 * verification `state`), or an Android filter, as `scheme://host/path` with `*` for a path's rest.
 */
export type AppLink = { url: string; kind: 'scheme' | 'domain' | 'filter'; state?: string };

/** A project on this Mac: `scheme` is Xcode's, or the Gradle module; `configuration` is Xcode's, or the variant. */
export type BuildRequest = { project: string; scheme?: string; configuration?: string };

/** A build's kind, by the folder or file it is: what kind of device it is for. */
export type BuildKind = 'simulator' | 'iphone' | 'apk' | 'aab';

/** What a package says of the app in it: nothing where only its install reads it, as an Android App Bundle's. */
export type PackageInfo = { app?: string; name?: string; version?: string; build?: string };

/** Apps on a device; what a device cannot do answers UNSUPPORTED with the reason. */
export type AppManager = {
  /** The kinds of build this device installs, which the builds found on this Mac offer first. */
  readonly installs?: readonly BuildKind[];
  /** A launch's language stays with the app, as a condition to put back; else it lasts that launch. */
  readonly languageStays?: boolean;
  /** A grant resets the permission to ask, as a revoke does, and so takes away the answer the person gave. */
  readonly grantResets?: boolean;
  /** A launch can put the view probe in the app: `LaunchOptions.probe`. */
  readonly viewProbe?: boolean;
  /**
   * Installs the file, or several files of one app together where the device takes them (an APK with its `.dm` files
   * or split APKs), or the app a package holds (an Android App Bundle, an iOS `.zip` or archive); what it did and
   * answered on the device along the way, for the caller to keep in its answer. `allowed` is told the id the files
   * hold, read from them once all that can refuse here has passed and before anything reaches the device, and refuses
   * an app by throwing. `fetching` is told of a tool this Mac must download first, before it is, and refuses by throwing.
   * `older`: an older version goes over a newer one with the app's data kept, where the device asks to be told so.
   */
  install(
    path: string | string[],
    allowed?: (app: string) => unknown,
    fetching?: (what: string) => Promise<void>,
    older?: boolean,
  ): Promise<string[]>;
  /** What the file says of its app, with nothing sent to the device; one it cannot install is refused as by `install`. */
  packageInfo?(path: string): Promise<PackageInfo>;
  /** Builds a project for this device and installs it; the app's id. */
  buildAndInstall(request: BuildRequest): Promise<string>;
  uninstall(app: string): Promise<void>;
  clearData(app: string): Promise<void>;
  /** The app's data, into an empty folder on this Mac. */
  downloadData(app: string, to: string): Promise<void>;
  /** The folder's content becomes the app's data, with the app stopped. */
  replaceData(app: string, from: string): Promise<void>;
  /** Its files, preferences and copies of them one at a time, where the device opens an app's data. */
  readonly data?: AppData;
  listApps(all: boolean): Promise<AppEntry[]>;
  /** Each app's icon, as a picture file on this Mac, by its id: for a person's list, where the apps are on this disk. */
  icons?(): Promise<Record<string, string>>;
  /** What `listApps(false)` leaves out, said beside it, where that is more than a person would look for. */
  readonly notListed?: string;
  /**
   * The installed app's version and build, where one read tells them: else `listApps` has the version. `installed`:
   * what each install of it changes, whatever its version, as the time of it or the folder the system put it in.
   */
  appInfo?(app: string): Promise<{ version?: string; build?: string; installed?: string }>;
  /** Installed and running; `foreground` is told by the caller, which has the screen. */
  appState(app: string): Promise<Exclude<AppState, 'foreground'>>;
  /** What the answer says, where a grant or a revoke is less than its name. */
  permission(app: string, grant: boolean, service: string): Promise<string | undefined>;
  /** The app's scheduled jobs run now, or the one `job` names, past what they wait for; what each did, as read after. */
  runJobs?(app: string, job?: string): Promise<string>;
  launchWith(app: string, opts: LaunchOptions): Promise<void>;
  /** The links the installed app says it opens: its schemes, its domains, Android's filters and their verification. */
  links(app: string): Promise<AppLink[]>;
  /**
   * The app `openUrl(url, app)` opens a link in, as the device tells before it is sent; undefined where it cannot tell,
   * or no app would.
   */
  opener(url: string, app?: string): Promise<string | undefined>;
  /** A signal to the app's newest process, by its name (SIGTERM) or number; what the answer says. */
  signal?(app: string, signal: string): Promise<string>;
  /** Waits up to `ms` for the app's newest process to end: how it ended, or that it still runs. */
  awaitExit?(app: string, ms: number): Promise<string>;
};

/** A version with its build number, as a person names a build: `1.4.2 (318)`. None without a version. */
export const versionSaid = (of: { version?: string; build?: string } | undefined) =>
  of?.version && (of.build ? `${of.version} (${of.build})` : of.version);

/** The installed app's version and build where one read tells them, else the version its list gives; none it cannot read. */
export const installedApp = (apps: AppManager, app: string) =>
  (apps.appInfo
    ? apps.appInfo(app)
    : apps.listApps(false).then((all) => all.find((a) => a.id === app))
  ).catch(() => undefined);
