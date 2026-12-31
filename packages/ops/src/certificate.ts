import { randomBytes, X509Certificate } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AlertOver,
  CERTIFICATE,
  commonName,
  onLine,
  PasscodeWanted,
  stateDir,
  type DeviceCertificates,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { approveCertificate } from './approval.js';
import { conditions, keep } from './conditions-kept.js';
import { captures, proxyCa } from './network-capture.js';
import { tellConnecting } from './network-pair.js';
import { fileInside } from './network-rules.js';
import { checkInSettings, checkLocked, type Policy } from './policy.js';
import { refusePulled } from './pulled.js';
import type { Session } from './session.js';
import { INSTALLED, restoreCondition, whenBack } from './conditions-change.js';
import { reply, ToolError } from './tool.js';

/** A CA certificate as a person is asked about it: what it is, who issued it, until when, and its SHA-256. */
export type CaFile = {
  /** Its subject, and its issuer where that is another. */
  who: string;
  /** The days it is valid, first and last. */
  valid: string;
  sha256: string;
  /** The certificate alone, as PEM: what goes on a device is what was asked about. */
  pem: string;
  /** Its common name, where it has one: what a device's own Settings may list it by. */
  name?: string | undefined;
};

/** A name the certificate gives itself, which anyone may write: on one line, and short enough that its SHA-256 stays in view. */
const named = (dn: string) => {
  const one = onLine(dn.split('\n').join(', '));
  return one.length > NAME_MAX ? `${one.slice(0, NAME_MAX - 1)}…` : one;
};
const NAME_MAX = 120;
/** What reads an app's HTTPS with no CA on the device at all, where the app is one it can go into. */
const PROBE_INSTEAD =
  "capture_network start via=probe reads an app's HTTPS in its own process, with no CA on the device: a simulator's app, or a debuggable Android build";
const day = (date: string) => new Date(date).toISOString().slice(0, 10);

/** The one CA certificate in a file, PEM or DER: one with a key, more than one, or none that is a CA's, is refused. */
export function readCa(file: string): CaFile {
  const bytes = readFileSync(file);
  const text = bytes.toString('latin1');
  const refuse = (why: string) => new ToolError(`${file} ${why}`, 'INVALID_ARGUMENT');
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text))
    throw refuse('holds a private key: give the certificate alone');
  if ((text.match(/-----BEGIN CERTIFICATE-----/g) ?? []).length > 1)
    throw refuse("holds more than one certificate: give the CA's alone");
  let x: X509Certificate;
  try {
    x = new X509Certificate(bytes);
  } catch {
    throw refuse('is no certificate, as PEM or DER');
  }
  if (!x.ca) throw refuse("is no CA's certificate: it signs no other");
  if (Date.parse(x.validTo) < Date.now()) throw refuse(`expired on ${day(x.validTo)}`);
  const subject = named(x.subject);
  const issuer = named(x.issuer);
  return {
    who: issuer === subject ? subject : `${subject}, issued by ${issuer}`,
    valid: `${day(x.validFrom)} to ${day(x.validTo)}`,
    sha256: x.fingerprint256,
    pem: x.toString(),
    name: commonName(x),
  };
}

/**
 * Where a window keeps a copy of the CA a person picked, for this op to read beside the server's folder: a person's
 * file may be anywhere, and a client names only paths in that folder.
 */
export const keptCaDir = () => join(stateDir(), 'certificates');

/**
 * The CA a person picked in a window, kept as the certificate alone in a file of its own for this op to read: the one
 * the person was shown, by its SHA-256, or none. The caller removes it once the op has read it. `name`, where given,
 * is the file's, the same each time for the same CA.
 */
export function keepCa(file: string, sha256: string, name?: string) {
  const ca = readCa(file);
  if (ca.sha256 !== sha256)
    throw new ToolError(`${file} is not the certificate that was read`, 'INVALID_ARGUMENT');
  mkdirSync(keptCaDir(), { recursive: true, mode: 0o700 });
  const kept = join(keptCaDir(), name ?? `${randomBytes(8).toString('hex')}.pem`);
  writeFileSync(kept, ca.pem, { mode: 0o600 });
  return kept;
}

/** The CA this tool put on the device, as written down: its SHA-256 and what it is. */
export function heldCa(serial: string) {
  const now = conditions.read(serial)?.[CERTIFICATE]?.now;
  if (!now) return undefined;
  const [sha256 = '', ...who] = now.split(' ');
  return { sha256, who: who.join(' ') };
}

function certificatesOf(s: Session) {
  const c = s.device.settings.certificates;
  if (!c) throw new ToolError('this device takes no CA certificate from appdyno', 'UNSUPPORTED');
  return c;
}

/** The CA of the capture appdyno's proxy runs for this device: its file, and where the proxy gives it to a device a person points there. */
function captureCa(serial: string) {
  const c = captures.read(serial);
  const file = proxyCa(c);
  const url = c?.handle?.caUrl;
  if (typeof file !== 'string')
    throw new ToolError(
      "no capture by appdyno's proxy runs on this device, whose CA appdyno would be",
      'NOT_FOUND',
      'capture_network start via=proxy makes one; or give a CA file',
    );
  return { file, ...(typeof url === 'string' && { url }) };
}

/** The CA each session waits for a passcode to go on putting there, which a person said yes to already. */
const agreed = new WeakMap<Session, string>();
/** The CA of the capture each session runs for a phone, which the yes to that capture covers until it is over. */
const covered = new WeakMap<Session, string>();
export const agreeTo = (s: Session, sha256: string | undefined) =>
  sha256 ? covered.set(s, sha256) : covered.delete(s);

/** Puts the CA on the device, written down first so that a crash cannot lose it; under `--ask` asked of the person each time. */
async function trust(policy: Policy, s: Session, value: string) {
  checkLocked(policy, 'set_device certificate');
  const serial = s.device.serial;
  const certs = certificatesOf(s);
  if (certs.inSettings) checkInSettings(policy, s.device.platform);
  const { file, url } =
    value === 'appdyno' ? captureCa(serial) : { file: fileInside(policy, value, keptCaDir()) };
  if (value !== 'appdyno') refusePulled(file, 'appdyno trusts no certificate of it');
  const ca = readCa(file);
  const cannot = await certs.cannot(file, url);
  if (cannot)
    throw new ToolError(
      cannot,
      'UNSUPPORTED',
      `ask_person shows a person these steps, and waits; ${PROBE_INSTEAD}`,
    );
  const held = heldCa(serial);
  if (held && held.sha256 !== ca.sha256)
    throw new ToolError(
      `this tool's certificate on the device is ${held.who} until it is taken back`,
      'INVALID_ARGUMENT',
      'set_device certificate none first',
    );
  const about = `${ca.who} (SHA-256 ${ca.sha256})`;
  const steps = () => certs.steps && byOwnHands(certs.steps(file, url));
  // a call that stopped at the passcode was said yes to, and this one goes on from there
  let yes = covered.get(s) === ca.sha256 || (held !== undefined && agreed.get(s) === ca.sha256);
  agreed.delete(s);
  // where a look at its CAs walks through the device's Settings, the person is asked before it too, but for what is
  // there by their yes
  if (certs.inSettings && !certs.installed && !held && !yes) {
    await approveCertificate(policy, s, ca);
    yes = true;
  }
  // the device first: one this tool put on may be gone since, as at a wipe, and goes on again once a person says so;
  // the person's own, or one put on before this tool came, is never written down, so never taken back
  if (await certs.trusts(ca.sha256, ca.name).catch((e: unknown) => throwWith(e, steps()))) {
    const t = `certificate: ${about} is trusted already${held ? `; ${whenBack(s)}` : ', and this tool will not take it back'}`;
    if (covered.has(s)) tellConnecting(serial, { installed: true, trusted: true });
    return reply(t, { done: t, value: ca.sha256 });
  }
  if (!yes) await approveCertificate(policy, s, ca);
  const said = await putOn(s, certs, ca, { file, ...(url && { url }) });
  if (covered.has(s)) tellConnecting(serial, { installed: true, trusted: true });
  s.acted();
  // the probe's own capture reads its app with none: this one is for what goes beside it, as a web view's requests
  const byProbe = value === 'appdyno' && captures.read(serial)?.via === 'probe';
  // on a phone the capture's own CA goes with the capture
  const last =
    value === 'appdyno' && certs.inSettings
      ? ['taken off as the capture stops, or this session ends']
      : [!byProbe && PROBE_INSTEAD, whenBack(s)];
  const t = [`certificate: ${about} is trusted`, said, ...last].filter(Boolean).join('; ');
  return reply(t, { done: t, value: ca.sha256, changed: { [CERTIFICATE]: ca.sha256 } });
}

/** The CA written down, put on and read back: what the answer should add. One that did not go on whole comes off. */
async function putOn(
  s: Session,
  certs: DeviceCertificates,
  ca: CaFile,
  from: { file: string; url?: string },
) {
  try {
    const said = await s.conditions.run(async () => {
      const was = (await certs.installed?.(ca.sha256)) ? INSTALLED : 'none';
      await keep(s, (now = {}) => ({
        ...now,
        // one written down before stays as it is: the device had none of it, and who answers for it is the same
        [CERTIFICATE]: now[CERTIFICATE] ?? {
          was,
          now: `${ca.sha256} ${ca.who}`,
          ...(ca.name && { ca: ca.name }),
          owner: s.owner,
        },
      }));
      const dir = mkdtempSync(join(tmpdir(), 'appdyno-ca-'));
      try {
        writeFileSync(join(dir, 'ca.pem'), ca.pem, { mode: 0o600 });
        return await certs.add(join(dir, 'ca.pem'), ca.sha256);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
    if (!(await certs.trusts(ca.sha256, ca.name)))
      throw new ToolError(
        `the device does not trust ${ca.who} (SHA-256 ${ca.sha256}) after it was added`,
        'INTERNAL',
      );
    return said;
  } catch (e) {
    if (certs.inSettings) s.acted();
    // half on the device, and a person's to go on with: it stays written down, and so comes off at the end whatever
    // comes. An alert is left alone the same way where taking it back would walk through Settings under it
    const passcode = e instanceof PasscodeWanted;
    if (passcode || (e instanceof AlertOver && !certs.installed)) {
      agreed.set(s, ca.sha256);
      if (passcode) s.personNeeded?.('a passcode');
      throw e;
    }
    // another page than the one this tool knows: the caller has eyes and hands of its own there. What they put on stays
    // written down, and so comes off at the end as this tool's own does
    if (lostItsWay(e) && certs.steps) throwWith(e, byOwnHands(certs.steps(from.file, from.url)));
    // whatever of it went on comes off, and nothing stays written down that the answer did not say
    await restoreCondition(s, CERTIFICATE).catch(() => undefined);
    throw e;
  }
}

/** A walk that found another page of the device's Settings than the one it knows. */
const lostItsWay = (e: unknown): e is DeviceError =>
  e instanceof DeviceError && e.code === 'UNSUPPORTED' && !e.hint;
/** `e` as it is, or with the steps to go on by where its walk lost its way. */
const throwWith = (e: unknown, steps: string | undefined): never => {
  throw steps && lostItsWay(e) ? new ToolError(e.message, e.code, steps) : e;
};

/** What an agent does where this tool lost its way in the device's Settings. */
export const byOwnHands = (steps: string) =>
  `take these steps on the device with your own tools, or ask_person shows a person them: ${steps}`;

/**
 * set_device certificate: `value` a CA's file in this server's folder, `appdyno` for the capture's own, `none` to take
 * back what this tool put on; none reads it.
 */
export async function certificateOp(policy: Policy, s: Session, value: string | undefined) {
  const held = heldCa(s.device.serial);
  if (value === 'none') {
    if (held) await restoreCondition(s, CERTIFICATE);
    agreed.delete(s);
    if (covered.has(s))
      tellConnecting(s.device.serial, { installed: !!heldCa(s.device.serial), trusted: false });
    const t = held
      ? heldCa(s.device.serial)
        ? `certificate: ${held.who} is still trusted: another process holds it, or the device kept it`
        : `certificate: ${held.who} taken back`
      : 'certificate: none was put on this device by appdyno';
    return reply(t, { done: t, value: 'none' });
  }
  if (value !== undefined) return trust(policy, s, value);
  if (!held) {
    const t = 'certificate: none put on this device by appdyno';
    return reply(t, { done: t, value: 'none' });
  }
  const certs = certificatesOf(s);
  // its trust is read in Settings on such a device, which a look does not open
  const trusted = certs.inSettings
    ? undefined
    : await certs.trusts(held.sha256).catch(() => undefined);
  const t = `certificate: ${held.who} (SHA-256 ${held.sha256})${trusted === false ? ', which the device no longer trusts' : ''}; ${whenBack(s)}`;
  return reply(t, { done: t, value: held.sha256 });
}
