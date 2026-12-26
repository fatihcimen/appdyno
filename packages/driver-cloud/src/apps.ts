import { createHash } from 'node:crypto';
import { createReadStream, openAsBlob, statSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import {
  noteInAnswer,
  reportProgress,
  type AppEntry,
  type AppManager,
  type AppState,
  type BuildKind,
  type LaunchOptions,
} from '@appdyno/core';
import { DeviceError, type Platform } from '@appdyno/protocol';
import type { CloudHttp } from './http.js';
import { lacks } from './lacks.js';
import { at, LISTED_AS, textAt, type CloudService } from './service.js';
import type { CloudSession } from './session.js';

/** The id a build's file holds, read on this machine: undefined for a file that is no such build. */
export type AppIdOf = (path: string) => Promise<string | undefined>;

const BUILDS: Record<Platform, string> = { android: '.apk', ios: '.ipa' };
/** What of the builds found on this machine goes there: no `.app`, of a simulator or of an iPhone. */
const INSTALLS: Record<Platform, readonly BuildKind[]> = { android: ['apk'], ios: [] };
const UPLOAD_MS = 280_000;
const ASK_MS = 30_000;

/** Android's `queryAppState`, and iOS's, whose suspended app (2) is a running one: 0 or 1 is none that runs. */
const RUNNING_FROM = 2;

/** The permissions a word stands for, as `pm grant` takes them; each asked for apart, as an app declares only some. */
const PERMISSIONS: Record<string, string[]> = {
  camera: ['CAMERA'],
  microphone: ['RECORD_AUDIO'],
  location: ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION'],
  contacts: ['READ_CONTACTS', 'WRITE_CONTACTS'],
  notifications: ['POST_NOTIFICATIONS'],
  photos: ['READ_MEDIA_IMAGES', 'READ_MEDIA_VIDEO'],
};

export class CloudApps implements AppManager {
  constructor(
    private readonly http: CloudHttp,
    private readonly session: CloudSession,
    private readonly platform: Platform,
    private readonly idOf: AppIdOf,
  ) {}

  get installs() {
    return INSTALLS[this.platform];
  }

  /** The build to the service, unless it has that very file already, and a session with it: from here on it costs money. */
  async install(path: string | string[], allowed?: (app: string) => unknown): Promise<string[]> {
    const [file, ...more] = [path].flat();
    const wanted = BUILDS[this.platform];
    const { service } = this.http;
    if (!file || more.length > 0 || extname(file).toLowerCase() !== wanted)
      throw new DeviceError(
        'INVALID_ARGUMENT',
        `${service.name} takes one ${wanted} for this device`,
        this.platform === 'ios'
          ? 'export the archive for a development, ad hoc or enterprise profile: a .app is for a simulator'
          : 'build an APK that holds every split, as `gradlew assembleDebug` does',
      );
    const id = await this.idOf(file).catch(() => undefined);
    if (!id)
      throw new DeviceError(
        'INVALID_ARGUMENT',
        `${basename(file)} is no ${wanted} that can be read`,
      );
    await allowed?.(id);
    const customId = `${LISTED_AS}-${await digestOf(file)}`;
    const before = await this.earlier(customId);
    const size = `${(statSync(file).size / 1e6).toFixed(1)} MB`;
    const sent = `sent ${basename(file)} (${size}) to ${service.name}`;
    let said = `${service.name} has this file from an earlier upload: nothing was sent`;
    let app = before;
    if (!app) [app, said] = [await this.upload(file, size, customId), sent];
    const running = await this.start(app).catch(async (e: unknown) => {
      // one it still lists and no longer has: sent once more
      if (!before || !(e instanceof DeviceError) || e.code !== 'INVALID_ARGUMENT') throw e;
      said = sent;
      return this.start(await this.upload(file, size, customId));
    });
    return [said, `its video and logs: ${running.page} (session ${running.id})`];
  }

  private start(app: string) {
    reportProgress(`waiting for a device of ${this.http.service.name}`);
    return this.session.start(app);
  }

  private async earlier(customId: string) {
    const { service } = this.http;
    const { status, body } = await this.http.send('GET', service.earlier(customId), { ms: ASK_MS });
    return status < 400 ? service.appOf(body) : undefined;
  }

  private async upload(file: string, size: string, customId: string) {
    const { service } = this.http;
    const name = basename(file);
    reportProgress(`sending ${name} (${size}) to ${service.name}`);
    const form = formOf(service, await openAsBlob(file), name, customId);
    const answer = await this.http.rest('POST', service.upload.url, { body: form, ms: UPLOAD_MS });
    const app = service.appOf(answer);
    if (!app) throw new DeviceError('INTERNAL', `${service.name} took ${name} and named no app`);
    return app;
  }

  buildAndInstall(): Promise<never> {
    return Promise.reject(
      new DeviceError(
        'UNSUPPORTED',
        'nothing is built for a phone in the cloud here',
        'build it, then install the .apk or the signed .ipa',
      ),
    );
  }

  async uninstall(app: string) {
    await this.session.execute('mobile: removeApp', this.named(app));
  }

  async clearData(app: string) {
    if (this.platform === 'ios')
      throw lacks("an app's data is not cleared there", 'each install begins on a clean device');
    await this.session.execute('mobile: clearApp', this.named(app));
  }

  downloadData(): Promise<never> {
    return Promise.reject(lacks("an app's files are not read there"));
  }
  replaceData(): Promise<never> {
    return Promise.reject(lacks("an app's files are not written there"));
  }

  async listApps(all: boolean): Promise<AppEntry[]> {
    const answer = await this.session.execute(
      'mobile: listApps',
      this.platform === 'ios'
        ? {
            applicationType: all ? 'Any' : 'User',
            returnAttributes: ['CFBundleIdentifier', 'CFBundleName', 'CFBundleShortVersionString'],
          }
        : {},
    );
    if (typeof answer !== 'object' || answer === null) return [];
    if (this.platform === 'android' && !all)
      noteInAnswer("the system's apps are listed too: there they are not told from the others");
    return Object.entries(answer).map(([id, app]) => {
      const name = textAt(app, 'CFBundleName');
      const version = textAt(app, 'CFBundleShortVersionString') ?? textAt(app, 'versionName');
      return { id, ...(name && { name }), ...(version && { version }) };
    });
  }

  async appState(app: string): Promise<Exclude<AppState, 'foreground'>> {
    if (await this.isRunning(app)) return 'running';
    return (await this.session.execute('mobile: isAppInstalled', this.named(app))) === true
      ? 'stopped'
      : 'not_installed';
  }

  async isRunning(app: string) {
    const state = await this.session.execute('mobile: queryAppState', this.named(app));
    return typeof state === 'number' && state >= RUNNING_FROM;
  }

  async permission(app: string, grant: boolean, service: string): Promise<string | undefined> {
    if (this.platform === 'ios')
      throw lacks(
        'a permission is not given there',
        "answer the app's own prompt, as a person does",
      );
    const word = PERMISSIONS[service.toLowerCase()];
    const names = (word ?? [service]).map((n) =>
      n.includes('.') ? n : `android.permission.${n.toUpperCase()}`,
    );
    const answers = await Promise.allSettled(
      names.map((permissions) =>
        this.session.execute('mobile: changePermissions', {
          permissions,
          appPackage: app,
          action: grant ? 'grant' : 'revoke',
        }),
      ),
    );
    // an app asks for some of a word's permissions, and a device knows some: one that took is the word taken
    const refused = answers.flatMap((a) => (a.status === 'rejected' ? [a.reason as Error] : []));
    if (refused[0] && refused.length === answers.length) throw refused[0];
    return undefined;
  }

  async launchWith(app: string, { args, env, language, probe }: LaunchOptions) {
    if (probe) throw lacks('no probe is put in an app there');
    if (this.platform === 'android') {
      if (args?.length || Object.keys(env ?? {}).length > 0 || language)
        throw lacks('an app is not started with arguments or a language there', 'launch it plain');
      return this.launch(app);
    }
    const words = [
      ...(args ?? []),
      ...(language ? ['-AppleLanguages', `(${language})`, '-AppleLocale', language] : []),
    ];
    // one that runs is only brought to the front, with none of them
    await this.terminate(app);
    await this.session.execute('mobile: launchApp', {
      bundleId: app,
      arguments: words,
      environment: env ?? {},
    });
  }

  async launch(app: string) {
    await this.session.execute(
      this.platform === 'ios' ? 'mobile: launchApp' : 'mobile: activateApp',
      this.named(app),
    );
  }

  async terminate(app: string) {
    await this.session.execute('mobile: terminateApp', this.named(app));
  }

  async front() {
    if (this.platform === 'android') {
      const pkg = await this.session.execute('mobile: getCurrentPackage');
      return typeof pkg === 'string' ? pkg : undefined;
    }
    const app = at(await this.session.execute('mobile: activeAppInfo'), 'bundleId');
    return typeof app === 'string' ? app : undefined;
  }

  links(): Promise<never> {
    return Promise.reject(lacks('the links an app opens are not read there'));
  }

  /** The app a link was named with; with none the device picks, and does not say which. */
  opener(_url: string, app?: string) {
    return Promise.resolve(app);
  }

  private named(app: string) {
    return this.platform === 'ios' ? { bundleId: app } : { appId: app };
  }
}

function formOf(service: CloudService, file: Blob, name: string, customId: string) {
  const form = new FormData();
  for (const [field, value] of Object.entries(service.upload.fields(file, name, customId)))
    if (typeof value === 'string') form.append(field, value);
    else form.append(field, value, name);
  return form;
}

async function digestOf(file: string) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}
