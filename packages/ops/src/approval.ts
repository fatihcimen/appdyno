import { callAsk, callYes, noteInAnswer, onLine } from '@appdyno/core';
import { ASKED, DATA_LOSS, type DataLoss, type Question } from './approval-words.js';
import { byPerson, checkLocked, type Policy } from './policy.js';
import type { Session } from './session.js';
import { ToolError } from './tool.js';

/** How a person allows it ahead, as SECURITY.md has it: in what starts the server, which no tool call reaches. */
const AHEAD =
  "a person allows it ahead in this server's own command line: --allow-data-loss virtual for simulators and emulators, all for every device (APPDYNO_ALLOW_DATA_LOSS)";

/**
 * Goes ahead, or once a person said yes under `--ask`; else refuses, with nothing done. A phone is left as it is where
 * the flag names simulators and emulators alone and nobody is asked: who gave it meant that. What it returns puts what
 * the act cost in the answer, where nobody was asked: for the caller to say once it is done, as one that failed cost
 * nothing.
 *
 * What is said below to be asked of a person is so under `--ask`, or the Mac app's switch for it; without either each goes ahead, by `settle`.
 */
export async function approve(
  policy: Policy,
  s: Session,
  action: DataLoss,
  app = '',
  also = '',
): Promise<() => void> {
  checkLocked(policy, action);
  if (allows(policy.allowDataLoss, s)) return () => undefined;
  fenced(policy, s, action);
  const [doing, lost, said]: Question = DATA_LOSS[action](app, also);
  await settle(policy, s, action, [doing, lost], AHEAD);
  return () => {
    if (said && !asksOf(policy)) noteInAnswer(said);
  };
}

/** `what` refused on a phone where the person's own flag lets data be lost on simulators and emulators alone. */
function fenced(policy: Policy, s: Session, what: string) {
  if (!asksOf(policy) && policy.allowDataLoss === 'virtual' && !s.device.virtual)
    throw new ToolError(
      `${what} is off on a real phone: this server was started with --allow-data-loss virtual`,
      'POLICY_DENIED',
      byPerson('by starting it with --allow-data-loss all, or with none'),
    );
}

/**
 * A project's build runs the project's own scripts on this Mac, as this user: asked of the person each time, on
 * whatever device, unless the person who started the server allowed builds ahead. A flag that lets a simulator lose
 * data says nothing of what may run here, and allows none.
 */
export async function approveBuild(policy: Policy, s: Session, project: string) {
  if (policy.allowBuild) return;
  await settle(
    policy,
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
  await settle(
    policy,
    s,
    what,
    ASKED.prepare(what, command),
    "appdyno test at a terminal runs a project's preparations, as the person who ran it asked; or a person allows them ahead in this server's own command line: --allow-build (APPDYNO_ALLOW_BUILD=1)",
  );
}

/**
 * A link that acts by itself and is not the selected app's own: `itms-services:` installs an app, `shortcuts:` runs a
 * shortcut. Asked of the person each time; `--allow-urls` is how one allows links ahead.
 */
export const approveLink = (
  policy: Policy,
  s: Session,
  href: string,
  scheme: string,
  app: string | undefined,
) =>
  settle(
    policy,
    s,
    `the link ${onLine(href)}`,
    ASKED.link(href, scheme, app),
    `open_link opens any other deep link with nothing asked; ${byPerson('by --allow-urls with a pattern the link matches (APPDYNO_ALLOW_URLS)')}`,
  );

/** How a person lets the power, emergency, erase and call controls be touched with nothing asked. */
export const ALLOW_POWER =
  '--allow-power virtual for simulators and emulators, all for every device (APPDYNO_ALLOW_POWER)';

/** As SECURITY.md has it: no tool does any of this, and a touch that would is a person's on a real phone. */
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
  await settle(
    policy,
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
  checkLocked(policy, what);
  if (!asksOf(policy))
    throw new ToolError(
      `${what}, is left to a person on a real phone: nothing was done`,
      'POLICY_DENIED',
      ahead,
    );
  await settle(policy, s, what, ASKED.power(what), ahead);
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
  await settle(
    policy,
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
  await settle(
    policy,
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
export const approveConnect = (policy: Policy, s: Session, name: string, ca: string) =>
  settle(policy, s, name, ASKED.connect(ca), 'no flag allows it ahead');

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
  if (!here) fenced(policy, s, name);
  await settle(
    policy,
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
  await settle(
    policy,
    s,
    'manage_app install',
    ASKED.fetch(what),
    'a person fetches it ahead at a terminal, by appdyno tools install bundletool',
  );
}

/**
 * What a new simulator or emulator is made of, downloaded to this Mac: an Android emulator and its system image from
 * Google, to make an emulator of (`create`), or a system alone (`download`), Google's or an iOS runtime from Apple.
 * What comes with no terms goes ahead, as does Google's once a person has accepted its terms on this Mac (`termsOpen` of
 * the Android driver): without `--ask` one whose terms are open is refused, as they are a person's to accept.
 * Under it the person is asked each time, with its size and the terms the yes accepts. It is about no device, so the
 * app's window, which asks of one, does not ask it, nor has its words; `--locked` refuses it before anyone is asked.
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
  const name = `manage_simulator ${action}`;
  const ahead = making
    ? "a person makes one in appdyno's hub, by New Emulator, or in Android Studio's Device Manager"
    : "a person downloads it in appdyno's hub, by New Simulator or New Emulator, as they make one";
  const asks = asksOf(policy);
  if (asks === 'nobody') throw cannotAsk(name, ahead);
  if (!asks) {
    if (!terms) {
      noteInAnswer(`${what}, from ${from}: it stays until a person removes it`);
      return;
    }
    throw new ToolError(
      `${name} would download ${what} from ${from}, whose terms no person has accepted on this Mac: ${terms}. Nothing was downloaded`,
      'PERMISSION_REQUIRED',
      `a person accepts them once, by appdyno tools accept-license at a terminal; or ${ahead}`,
    );
  }
  await askAbout(
    { serial: '', device: 'this Mac' },
    name,
    [
      `Download ${what} from ${from}${making ? ', and make an emulator of them' : ''}`,
      terms
        ? `By saying yes you accept ${terms}`
        : 'It stays on this Mac until a person removes it',
    ],
    ahead,
  );
}

const allows = (flag: Policy['allowDataLoss'], s: Session) =>
  flag === 'all' || (flag === 'virtual' && s.device.virtual);

/**
 * Whether the power, emergency and erase controls go ahead on this device: by the server's own command line, or as a
 * simulator's or an emulator's, whose harm ends on this Mac, where nobody is to be asked.
 */
export const powerAllowed = (policy: Policy, s: Session) =>
  allows(policy.allowPower ?? (asksOf(policy) ? undefined : 'virtual'), s);

/** Who is asked; a locked server asks nobody, however its policy was made. */
export const asksOf = ({ asks, locked }: Policy) =>
  locked ? 'nobody' : typeof asks === 'function' ? asks() : asks;

/** `name`, by the policy: ahead at once with what it costs in the answer, on the person's yes, or refused. */
async function settle(policy: Policy, s: Session, name: string, parts: Question, ahead: string) {
  const asks = asksOf(policy);
  if (asks === 'nobody') throw cannotAsk(name, ahead);
  if (asks === 'person') return askPerson(s, name, parts, ahead);
  if (parts[2]) noteInAnswer(parts[2]);
}

/** The refusal where no one can be asked. */
const cannotAsk = (name: string, ahead: string, why = '') => {
  const yes = callYes();
  return new ToolError(
    `${name} asks the person first, and this client cannot ask${why}: nothing was done`,
    'PERMISSION_REQUIRED',
    yes ? `${ahead}; on the command line, ${yes}` : ahead,
  );
};

/** The person's yes to `name`, asked as `doing` on this device and what is `lost`; else a refusal, with nothing done. */
async function askPerson(s: Session, name: string, parts: Question, ahead: string) {
  // as a person names it, iPhone 17 and not iPhone18,3
  const model = (await s.device.hardware().catch(() => undefined))?.model ?? s.device.hello?.model;
  const device = model ? `${model} (${s.device.serial})` : s.device.serial;
  await askAbout({ serial: s.device.serial, device }, name, parts, ahead);
}

/** As `askPerson`, of what `device` names: a device by its serial, or none, as this Mac. */
async function askAbout(
  { serial, device }: { serial: string; device: string },
  name: string,
  [doing, lost]: Question,
  ahead: string,
) {
  const ask = callAsk();
  if (!ask) throw cannotAsk(name, ahead);
  // a prompt closed, or one that never came back, is no yes: and a client may answer one itself, with no person shown it
  const about = { serial, device, name, doing, lost };
  const said = await ask(`${doing} on ${device}? ${lost}.`, about).catch((e: unknown) => {
    if (!(e instanceof ToolError)) return false;
    // the app's own window: one that says what to do, as its question stands, is said so; else it could not open
    if (e.hint) throw new ToolError(e.message, e.code, `${e.hint}; or ${ahead}`);
    throw cannotAsk(name, ahead, `, nor could appdyno's window on this Mac (${e.message})`);
  });
  if (!said)
    throw new ToolError(
      `${name} on ${device} was not allowed: its question got no yes, and nothing was done`,
      'PERMISSION_REQUIRED',
      `a client may answer no by itself, with no person shown the question; ${ahead}; ask again only if the person asks for it`,
    );
}
