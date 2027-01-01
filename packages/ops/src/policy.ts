import { readFileSync } from 'node:fs';
import { delimiter, resolve } from 'node:path';
import { cutAt, must, SETTINGS_APP } from '@appdyno/core';
import type { Platform } from '@appdyno/protocol';
import { bracketsHidden, elementsHidden, encodedHidden, partsHidden } from './hidden-form.js';
import { CREDENTIAL, credentialKey, MIXED, NO_CREDENTIAL, stringsHidden } from './hidden-json.js';
import { shapesHidden, type Hidden, type Named } from './hidden-values.js';
import { ToolError } from './tool.js';

/** What this server may do; set by its command line, never by a tool call. */
export type Policy = {
  /**
   * What becomes of a call that loses data, runs the project's own scripts, sends a request again or changes whom the
   * device trusts: with none it goes ahead, and its answer says what it cost. `person`, `--ask`: a person is asked first.
   * `nobody`: refused where no flag allows it, as over HTTP, whose caller would answer its own question, and `--locked`.
   * A function is read at each call, as the Mac app's switch may be turned while the server runs. Read by `asksOf`.
   */
  asks?: 'person' | 'nobody' | (() => 'person' | undefined);
  /** Device serials this server may drive (a pattern); others are listed but refused. */
  devices?: RegExp;
  /** Apps that may be launched and stopped; empty: any. */
  apps: string[];
  /**
   * Whether other apps than the selected one, and the home screen, may be touched, where `apps` lists none: read at each
   * input, as the Mac app's switch may be turned while the server runs; `false`, `--no-other-apps`. None: they may.
   */
  otherApps?: false | (() => boolean);
  /**
   * Links `open_link` may open, and opens with nothing asked. None: a web link, Settings' own, and a scheme the selected
   * app says it opens; any other asks the person.
   */
  urls?: RegExp;
  /**
   * A rule may send requests to any host: a rule a person saved in their own window, whose Save is the permission. No
   * flag gives it, and no server, flow or scenario file has it: those send only to this Mac, its network and `urls`.
   */
  sendsAnywhere?: true;
  /**
   * An install may put an older version over a newer one, its data kept, where the device can: a person who compares two
   * builds in their own window gave both. No flag gives it: a call may have named the wrong file, and is refused one.
   */
  installsOlder?: true;
  /** The home key leaves the app: off where nothing may leave it. */
  allowHome: boolean;
  /** Texts never typed, set on the clipboard or shown back (a test account's secrets). */
  secrets: string[];
  /**
   * What hides, in what a network capture shows, the value of each header and field the project's `.appdyno/redact`
   * lists, read once as the server starts: a file, as the allow lists are flags, that no call changes.
   */
  named?: Named;
  /**
   * Where what loses data goes ahead with no question asked: on simulators and emulators, or on every device. Given as
   * `virtual`, a phone's data is not lost at all, asked or not.
   */
  allowDataLoss?: 'virtual' | 'all';
  /**
   * Where an input on the system's own power, emergency or erase controls, or one that places a call, goes ahead: with
   * none, on simulators and emulators, and a phone's are left to a person.
   */
  allowPower?: 'virtual' | 'all';
  /**
   * `manage_app build_and_run` runs a project's own build on this Mac with no question asked, and `debug_app evaluate`
   * an expression in a simulator's app, which is a process of this Mac: `--allow-build`. A launch's environment that
   * loads a library into the app goes in by it alone (`checkEnv`).
   */
  allowBuild?: boolean;
  /** A phone of a device service, billed by the minute, may be driven: `--allow-cloud`. */
  allowCloud?: boolean;
  /** Folders a tool call may write in beside the project's and the state folder's for what tools make: `--allow-write`. */
  writeDirs?: string[];
  /** An address of this Mac's that appdyno's network proxy listens on beside its loopback: `--proxy-address`. */
  proxyAddress?: string;
  /** The one device's address that the proxy takes on `proxyAddress`: `--proxy-client`. */
  proxyClient?: string;
  /** `--locked`: what loses data, a build or a flow's preparation, and a script run in a web page are off, asked of nobody. */
  locked?: boolean;
  /** `--no-passcode`: no device passcode is saved, and none saved unlocks a device. `--locked` is that too. */
  passcode?: boolean;
  /**
   * How many devices of a platform the pool may grow to where a lease finds none free, a copy made like the others:
   * `--pool-max`. With none, a lease makes none.
   */
  poolMax?: number;
};

export const DEFAULT_POLICY: Policy = { apps: [], allowHome: true, secrets: [] };

/** The folders `--allow-write` gave, and those of APPDYNO_ALLOW_WRITE, which lists them as PATH does. */
export const writeDirsOf = (given: string[] = [], env: NodeJS.ProcessEnv = process.env) =>
  [...given, ...(env.APPDYNO_ALLOW_WRITE ?? '').split(delimiter)]
    .filter(Boolean)
    .map((d) => resolve(d));

/** The account names and keys of device services, by the variables the services' own documentation reads them from. */
export const serviceKeys = (env: NodeJS.ProcessEnv = process.env) =>
  [
    env.BROWSERSTACK_USERNAME,
    env.BROWSERSTACK_ACCESS_KEY,
    env.LT_USERNAME,
    env.LT_ACCESS_KEY,
  ].filter((x) => x !== undefined);

/**
 * The texts never shown back: a device service's keys, what a program gave, APPDYNO_SECRETS's, a,b, and each line of
 * the file APPDYNO_SECRETS_FILE names, where a secret may hold a comma. A file that cannot be read stops the start: a server
 * that went on with none of them hidden would show them all. The longest first, so that one that holds another is
 * hidden whole.
 */
export function secretsOf(
  env: NodeJS.ProcessEnv = process.env,
  given: string | string[] = [],
): string[] {
  const listed = (env.APPDYNO_SECRETS ?? '').split(',').map((x) => x.trim());
  const file = env.APPDYNO_SECRETS_FILE;
  const lines = file ? secretLines(file) : [];
  // a line of spaces alone is no secret: hidden, it would take every space out of every answer
  return [
    ...new Set([given, listed, lines, serviceKeys(env)].flat().filter((x) => x.trim() !== '')),
  ].sort((a, b) => b.length - a.length);
}

/**
 * What hides texts in `secrets` for a while, each until the function it returns is called; one listed already is left
 * alone. A text two hide at once, as one file's secrets on two devices together, stays hidden until both have ended.
 */
export function hiding(secrets: string[]) {
  const held = new Map<string, number>();
  return (values: string[]) => {
    const added = values.filter((v) => held.has(v) || !secrets.includes(v));
    for (const v of added) {
      if (!held.has(v)) secrets.push(v);
      held.set(v, (held.get(v) ?? 0) + 1);
    }
    return () => {
      for (const v of added) {
        const left = (held.get(v) ?? 1) - 1;
        if (left > 0) held.set(v, left);
        else {
          held.delete(v);
          secrets.splice(secrets.indexOf(v), 1);
        }
      }
    };
  };
}

function secretLines(file: string) {
  try {
    return readFileSync(file, 'utf8').split(/\r?\n/);
  } catch (e) {
    throw new Error(`APPDYNO_SECRETS_FILE: cannot read ${file}: ${(e as Error).message}`, {
      cause: e,
    });
  }
}

/**
 * What a picture or a video's answer says where secrets are listed: they are hidden in text, and a picture is the
 * screen as it was. Only a report's own pictures are painted over.
 */
export const picturesHideNothing = (policy: Policy, what = 'picture') =>
  policy.secrets.length > 0
    ? `\nlisted secrets are hidden in text only: this ${what} shows the screen as it was`
    : '';

/** Schemes that reach the device's files, other components or code, not a page or an app screen. */
const UNSAFE_SCHEME = /^(file|content|intent|javascript|data|android-app|jar):/i;

/**
 * Links that open Settings, at a page or at an app's: iOS's prefs and App-prefs (a simulator opens App-prefs), and what
 * Android's VIEW could take to it. Each is Settings, an app of its own, whatever the page.
 */
export const SETTINGS_LINK =
  /^((app-)?prefs|app-settings|settings-navigation|package|android\.settings\.[\w.]*):/i;

/** Links that place a call, or ask to: the phone's and FaceTime's. */
export const CALL_LINK = /^(tel|telprompt|facetime|facetime-audio):/i;

/** Links that act by themselves in place of opening an app at a screen: one installs an app, the others run a shortcut. */
export const ACTING_LINK = /^(itms-services|shortcuts(-production)?|workflow):/i;

/** A link's scheme, in lower case: `myapp` of `MyApp://open`. */
export const schemeOf = (url: string) =>
  /^([a-z][a-z0-9+.-]*):/i.exec(url.trim())?.[1]?.toLowerCase();

/** What a person does to allow what this server refuses by its flag: no call changes one. */
export const byPerson = (how: string) =>
  `the person who runs this server allows it ${how}, and no call can`;

/** The refusal of a device the allow list leaves out. */
export const notAllowed = (serial: string) =>
  new ToolError(
    `${serial} is not allowed on this server`,
    'POLICY_DENIED',
    byPerson('by --allow-devices'),
  );

/** Under --no-home no tool opens Settings: it leaves the app. */
export const noSettings = () =>
  new ToolError(
    'Settings is off on this server: the app may not be left',
    'POLICY_DENIED',
    byPerson('by starting it without --no-home'),
  );

/** Variables by which the system's loader puts a library in an app, or in a service that the app starts. */
const LOADS_CODE = /^(__XPC_)?DYLD_/;

/**
 * An environment a caller gives an app loads no library into it: a simulator's app is a process of this Mac, so that
 * would run any file here as this user. `--allow-build`, which says what may run here, lets it. The probes appdyno puts
 * in itself go in below this, by the driver.
 */
export function checkEnv(policy: Policy, env: Record<string, string> = {}) {
  const name = Object.keys(env).find((k) => LOADS_CODE.test(k));
  if (!name) return;
  checkLocked(policy, `${name}, which loads code into the app,`);
  if (!policy.allowBuild)
    throw new ToolError(
      `${name} loads code into the app, which on a simulator runs on this Mac`,
      'POLICY_DENIED',
      `a probe is put in by launch_app probe or capture_network via probe; ${byPerson('by --allow-build (APPDYNO_ALLOW_BUILD=1)')}`,
    );
}

/**
 * Under --no-home no tool launches Settings either, known by its id on any platform, as a first call's is before the
 * device is. `env`: what the caller gives the app, which `checkEnv` holds.
 */
export function checkLaunch(policy: Policy, pkg: string, env?: Record<string, string>): string {
  if (!policy.allowHome && Object.values(SETTINGS_APP).includes(pkg)) throw noSettings();
  checkEnv(policy, env);
  return pkg;
}

/** Under --allow-apps Settings is an app like any other: it opens, by any route, only with its own id on the list. */
export function checkSettings(policy: Policy, platform: Platform) {
  const settings = SETTINGS_APP[platform];
  if (policy.apps.length > 0 && !policy.apps.includes(settings))
    throw new ToolError(
      `Settings is an app of its own, ${settings}, and not an allowed one (${policy.apps.join(', ')})`,
      'POLICY_DENIED',
      byPerson(`by adding ${settings} to --allow-apps`),
    );
}

/** Under either, nothing drives the device's Settings app, as a condition or a CA that only a hand there sets would. */
export function checkInSettings(policy: Policy, platform: Platform) {
  if (!policy.allowHome) throw noSettings();
  checkSettings(policy, platform);
}

export function checkUrl(policy: Policy, url: string, platform: Platform): string {
  const u = url.trim();
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u))
    throw new ToolError('give a link with its scheme (https://… or app://…)', 'INVALID_ARGUMENT');
  if (UNSAFE_SCHEME.test(u))
    throw new ToolError(
      `this scheme is not opened: ${must(u.split(':')[0], 'its scheme')}`,
      'POLICY_DENIED',
    );
  if (policy.urls && !policy.urls.test(u))
    throw new ToolError(
      "this link is not on this server's allow list",
      'POLICY_DENIED',
      byPerson('by --allow-urls'),
    );
  if (SETTINGS_LINK.test(u)) {
    if (!policy.allowHome) throw noSettings();
    checkSettings(policy, platform);
  }
  return u;
}

/** Where an app's id is found, and how one is held: what a call that names no app, with none selected, is to do. */
export const NO_APP_HINT =
  'manage_app list names the installed apps by id; use_device with app selects one for the calls after';

/** An app's id; anything else is what a person calls it. */
export const APP_ID = /^[\w-]+(\.[\w-]+)+$/;

export function checkApp(policy: Policy, pkg: string): string {
  if (policy.apps.length > 0 && !policy.apps.includes(pkg))
    throw new ToolError(
      `${pkg} is not an allowed app (${policy.apps.join(', ')})`,
      'POLICY_DENIED',
      byPerson('by --allow-apps'),
    );
  return pkg;
}

/** Under --locked `what` is refused before anything asks a person: a client that answers by itself is no person. */
export function checkLocked(policy: Pick<Policy, 'locked'>, what: string) {
  if (policy.locked)
    throw new ToolError(
      `${what} is off on this server: it was started with --locked`,
      'POLICY_DENIED',
      byPerson('by starting it without --locked'),
    );
}

/**
 * A new simulator's id is not known before it is made, so no allow list names it: none is made only to be refused, by
 * `manage_simulator create` or the hub's New Simulator alike.
 */
export function checkCreate(policy: Policy) {
  if (policy.devices)
    throw new ToolError(
      'create is off while this server has a device allow list',
      'POLICY_DENIED',
      byPerson('by starting it without --allow-devices'),
    );
}

/**
 * What a log may hold that nobody listed: tokens by their shape or by the word in front of them, which may end a longer
 * key (`access_token`, `accessToken`, `client_secret`, `secret_key_base`). A quoted value is hidden to its closing
 * quote, past any it holds as `\"`, an object to its closing brace (`"token": {"value": …}`); a header's unquoted value
 * to the end of its line, as a Cookie holds many. A link's password, and its `code` or `sig` as a parameter of their
 * own; as a key of their own only with a value long, mixed and undotted as a credential is: `statusCode: 200`,
 * `"code": "E_NOT_FOUND"` and `code: com.example.app2.Main` are ordinary.
 */
const LOG_SECRETS: Hidden = [
  [
    /((?:authorization|cookie)["']?\s*[:=]\s*)(?:(["'])(?:\\.|(?!\2)[^\r\n])*\2?|[^\r\n]*)/gi,
    '$1$2•••$2',
  ],
  [/\bbearer\s+[A-Za-z0-9._~+/-]{8,}=*/gi, 'Bearer •••'],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+/g, '•••'],
  [
    new RegExp(
      `(${CREDENTIAL})(["']?\\s*[:=]\\s*)(?:(["'])(?:\\\\.|(?!\\3)[^\\r\\n])*\\3?|\\{[^{}\\r\\n]*\\}|(?!(?:${NO_CREDENTIAL})(?:[\\s,;&"'}\\])]|$))[^\\s,;&"'}\\])]+)`,
      'gi',
    ),
    '$1$2$3•••$3',
  ],
  // an error's name, upper case and underscores, is what a log is read for
  [
    new RegExp(`((?<![\\w-])(?:[Cc]ode|CODE|[Ss]ig|SIG)["']?\\s*[:=]\\s*)(["']?)${MIXED}\\2`, 'g'),
    '$1$2•••$2',
  ],
  [/\bAIza[\w-]{35}(?![\w-])/g, '•••'],
  // Figma's personal access token, by its prefix
  [/(?<![\w-])figd_[\w-]+/g, '•••'],
  [/((?:[?&]|&amp;)(?:code|sig)=)[^\s&#"']+/gi, '$1•••'],
  [/(:\/\/[^\s/:@]+:)[^\s/@]+@/g, '$1•••@'],
];

/** A credential's key in a body that is JSON, where the project's list names no more of them. */
const KEY = credentialKey();

/** A header of cookies that has more than one line, as a file holds several of one name: each is a cookie's own. */
const COOKIES = /^(?:set-)?cookie:[^\r\n]*(?:\r?\n[^\s=:]+=[^\r\n]*)+/i;

/** A text with each rule's matches hidden, one rule after another. */
const hidden = (rules: Hidden, s: string) =>
  rules.reduce((acc, [re, to]) => acc.replace(re, to), s);

/** As `redact`, and hides what looks like a credential: for logs, which nobody wrote for an agent's eyes. */
export const redactLog = (policy: Policy, s: string) => hidden(LOG_SECRETS, redact(policy, s));

/** A path of three names or more, as an error says it. */
const LONG_PATH = /(?<![\w:/])(?:\/[^/\s'"`,;:]+){3,}/g;

/**
 * The first line of an error nobody foresaw, as an answer may hold it: what it is, for an agent that cannot read the
 * server's log, with what looks like a credential hidden and each long path by its last two names, as the others are
 * this Mac's and its person's.
 */
export function unforeseen(e: unknown) {
  const said = (e instanceof Error ? e.message : String(e)).split('\n')[0]?.trim() ?? '';
  const short = said.replace(LONG_PATH, (p) => `…/${p.split('/').slice(-2).join('/')}`);
  return cutAt(redactLog(DEFAULT_POLICY, short), 200);
}

/**
 * As `redactLog`, and hides all that a credential's key holds in a body that is JSON or a form sent in parts
 * (`partsHidden`), under a name in brackets (`bracketsHidden`) and in an element of XML (`elementsHidden`), what the
 * project's own list names and what is a secret by its shape, a card's number and an e-mail address, and each of them in
 * a value that is percent-encoded (`encodedHidden`) and in a string of JSON by the text it holds (`stringsHidden`): for
 * a captured request's address, headers and bodies alone, which hold what a person sent to a server. A log, a screen, a
 * web page's text and an app's data keep `redactLog`'s rules: an agent that typed an address in a form must read it back
 * there.
 */
export const redactNetwork = (policy: Policy, s: string) => {
  const { named = [] } = policy;
  const key = named.key ?? KEY;
  const clean = (text: string): string => {
    const told = redact(policy, text).replace(COOKIES, (all) =>
      all.replace(/\n[^\r\n]+/g, '\n•••'),
    );
    return stringsHidden(partsHidden(told, key), clean, (rest) =>
      shapesHidden(
        hidden(named, hidden(LOG_SECRETS, elementsHidden(bracketsHidden(rest, key), key))),
      ),
    );
  };
  return clean(encodedHidden(s, clean));
};

/** Hides every secret in a text shown to the agent. */
export const redact = (policy: Policy, s: string) =>
  policy.secrets.reduce((acc, secret) => (secret ? acc.split(secret).join('•••') : acc), s);
