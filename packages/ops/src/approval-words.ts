import { onLine } from '@appdyno/core';

/**
 * A question in its parts, and what the answer says of it where nobody is asked, left out where the answer has it
 * already: of what loses data once it is done, of anything else before it, so true whether the act then failed or not.
 */
export type Question = [doing: string, lost: string, said?: string];

/**
 * What loses what a person may want, by op and action whatever the platform. Under `--ask` each goes ahead only on a
 * person's yes, or by the flag a person put in the server's own command line.
 */
export const DATA_LOSS = {
  'manage_app uninstall': (app: string) => [
    `Uninstall ${app}`,
    'The app and all it keeps there are lost for good',
    `uninstalling ${app} cannot be undone: what it kept there goes with it`,
  ],
  'manage_app clear': (app: string) => [
    `Clear the data of ${app}`,
    'All it keeps there is lost for good',
    `clearing the data of ${app} cannot be undone`,
  ],
  'transfer_files push': (app: string) => [
    `Replace the data of ${app} with a folder's`,
    'All it keeps there now is lost for good',
    `replacing the data of ${app} cannot be undone`,
  ],
  'manage_app revoke': (app: string, service = '') => [
    `Revoke ${service} from ${app}`,
    'The permission it was given is lost until it is granted again',
  ],
  'manage_app grant': (app: string, service = '') => [
    `Grant ${service} to ${app}, which here resets it to ask`,
    'The answer the person gave is lost, and the app asks again',
    `a grant here resets ${service} to ask: ${app} asks for it again`,
  ],
  'set_device keychain': () => [
    'Empty the keychain',
    'Every item apps keep in it is lost for good',
    'emptying the keychain cannot be undone',
  ],
  'transfer_files prefs': (app: string, key = '') => [
    `Remove the preference ${key} of ${app}`,
    'Its value is lost, unless appdyno puts it back at the session end',
  ],
} satisfies Record<string, (app: string, also?: string) => Question>;

export type DataLoss = keyof typeof DATA_LOSS;

/** What else asks the person under `--ask`, by what it is. */
export const ASKED = {
  build: (project: string) => [
    `Build ${project} on this Mac and run what it makes`,
    "Its build runs the project's own scripts on this Mac, with all that this user may do",
    "a build runs the project's own scripts on this Mac",
  ],
  /** `what`: `prepare seed-user`, or `cleanup`. */
  prepare: (what: string, command: string) => [
    `Run the project's own command for ${what} on this Mac (${onLine(command)}), for a flow`,
    'It runs with all that this user may do',
    `${what} runs the project's own command on this Mac`,
  ],
  link: (href: string, scheme: string, app = 'No selected app') => [
    `Open ${onLine(href)}`,
    `${app} does not say it opens ${scheme}: links, so the system takes it, and may install or run what it names`,
    `${app === 'No selected app' ? 'no selected app' : app} does not say it opens ${scheme}: links, so the system takes it`,
  ],
  language: (target: string, language: string) => [
    `Let appdyno put ${target} in ${language}`,
    `appdyno knows Settings' reset and erase buttons by their words in English and Turkish, so in ${language} a touch on them asks nothing`,
    `appdyno knows Settings' reset and erase buttons by their words in English and Turkish: in ${language} it may not stop a touch on them`,
  ],
  power: (what: string) => [
    `Let appdyno act on ${what}`,
    'The device may power off, restart, place a call, call for help, or lose all it holds',
  ],
  fetch: (what: string) => [
    `Download ${what} to this Mac, to install this app`,
    'It runs with all that this user may do',
    `installing this app downloads ${what} to this Mac, once`,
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
    "an expression runs as the app's own code",
  ],
  expressionsHere: (app: string) => [
    `Run expressions in ${app} while it is debugged`,
    "They run as the app's own code, and a simulator's app runs on this Mac: they can read, change or delete the files of this Mac as you can",
    "an expression runs as the app's own code, which on a simulator is a program of this Mac",
  ],
  certificate: (who: string, sha256: string, valid: string) => [
    `Trust the CA certificate ${who} (SHA-256 ${sha256}, valid ${valid})`,
    'Whoever holds its key can read and change what apps that trust it send over HTTPS, until appdyno takes it back',
  ],
  connect: (ca: string) => [
    `Send all of its traffic through this Mac, and install the certificate ${ca}`,
    'While they are there, what every app on it sends can be read and changed on this Mac, HTTPS too; both are taken off when the capture stops or the session ends',
  ],
} satisfies Record<string, (...values: string[]) => Question>;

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
