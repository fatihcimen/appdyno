import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { encodePng, must } from '@appdyno/core';
import {
  ANDROID_HOME,
  ANDROID_WELCOME,
  ANDROID_WINDOWS,
  IOS_HOME,
  IOS_WELCOME,
} from './cloud-pages.js';

export const CLOUD_KEYS = { user: 'ada_fake1', key: 'fakeKey0123456789xyz' };

type Json = Record<string, unknown>;
type Reply = { status?: number; body: unknown };

/** A session of the fake's, as a test looks at it. */
export type CloudSession = {
  id: string;
  service: 'browserstack' | 'testmu';
  caps: Json;
  app: string;
  screen: 'home' | 'welcome';
  typed: string;
  settings: Json;
  /** How it ended: by a DELETE, by the service's own idle limit, or as its device went away. */
  ended?: 'deleted' | 'idle' | 'lost';
  verdicts: { status: string; reason: string }[];
  timer?: NodeJS.Timeout;
};

/** What a test makes go wrong, each as the service's own documentation words it. */
export type CloudTrouble = {
  /** `apps/errors`: the start of a session is refused with this message. */
  start?: string;
  /** The upload is refused, as a file that is no build is. */
  upload?: string;
  /** The app the service still lists is refused at the start, as one deleted since. */
  goneApp?: boolean;
  /** Sessions running already, of the plan's two. */
  running?: number;
  /** How long a session takes to start. */
  startMs?: number;
  /** A session begins and nobody hears of it: its connection drops, or a gateway before the service gives up. */
  unheard?: 'dropped' | 'gateway';
  /** How long the plan takes to say what room it has. */
  roomMs?: number;
  /** The next command to the device fails so, while its session runs on. */
  command?: { error: string; message: string };
  /** How many views stand around the screen's elements, one in the other. */
  deep?: number;
  /** The app does not leave its first screen, so that a flow fails. */
  stuck?: boolean;
};

const PARALLELS = 2;
const NO_SESSION = 'A session is either terminated or not started';

/**
 * The two services in one HTTP server: their REST calls and their hubs, a device behind them with one small app on it.
 * What it answers is as their documentation has it:
 * https://www.browserstack.com/docs/app-automate/api-reference/appium/apps (and `sessions`, `plan`, `devices`)
 * https://www.browserstack.com/docs/app-automate/appium/error-codes
 * https://www.testmuai.com/support/docs/upload-apps-on-real-device-cloud/ and its API's OpenAPI file
 * https://www.w3.org/TR/webdriver2/#errors
 */
export class FakeCloud {
  readonly sessions = new Map<string, CloudSession>();
  readonly uploads: { customId: string; file: string; bytes: number; app: string }[] = [];
  /** Each request, as `METHOD path`. */
  readonly requests: string[] = [];
  /** What `execute/sync` was asked, by its script. */
  readonly ran: { script: string; args: Json }[] = [];
  trouble: CloudTrouble = {};
  /** One second of the services' idle limits, in ms. */
  second = 1_000;
  private readonly server: Server;
  private count = 0;

  private constructor() {
    this.server = createServer((req, res) => void this.serve(req, res));
  }

  static async start() {
    const fake = new FakeCloud();
    await new Promise<void>((r) => fake.server.listen(0, '127.0.0.1', r));
    return fake;
  }

  get url() {
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  /** The sessions that still cost their owner money. */
  get open() {
    return [...this.sessions.values()].filter((s) => !s.ended);
  }

  async stop() {
    for (const s of this.sessions.values()) clearTimeout(s.timer);
    this.server.closeAllConnections();
    await new Promise((r) => this.server.close(r));
  }

  private async serve(req: IncomingMessage, res: ServerResponse) {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);
    const path = (req.url ?? '').split('?')[0] ?? '';
    const method = req.method ?? 'GET';
    this.requests.push(`${method} ${path}`);
    const { user, key } = CLOUD_KEYS;
    const allowed =
      req.headers.authorization === `Basic ${Buffer.from(`${user}:${key}`).toString('base64')}`;
    const said = allowed
      ? await this.answer(method, path, req, body)
      : { status: 401, body: 'HTTP Basic: Access denied.\n' };
    if (this.trouble.unheard && method === 'POST' && path.endsWith('/session')) {
      if (this.trouble.unheard === 'dropped') return void req.socket.destroy();
      Object.assign(said, { status: 504, body: '504 Gateway Time-out' });
    }
    const text = typeof said.body === 'string' ? said.body : JSON.stringify(said.body);
    res.writeHead(said.status ?? 200, {
      'content-type': typeof said.body === 'string' ? 'text/plain' : 'application/json',
    });
    res.end(text);
  }

  private answer(method: string, path: string, req: IncomingMessage, body: Buffer) {
    if (path.startsWith('/wd/hub/')) return this.hub(method, path.slice('/wd/hub'.length), body);
    if (path.startsWith('/app-automate/'))
      return this.browserstack(method, path.slice('/app-automate/'.length), req, body);
    return this.testmu(method, path, req, body);
  }

  private keep(req: IncomingMessage, body: Buffer, scheme: 'bs' | 'lt') {
    const form = formOf(req, body);
    const at = this.uploads.push({
      customId: form.fields.custom_id ?? '',
      file: form.name,
      bytes: form.bytes,
      app: scheme === 'bs' ? `bs://app${this.uploads.length}` : `lt://APP${this.uploads.length}`,
    });
    return must(this.uploads[at - 1], 'the upload');
  }

  private async browserstack(
    method: string,
    path: string,
    req: IncomingMessage,
    body: Buffer,
  ): Promise<Reply> {
    if (path === 'upload') {
      if (this.trouble.upload) return { status: 422, body: { error: this.trouble.upload } };
      const { app, customId } = this.keep(req, body, 'bs');
      return { body: { app_url: app, custom_id: customId, shareable_id: `ada/${customId}` } };
    }
    const [what, id] = path.split('/');
    if (what === 'recent_apps') {
      const known = this.uploads.filter((u) => u.customId === id && u.app.startsWith('bs:'));
      if (known.length === 0) return { body: { message: 'No results found' } };
      return {
        body: known.map((u) => ({
          app_name: u.file,
          app_version: '1.0',
          app_url: u.app,
          app_id: u.app.slice('bs://'.length),
          uploaded_at: '2026-12-26 09:00:00 UTC',
          custom_id: u.customId,
        })),
      };
    }
    if (path === 'devices.json')
      return {
        body: [
          { os: 'ios', os_version: '26', device: 'iPhone 17', realMobile: true },
          { os: 'android', os_version: '16.0', device: 'Google Pixel 9', realMobile: true },
          { os: 'android', os_version: '15.0', device: 'Samsung Galaxy S25', realMobile: true },
        ],
      };
    if (path === 'plan.json') {
      if (this.trouble.roomMs) await new Promise((r) => setTimeout(r, this.trouble.roomMs));
      return {
        body: {
          automate_plan: 'App Automate',
          parallel_sessions_running: this.running('browserstack'),
          team_parallel_sessions_max_allowed: PARALLELS,
          parallel_sessions_max_allowed: PARALLELS,
          queued_sessions: 0,
          queued_sessions_max_allowed: PARALLELS,
        },
      };
    }
    const s = what === 'sessions' && this.sessions.get((id ?? '').replace('.json', ''));
    if (!s) return { status: 404, body: { message: `Session not found: ${method}` } };
    const page = `https://app-automate.browserstack.com/builds/b1/sessions/${s.id}`;
    return {
      body: {
        automation_session: {
          hashed_id: s.id,
          status: s.ended ? 'done' : 'running',
          browser_url: page,
          public_url: `${page}?auth_token=aaaaaaaaaaaaaaaa`,
        },
      },
    };
  }

  private running(service: CloudSession['service']) {
    return this.trouble.running ?? this.open.filter((s) => s.service === service).length;
  }

  private testmu(method: string, path: string, req: IncomingMessage, body: Buffer): Reply {
    const id = path.split('/').at(-1) ?? '';
    if (path === '/app/upload/realDevice') {
      if (this.trouble.upload) return { status: 415, body: { message: this.trouble.upload } };
      const { app, customId, file } = this.keep(req, body, 'lt');
      const app_id = app.slice('lt://'.length);
      return { body: { app_id, name: file, type: 'android', app_url: app, custom_id: customId } };
    }
    if (path.startsWith('/app/custom_id/'))
      return {
        body: this.uploads
          .filter((u) => u.customId === id && u.app.startsWith('lt:'))
          .map((u) => ({ app_id: u.app.slice('lt://'.length), name: u.file, custom_id: id })),
      };
    if (path === '/mobile-automation/api/v1/list')
      return {
        body: [
          {
            deviceId: 'd1',
            deviceName: 'Pixel 9',
            platformName: 'android',
            platformVersion: '16',
            deviceStatus: 'Available',
          },
          {
            deviceId: 'd2',
            deviceName: 'iPhone 17',
            platformName: 'ios',
            platformVersion: '26',
            deviceStatus: 'Busy',
          },
        ],
      };
    if (path === '/mobile-automation/api/v1/org/concurrency')
      return {
        body: {
          data: {
            max_concurrency: PARALLELS,
            max_queue: 150,
            queued: 0,
            running: this.running('testmu'),
          },
          status: 'success',
        },
      };
    return {
      status: 404,
      body: { message: `Either resource not found or already deleted: ${method}`, status: 'fail' },
    };
  }

  private async hub(method: string, path: string, body: Buffer): Promise<Reply> {
    const given = (body.length > 0 ? JSON.parse(body.toString()) : {}) as Json;
    if (path === '/session') return this.begin(given);
    const [, id = '', call = ''] = /^\/session\/([^/]+)\/?(.*)$/.exec(path) ?? [];
    const s = this.sessions.get(id);
    if (!s || s.ended) {
      const why =
        s?.ended === 'idle'
          ? '[BROWSERSTACK_IDLE_TIMEOUT] Session timed out due to inactivity for configured time interval (default: 90 secs)'
          : NO_SESSION;
      return failed(404, 'invalid session id', why);
    }
    this.idle(s);
    if (method === 'DELETE' && !call) {
      this.end(s, 'deleted');
      return { body: { value: null } };
    }
    const { command } = this.trouble;
    delete this.trouble.command;
    if (command) return failed(500, command.error, command.message);
    return this.device(s, method, call, given);
  }

  private async begin(given: Json): Promise<Reply> {
    const caps = ((given.capabilities as Json).alwaysMatch ?? {}) as Json;
    const service = caps['bstack:options'] ? 'browserstack' : 'testmu';
    const options = (caps['bstack:options'] ?? caps['LT:Options']) as Json;
    const app = String(caps['appium:app'] ?? options.app);
    if (this.trouble.startMs) await new Promise((r) => setTimeout(r, this.trouble.startMs));
    if (this.trouble.goneApp) {
      this.trouble.goneApp = false;
      return failed(
        500,
        'session not created',
        `[BROWSERSTACK_APP_DELETED] The app ${app} has been deleted`,
      );
    }
    if (this.trouble.start) return failed(500, 'session not created', this.trouble.start);
    const id = `s${++this.count}`;
    const s: CloudSession = {
      id,
      service,
      caps,
      app,
      screen: 'home',
      typed: '',
      settings: {},
      verdicts: [],
    };
    this.sessions.set(id, s);
    this.idle(s);
    const own = isIos(s) ? { bundleId: SHOP } : { appPackage: SHOP };
    return {
      body: {
        value: { sessionId: id, capabilities: { platformName: caps.platformName, ...own } },
      },
    };
  }

  /**
   * The service's own idle limit or Appium's, whichever is first, begun again at each request. Appium's is 60 s unless
   * the session asks for another, which TestMu documents too:
   * https://www.testmuai.com/support/docs/desired-capabilities-in-appium/
   */
  private idle(s: CloudSession) {
    clearTimeout(s.timer);
    const options = (s.caps['bstack:options'] ?? s.caps['LT:Options']) as Json;
    const appiums = s.caps['appium:newCommandTimeout'] ?? options.newCommandTimeout ?? 60;
    const seconds = Math.min(Number(options.idleTimeout ?? 90), Number(appiums));
    s.timer = setTimeout(() => this.end(s, 'idle'), seconds * this.second);
    s.timer.unref();
  }

  end(s: CloudSession, how: NonNullable<CloudSession['ended']>) {
    clearTimeout(s.timer);
    s.ended ??= how;
  }

  private device(s: CloudSession, method: string, call: string, given: Json): Reply {
    const ok = (value: unknown = null) => ({ body: { value } });
    const [w, h] = isIos(s) ? [402, 874] : [1080, 2424];
    if (call === 'source') return ok(this.source(s));
    if (call === 'window/rect') return ok({ x: 0, y: 0, width: w, height: h });
    if (call === 'orientation') return ok(method === 'GET' ? 'PORTRAIT' : null);
    if (call === 'appium/settings') return ok(void (s.settings = given.settings as Json));
    if (call === 'screenshot') return ok(encodePng(GREY).toString('base64'));
    if (call === 'actions') return ok(this.touch(s, given));
    if (call === 'element/active') return ok({ 'element-6066-11e4-a52e-4f735466cecf': 'e1' });
    if (call === 'element/e1/clear') return ok(void (s.typed = ''));
    if (call === 'element/e1/value') return ok(void (s.typed += String(given.text)));
    if (call === 'element/e1/text' || call === 'element/e1/attribute/value') return ok(s.typed);
    if (call === 'execute/sync')
      return this.execute(s, String(given.script), (given.args as Json[])[0] ?? {});
    return failed(404, 'unknown command', `The requested resource could not be found: ${call}`);
  }

  /**
   * What lies deeper than `snapshotMaxDepth` is left out, with no word of it: 50 on iOS and 70 on Android unless asked.
   * https://appium.github.io/appium-xcuitest-driver/latest/reference/settings/
   */
  private source(s: CloudSession) {
    const most = Number(s.settings.snapshotMaxDepth ?? (isIos(s) ? 50 : 70));
    if ((this.trouble.deep ?? 0) < most) return this.page(s);
    return this.page(s).replace(/(<(\S+(?:FrameLayout|Window)) [^>]*>)[^]*<\/\2>/, '$1</$2>');
  }

  private page(s: CloudSession) {
    if (isIos(s)) return s.screen === 'home' ? IOS_HOME : IOS_WELCOME;
    return s.screen === 'home' ? ANDROID_HOME(s.typed) : ANDROID_WELCOME(s.typed);
  }

  /** A tap on Sign in opens the welcome screen. */
  private touch(s: CloudSession, given: Json) {
    const fingers = given.actions as { actions: { type: string; y?: number }[] }[];
    const y = fingers[0]?.actions.find((a) => a.type === 'pointerMove')?.y ?? 0;
    const [top, bottom] = isIos(s) ? [320, 370] : [600, 720];
    if (y >= top && y <= bottom && !this.trouble.stuck) s.screen = 'welcome';
    return null;
  }

  private execute(s: CloudSession, script: string, args: Json): Reply {
    const ok = (value: unknown = null) => ({ body: { value } });
    this.ran.push({ script, args });
    const hook = /^(?:browserstack_executor|lambda-hook): (.*)$/.exec(script)?.[1];
    if (hook) {
      const { status, reason, remark } = (
        JSON.parse(hook) as { arguments: { status: string; reason?: string; remark?: string } }
      ).arguments;
      s.verdicts.push({ status, reason: reason ?? remark ?? '' });
      return ok();
    }
    switch (script) {
      case 'mobile: listWindows':
        return ok(s.screen === 'home' ? ANDROID_WINDOWS : ANDROID_WINDOWS.slice(0, 1));
      case 'mobile: getCurrentPackage':
        return ok(SHOP);
      case 'mobile: activeAppInfo':
        return ok({ pid: 412, bundleId: SHOP, name: 'Shop' });
      case 'mobile: queryAppState':
        return ok(4);
      case 'mobile: listApps':
        return ok({ [SHOP]: { versionName: '1.0', CFBundleShortVersionString: '1.0' } });
      case 'mobile: launchApp':
      case 'mobile: activateApp':
      case 'mobile: terminateApp':
      case 'mobile: clearApp':
        s.screen = 'home';
        s.typed = '';
        return ok(true);
      case 'mobile: getDeviceTime':
        return ok('2026-12-26T09:00:00+00:00');
      case 'mobile: deviceInfo':
        return ok({ realDisplaySize: '1080x2424', displayDensity: 420 });
      case 'mobile: shell':
        return failed(500, 'unknown error', 'adb_shell is not allowed on this server');
      default:
        return ok();
    }
  }
}

const SHOP = 'com.example.shop';
const GREY = { width: 2, height: 2, channels: 4 as const, data: Buffer.alloc(16, 200) };
const isIos = (s: CloudSession) => String(s.caps.platformName).toLowerCase() === 'ios';

/** A WebDriver failure: https://www.w3.org/TR/webdriver2/#errors */
const failed = (status: number, error: string, message: string): Reply => ({
  status,
  body: { value: { error, message, stacktrace: '' } },
});

/** The fields and the one file of a multipart form. */
function formOf(req: IncomingMessage, body: Buffer) {
  const boundary = /boundary=(.+)$/.exec(req.headers['content-type'] ?? '')?.[1] ?? '';
  const fields: Record<string, string> = {};
  let name = '';
  let bytes = 0;
  for (const part of body.toString('latin1').split(`--${boundary}`)) {
    const [head = '', ...rest] = part.split('\r\n\r\n');
    const text = rest.join('\r\n\r\n').replace(/\r\n$/, '');
    const field = /name="([^"]+)"/.exec(head)?.[1];
    const file = /filename="([^"]*)"/.exec(head)?.[1];
    if (file !== undefined) [name, bytes] = [file, text.length];
    else if (field) fields[field] = text;
  }
  return { fields, name, bytes };
}
