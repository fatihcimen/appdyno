import { PasscodeWanted, reportProgress, sleep } from '@appdyno/core';
import { DeviceError, NODE_FLAGS, type Tree } from '@appdyno/protocol';
import {
  alertOn,
  byId,
  centre,
  has,
  noAlert,
  notOnPage,
  seek,
  type SettingsHands,
} from './settings-app.js';
import { barButton, goesAhead } from './settings-language.js';
import { knobOf } from './settings-switches.js';

/**
 * A CA on an iPhone, in Settings as a person puts it there, read on iOS 27.2.1: the profile the phone was handed stands
 * in VPN & Device Management under its own identifier; its sheet, its warning and its question each go ahead by the
 * button on the right; and Certificate Trust Settings lists each root by its name, with a switch.
 */
const TRUST = 'prefs:root=General&path=About/CERT_TRUST_SETTINGS';

const LOOKS = 24;
const ROW_AGAIN = 4;
const LOOK_MS = 500;
/** How long a person is waited for to type the phone's passcode, within the time a client gives a call. */
const TYPED_LOOKS = 40;

/** The phone asks for its passcode: a field that hides what goes in it, which no other step here has. */
const asksPasscode = (t: Tree) =>
  t.nodes.some((n) => n.c === 'SecureTextField' || has(n, NODE_FLAGS.password));

/** The one button of the system's alert that says a profile came, which only tells and asks nothing. */
function toldOn(t: Tree) {
  const alert = alertOn(t);
  return alert && !alert.own && alert.buttons.length === 1 ? alert.buttons[0] : undefined;
}

/**
 * Installs the profile the phone was handed as downloaded, by its identifier; `installed` asks the phone, so that no
 * word on a page is taken for it. The phone says over any app that a profile came, once: that alert alone is closed.
 * `resume`: from the page a passcode was asked on, where one was, with nothing handed anew.
 */
export async function installProfile(
  h: SettingsHands,
  id: string,
  installed: () => Promise<boolean>,
  resume = false,
) {
  let told = !resume;
  /** What Settings shows, with the phone's word that the profile came closed as it comes. */
  const page = async () => {
    const t = await h.read(told);
    const close = told ? toldOn(t) : undefined;
    if (!close) return t;
    await h.tap(centre(close), t);
    told = false;
    return h.read();
  };
  if (!resume || !onSheet(noAlert(await h.read()))) {
    await page();
    await h.open('device_management');
    noAlert(await page());
    await h.tap(centre((await seek({ ...h, read: page }, byId(id), `profile ${id}`)).node));
  }
  let typing = 0;
  /** The sheet's own way on was touched, which its question follows: none before that is this walk's. */
  let asked = false;
  for (let look = 0; look < LOOKS;) {
    const t = await page();
    if (await installed()) {
      const done = onSheet(t) ? barButton(t) : undefined;
      if (done) await h.tap(centre(done));
      return;
    }
    if (asksPasscode(t)) {
      if (typing++ >= TYPED_LOOKS) throw new PasscodeWanted('the iPhone', 'to install the profile');
      reportProgress('the iPhone asks for its passcode: a person types it on the phone');
    } else {
      look++;
      const yes = asked ? goesAhead(t) : undefined;
      // the phone's word may take the touch the profile's row was given: touched again after a while
      const row = look % ROW_AGAIN === 0 ? byId(id)(t) : undefined;
      const next = yes ?? (onSheet(noAlert(t)) ? barButton(t) : row);
      if (next && has(next, NODE_FLAGS.enabled)) {
        await h.tap(centre(next), yes && t);
        asked = onSheet(t);
      }
    }
    await sleep(LOOK_MS);
  }
  throw notOnPage(`way to install the profile ${id}`, await h.read());
}

/** A sheet over Settings: its bar has no way back but its own buttons. */
const onSheet = (t: Tree) => t.nodes.some((n) => n.c === 'NavigationBar') && !byId('BackButton')(t);

/** The switch of the root of that name; undefined where it is not listed, and refused where two are. */
function rootOf(name: string, t: Tree) {
  const own = t.nodes.filter((n) => n.id === name && has(n, NODE_FLAGS.checkable));
  if (own.length > 1)
    throw new DeviceError(
      'UNSUPPORTED',
      `Certificate Trust Settings lists ${own.length} certificates named ${name}, which cannot be told apart there`,
      'a person removes the old one in Settings, General, VPN & Device Management',
    );
  return own[0];
}

async function roots(h: SettingsHands, name: string) {
  if (!h.link)
    throw new DeviceError(
      'UNSUPPORTED',
      'Certificate Trust Settings opens by its link, which this device takes none of',
    );
  await h.link(TRUST);
  return seek(h, (t) => rootOf(name, t), `${name} in Certificate Trust Settings`);
}

const isOn = (n: { f: number; t?: string | undefined }) =>
  (n.f & NODE_FLAGS.checked) !== 0 || n.t === '1';

/** Whether the root of that name has full trust: not, where the page does not list it. */
export async function trustOf(h: SettingsHands, name: string) {
  const there = await roots(h, name).catch((e: unknown) => {
    if (e instanceof DeviceError && e.message.includes('shows no ')) return undefined;
    throw e;
  });
  return there !== undefined && isOn(there.node);
}

/** Turns full trust for the root of that name on, past the warning iOS asks about, or off. */
export async function setTrust(h: SettingsHands, name: string, on: boolean) {
  const { node, tree } = await roots(h, name);
  noAlert(tree);
  if (isOn(node) === on) return;
  await h.tap(centre(knobOf(node, tree)));
  for (let look = 0; look < LOOKS; look++) {
    const t = await h.read();
    const yes = goesAhead(t);
    if (yes) await h.tap(centre(yes), t);
    else {
      const now = rootOf(name, t);
      if (now && isOn(now) === on) return;
    }
    await sleep(LOOK_MS);
  }
  throw notOnPage(`way to turn full trust for ${name} ${on ? 'on' : 'off'}`, await h.read());
}
