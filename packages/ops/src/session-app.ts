/**
 * The app a session drives: which one is selected, and whether it left the front by an action of ours or by its own end,
 * which its process tells.
 */
export class DrivenApp {
  // what tells a death from a leave: written only by what knows which it was
  private app: string | undefined;
  private started: string | undefined;
  private left = false;
  private pid: string | undefined;

  constructor(app: string | undefined) {
    this.app = app;
  }

  /** The app this session drives, if one is selected. */
  get appId() {
    return this.app;
  }

  private last: { app: string; launched: boolean } | undefined;

  /** The app a call that names none means: the selected one, else the one launched, built or installed here last. */
  get meantApp() {
    return this.app ?? this.last?.app;
  }

  /**
   * The app an input is held to where the use of other apps is off: the selected one, else the one launched here last.
   * One that was only installed was opened by nobody.
   */
  get openedApp() {
    return this.app ?? (this.last?.launched ? this.last.app : undefined);
  }

  /** What `meantApp` is by with no app selected, for a command line's next process. */
  get lastApp() {
    return this.app === undefined ? this.last : undefined;
  }

  /**
   * `app` was launched or installed here: with none selected, the calls after mean it. An install takes no launched
   * app's place, as the package of an app's own tests is installed after the app.
   */
  mean(app: string, launched: boolean) {
    if (launched || !this.last) this.last = { app, launched };
  }

  /** `app` was uninstalled: with none selected, no call means it. */
  gone(app: string) {
    if (this.last?.app === app) this.last = undefined;
  }

  /** Selects the app this session drives, or none. */
  select(app: string | undefined) {
    if (app === undefined) this.last = undefined;
    // one a launch started over it is in front on purpose
    if (this.started && this.started !== app) this.left = true;
    this.watch(app);
  }

  /** The app whose end is looked for: the one a launch started last, until it is left on purpose, else the selected. */
  get watchedApp() {
    return this.started ?? this.app;
  }

  private watch(app: string | undefined, started?: string) {
    const was = this.watchedApp;
    this.app = app;
    this.started = started;
    if (this.watchedApp !== was) this.pid = undefined;
  }

  /** The app was left on purpose (a key, Settings, another app, a stop): out of the front, it did not crash. */
  get leftApp() {
    return this.left;
  }

  /** The app was left on purpose, or, with `false`, is in front again; `started`: the app a launch starts. */
  leftTheApp(left = true, started?: string) {
    this.left = left;
    this.watch(this.app, started);
  }

  /** The watched app's process when last looked: another one means it went down and came back. */
  get appPid() {
    return this.pid;
  }

  /** The process `app` was found with, kept where it is the one watched. */
  sawProcess(app: string, pid: string | undefined) {
    if (app === this.watchedApp) this.pid = pid;
  }

  /** The next action asks for the app's process again: it may start anew. `ended`: the app an action of ours ended. */
  forgetProcess(ended?: string) {
    if (ended !== undefined && ended === this.watchedApp) this.leftTheApp();
    this.pid = undefined;
  }
}
