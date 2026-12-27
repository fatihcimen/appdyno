import { callAsk, callYes, onLine } from '@appdyno/core';
import { byPerson, checkLocked, type Policy } from './policy.js';
import type { Session } from './session.js';
import { ToolError } from './tool.js';

/**
 * What loses what a person may want, by op and action whatever the platform: what it asks, and what is lost. Each goes
 * ahead only on a person's yes, or by the flag a person put in the server's own command line.
 */
export const DATA_LOSS = {
  'manage_app uninstall': (app: string) => [
    `Uninstall ${app}`,
    'The app and all it keeps there are lost for good',
  ],
  'manage_app clear': (app: string) => [
    `Clear the data of ${app}`,
    'All it keeps there is lost for good',
  ],
  'transfer_files push': (app: string) => [
    `Replace the data of ${app} with a folder's`,
    'All it keeps there now is lost for good',
  ],
  'manage_app revoke': (app: string, service = '') => [
    `Revoke ${service} from ${app}`,
    'The permission it was given is lost until it is granted again',
  ],
  'manage_app grant': (app: string, service = '') => [
    `Grant ${service} to ${app}, which here resets it to ask`,
    'The answer the person gave is lost, and the app asks again',
  ],
  'set_device keychain': () => [
    'Empty the keychain',
    'Every item apps keep in it is lost for good',
  ],
  'transfer_files prefs': (app: string, key = '') => [
    `Remove the preference ${key} of ${app}`,
    'Its value is lost, unless appdyno puts it back at the session end',
  ],
} satisfies Record<string, (app: string, also?: string) => [string, string]>;

export type DataLoss = keyof typeof DATA_LOSS;

/** What else asks the person, by what it is: what it asks, and what may come of it. */
export const ASKED = {
  build: (project: string) => [
    `Build ${project} on this Mac and run what it makes`,
    "Its build runs the project's own scripts on this Mac, with all that this user may do",
  ],
  /** `what`: `prepare seed-user`, or `cleanup`. */
  prepare: (what: string, command: string) => [
    `Run the project's own command for ${what} on this Mac (${onLine(command)}), for a flow`,
    'It runs with all that this user may do',
  ],
  link: (href: string, scheme: string, app = 'No selected app') => [
    `Open ${onLine(href)}`,
    `${app} does not say it opens ${scheme}: links, so another app or the system takes it, and may install, send or run what it names`,
  ],
  language: (target: string, language: string) => [
    `Let appdyno put ${target} in ${language}`,
    `appdyno knows Settings' reset and erase buttons by their words in English and Turkish, so in ${language} a touch on them asks nothing`,
  ],
  power: (what: string) => [
    `Let appdyno act on ${what}`,
    'The device may power off, restart, place a call, call for help, or lose all it holds',
  ],
  fetch: (what: string) => [
    `Download ${what} to this Mac, to install this app`,
    'It runs with all that this user may do',
  ],
  send: (method: string, url: string) => [
    `Send ${method} ${onLine(url)} from this Mac`,
    'Its server acts on it as on a request of the app: it may place an order, take a payment or send a message',
  ],
  resend: (method: string, url: string) => [
    `Send ${method} ${onLine(url)} again from this Mac`,
    'Its server acts on it again as it did the first time: an order, a payment or a message may go twice',
  ],
  expressions: (app: string) => [
    `Run expressions in ${app} while it is debugged`,
    "They run as the app's own code: they can change, send or delete what it holds",
  ],
  expressionsHere: (app: string) => [
    `Run expressions in ${app} while it is debugged`,
    "They run as the app's own code, and a simulator's app runs on this Mac: they can read, change or delete the files of this Mac as you can",
  ],
  certificate: (who: string, sha256: string, valid: string) => [
    `Trust the CA certificate ${who} (SHA-256 ${sha256}, valid ${valid})`,
    'Whoever holds its key can read and change what apps that trust it send over HTTPS, until appdyno takes it back',
  ],
  connect: (ca: string) => [
    `Send all of its traffic through this Mac, and install the certificate ${ca}`,
    'While they are there, what every app on it sends can be read and changed on this Mac, HTTPS too; both are taken off when the capture stops or the session ends',
  ],
} satisfies Record<string, (...values: string[]) => [string, string]>;

/** What loses data only on some devices, and on which: a driver says so of its own. */
const ONLY: Partial<Record<DataLoss, string>> = {
  'manage_app grant': 'on an iPhone',
  'transfer_files prefs': 'removing a key',
};

/** Each action with where alone it loses data, under its tool's name. */
const byTool = new Map<string, string[]>();
for (const k of Object.keys(DATA_LOSS) as DataLoss[]) {
  const [tool = '', action = ''] = k.split(' ');
  byTool.set(tool, [...(byTool.get(tool) ?? []), [action, ONLY[k]].filter(Boolean).join(' ')]);
}

/** Each of these tools', as the server's instructions name them: a tool's name once, before its actions. */
export const dataLossWords = (tools: readonly string[]) =>
  [...byTool]
    .filter(([tool]) => tools.includes(tool))
    .map(([tool, actions]) => `${tool} ${actions.join(', ')}`)
    .join('; ');

/** Every tool's. */
export const DATA_LOSS_WORDS = dataLossWords([...byTool.keys()]);

/** How a person allows it ahead, as SECURITY.md has it: in what starts the server, which no tool call reaches. */
const AHEAD =
  "a person allows it ahead in this server's own command line: --allow-data-loss virtual for simulators and emulators, all for every device (APPDYNO_ALLOW_DATA_LOSS)";

/** Returns once the person said yes, or the policy allows it on this device; else refuses, with nothing done. */
export async function approve(policy: Policy, s: Session, action: DataLoss, app = '', also = '') {
  checkLocked(policy, action);
  if (allows(policy.allowDataLoss, s)) return;
  await askPerson(s, action, DATA_LOSS[action](app, also), AHEAD);
}

/**
 * A project's build runs the project's own scripts on this Mac, as this user: asked of the person each time, on
 * whatever device, unless the person who started the server allowed builds ahead. A flag that lets a simulator lose
 * data says nothing of what may run here, and allows none.
 */
export async function approveBuild(policy: Policy, s: Session, project: string) {
  if (policy.allowBuild) return;
  await askPerson(
    s,
    'manage_app build_and_run',
    ASKED.build(project),
    "a person builds it, and manage_app install takes what the build made; or a person allows builds ahead in this server's own command line: --allow-build (APPDYNO_ALLOW_BUILD=1)",
  );
}

/**
 * A flow's `prepare` step, or the project's cleanup after a test run's file, runs a command the project names in its
 * own file, on this Mac, as this user: asked as a build is, and allowed ahead by the same flag, since both run the
 * project's own scripts. `what` is which: `prepare seed-user`, `cleanup`.
 */
export async function approvePrepare(policy: Policy, s: Session, what: string, command: string) {
  if (policy.allowBuild) return;
  await askPerson(
    s,
    what,
    ASKED.prepare(what, command),
    "appdyno test at a terminal runs a project's preparations, as the person who ran it asked; or a person allows them ahead in this server's own command line: --allow-build (APPDYNO_ALLOW_BUILD=1)",
  );
}

/**
 * A link by a scheme the selected app does not say it opens: whatever app or part of the system has that scheme takes
 * it, as `itms-services:` installs an app, `shortcuts:` runs a shortcut and `sms:` or `mailto:` writes a message. Asked
 * of the person each time; `--allow-urls` is how one allows links ahead.
 */
export const approveLink = (s: Session, href: string, scheme: string, app: string | undefined) =>
  askPerson(
    s,
    `the link ${onLine(href)}`,
    ASKED.link(href, scheme, app),
    `open_link opens a web link and a scheme the selected app says it opens (open_link links: lists them) with nothing asked; ${byPerson('by --allow-urls with a pattern the link matches (APPDYNO_ALLOW_URLS)')}`,
  );

/** As SECURITY.md has it: no tool does any of this, so a person does it, and a touch that would is asked of them. */
/** How a person lets the power, emergency, erase and call controls be touched with nothing asked. */
export const ALLOW_POWER =
  '--allow-power virtual for simulators and emulators, all for every device (APPDYNO_ALLOW_POWER)';

const POWER_AHEAD = `appdyno does not restart, power off, reset or erase a device, nor place a call or call for help: the person does that on the device; press_key back or home leaves this screen; a person allows it ahead in this server's own command line: ${ALLOW_POWER}`;

/** What a person can do in place of a touch on iOS's Control Center, which holds the power button. */
export const CONTROL_CENTER_AHEAD = `appdyno touches nothing in Control Center, which holds the power button: set_device changes what it would (airplane mode, Wi-Fi, mobile data, dark mode), and press_key home leaves it; a person allows it ahead in this server's own command line: ${ALLOW_POWER}`;

/**
 * Settings put in a language whose words for its resets and erase the power guard has none of, by its own or the whole
 * device's language: asked as those controls are, since a touch on them would then ask nothing.
 */
export async function approveLanguage(
  policy: Policy,
  s: Session,
  target: string,
  language: string,
) {
  if (powerAllowed(policy, s)) return;
  await askPerson(
    s,
    `putting ${target} in ${language}`,
    ASKED.language(target, language),
    `a person sets that language on the device, or allows it ahead in this server's own command line: ${ALLOW_POWER}`,
  );
}

/**
 * As `approve`, for an input that would act on the system's own power, emergency or erase controls: `what` names it, and
 * `ahead` says what a person can do instead.
 */
export async function approvePower(policy: Policy, s: Session, what: string, ahead = POWER_AHEAD) {
  if (powerAllowed(policy, s)) return;
  await askPerson(s, what, ASKED.power(what), ahead);
}

/** How a person lets a request go from this Mac to an address with nothing asked. */
export const URLS_AHEAD = byPerson(
  'by --allow-urls with a pattern its address matches (APPDYNO_ALLOW_URLS)',
);

/**
 * A captured request sent again from this Mac, or a new one, by a method that may change what its server holds: asked
 * of the person each time, unless the person allowed its address ahead with `--allow-urls`; `--locked` refuses it before
 * anyone is asked.
 */
export async function approveSend(
  policy: Policy,
  s: Session,
  method: string,
  url: { real: string; shown: string },
  again: boolean,
) {
  checkLocked(policy, 'capture_network send');
  // the address as it goes is what a person allowed; the question shows it cleaned
  if (policy.urls?.test(url.real)) return;
  await askPerson(
    s,
    'capture_network send',
    ASKED[again ? 'resend' : 'send'](method, url.shown),
    `a person sends it${again ? ' again' : ''} from the Network pane; ${URLS_AHEAD}`,
  );
}

/**
 * A CA put on a device: whoever holds its key reads what apps there send by HTTPS. Asked of the person each time, with
 * what it is; no flag allows it ahead, and `--locked` refuses it before anyone is asked.
 */
export async function approveCertificate(
  policy: Policy,
  s: Session,
  ca: { who: string; sha256: string; valid: string },
) {
  checkLocked(policy, 'set_device certificate');
  await askPerson(
    s,
    'set_device certificate',
    ASKED.certificate(ca.who, ca.sha256, ca.valid),
    'no flag allows it ahead: a person trusts a CA on the device by hand, or says yes where appdyno can ask them',
  );
}

/**
 * A phone whose Settings this tool walks to send its traffic through appdyno's proxy, and to trust the proxy's CA: one
 * yes for both, for one capture, asked before anything of the phone is looked at. No flag allows it ahead.
 */
export const approveConnect = (s: Session, name: string, ca: string) =>
  askPerson(s, name, ASKED.connect(ca), 'no flag allows it ahead');

/**
 * An expression a debugger evaluates runs in the app, with all the app may do, as a breakpoint's condition does. Asked of
 * the person once for each debugger, as its question says; allowed ahead as what loses an app's data is. A simulator's
 * app is a process of this Mac, whose container keeps it from none of the person's files: there it is allowed ahead as
 * a project's build is, by the flag that says what may run here.
 */
export async function approveExpressions(policy: Policy, s: Session, app: string) {
  const name = 'debug_app evaluate';
  checkLocked(policy, name);
  const here = s.device.debug?.onThisMac === true;
  if (here ? policy.allowBuild : allows(policy.allowDataLoss, s)) return;
  await askPerson(
    s,
    name,
    ASKED[here ? 'expressionsHere' : 'expressions'](app),
    here
      ? "a person allows what runs on this Mac ahead in this server's own command line: --allow-build (APPDYNO_ALLOW_BUILD=1)"
      : AHEAD,
  );
}

/**
 * A tool a package needs to install, downloaded to this Mac once and run here, as bundletool for an `.aab`: asked of the
 * person, about the device it is for, so that its window can ask; `--locked` refuses it before anyone is asked.
 */
export async function approveFetch(policy: Policy, s: Session, what: string) {
  checkLocked(policy, 'manage_app install downloading a tool');
  await askPerson(
    s,
    'manage_app install',
    ASKED.fetch(what),
    'a person fetches it ahead at a terminal, by appdyno tools install bundletool',
  );
}

/**
 * What a new simulator or emulator is made of, downloaded to this Mac: an Android emulator and its system image from
 * Google, to make an emulator of (`create`), or a system alone (`download`), Google's or an iOS runtime from Apple.
 * Asked of the person each time, with its size and the terms the yes accepts, where it comes with any. It is about no
 * device, so the app's window, which asks of one, does not ask it, nor has its words; `--locked` refuses it before
 * anyone is asked.
 */
export async function approveDownload(
  policy: Policy,
  {
    action,
    what,
    from,
    terms,
  }: { action: 'create' | 'download'; what: string; from: string; terms: string },
) {
  const making = action === 'create';
  checkLocked(policy, `manage_simulator ${making ? 'create downloading an emulator' : 'download'}`);
  await askAbout(
    { serial: '', device: 'this Mac' },
    `manage_simulator ${action}`,
    [
      `Download ${what} from ${from}${making ? ', and make an emulator of them' : ''}`,
      terms
        ? `By saying yes you accept ${terms}`
        : 'It stays on this Mac until a person removes it',
    ],
    making
      ? "a person makes one in appdyno's hub, by New Emulator, or in Android Studio's Device Manager"
      : "a person downloads it in appdyno's hub, by New Simulator or New Emulator, as they make one",
  );
}

const allows = (flag: Policy['allowDataLoss'], s: Session) =>
  flag === 'all' || (flag === 'virtual' && s.device.virtual);

/** The power, emergency and erase controls allowed ahead on this device, by the server's own command line. */
export const powerAllowed = (policy: Policy, s: Session) => allows(policy.allowPower, s);

/** The person's yes to `name`, asked as `doing` on this device and what is `lost`; else a refusal, with nothing done. */
async function askPerson(s: Session, name: string, parts: [string, string], ahead: string) {
  // as a person names it, iPhone 17 and not iPhone18,3
  const model = (await s.device.hardware().catch(() => undefined))?.model ?? s.device.hello?.model;
  const device = model ? `${model} (${s.device.serial})` : s.device.serial;
  await askAbout({ serial: s.device.serial, device }, name, parts, ahead);
}

/** As `askPerson`, of what `device` names: a device by its serial, or none, as this Mac. */
async function askAbout(
  { serial, device }: { serial: string; device: string },
  name: string,
  [doing, lost]: [string, string],
  ahead: string,
) {
  const ask = callAsk();
  const yes = callYes();
  const cannot = (why = '') =>
    new ToolError(
      `${name} asks the person first, and this client cannot ask${why}: nothing was done`,
      'PERMISSION_REQUIRED',
      yes ? `${ahead}; on the command line, ${yes}` : ahead,
    );
  if (!ask) throw cannot();
  // a prompt closed, or one that never came back, is no yes: and a client may answer one itself, with no person shown it
  const about = { serial, device, name, doing, lost };
  const said = await ask(`${doing} on ${device}? ${lost}.`, about).catch((e: unknown) => {
    if (!(e instanceof ToolError)) return false;
    // the app's own window: one that says what to do, as its question stands, is said so; else it could not open
    if (e.hint) throw new ToolError(e.message, e.code, `${e.hint}; or ${ahead}`);
    throw cannot(`, nor could appdyno's window on this Mac (${e.message})`);
  });
  if (!said)
    throw new ToolError(
      `${name} on ${device} was not allowed: its question got no yes, and nothing was done`,
      'PERMISSION_REQUIRED',
      `a client may answer no by itself, with no person shown the question; ${ahead}; ask again only if the person asks for it`,
    );
}
