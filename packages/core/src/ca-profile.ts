import { createHash, X509Certificate } from 'node:crypto';
import { hostname } from 'node:os';
import { run } from './run.js';
import { xmlText } from './html.js';

/** What a configuration profile is served as, for Safari on an iPhone to offer to install it. */
export const PROFILE_TYPE = 'application/x-apple-aspen-config';

/** The name a certificate has, whatever letters are in it: `subject` writes some of them with a backslash. */
export const commonName = (cert: X509Certificate): string | undefined =>
  [cert.toLegacyObject().subject.CN].flat()[0];

/**
 * A CA's name on a phone, by this Mac's, as its profile has it: what a person reads in Certificate Trust Settings. In at
 * most the 64 characters a certificate has for it, on one line; `nth` where the phone may still hold one made before.
 */
export function caName(mac: string, nth = 1) {
  const also = nth > 1 ? ` (${nth})` : '';
  const named = Array.from(profileName(mac.replace(/\p{Cc}+/gu, ' ').trim()));
  const room = NAME_MAX - also.length;
  return `${named.length > room ? `${named.slice(0, room - 1).join('')}…` : named.join('')}${also}`;
}
/** X.520's bound on a common name, which openssl holds it to. */
const NAME_MAX = 64;

/** The identifier of the profile that puts this CA, and no other, on an iPhone: what it is listed and removed by. */
export const caProfileId = (sha256: string) =>
  `dev.appdyno.ca.${sha256.replaceAll(':', '').slice(0, 16).toLowerCase()}`;

/** A UUID's shape for one part of the profile, the same for the same CA: a profile scanned again replaces the one installed. */
const uuidOf = (sha256: string, part: string) => {
  const h = createHash('sha256').update(`${sha256} ${part}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
};

/** The profile's name on the phone, by this Mac's: what a person tells it apart by, and removes. */
export const profileName = (mac: string) => `appdyno – ${mac}`;

/**
 * The CA a phone installs as a configuration profile named for this Mac, its certificate alone in a
 * `com.apple.security.root` payload, DER as Apple's example has it; for an iPhone, so that a phone with a watch paired
 * does not ask which of the two it is for. Its key stays on the Mac. iOS trusts it for TLS only once a person turns on
 * full trust for it in Certificate Trust Settings, as for a certificate opened alone.
 */
export function caProfile(pem: string, mac: string) {
  const cert = new X509Certificate(pem);
  const sha = cert.fingerprint256;
  const id = caProfileId(sha);
  const ca = commonName(cert) ?? 'appdyno';
  const named = profileName(mac);
  // another CA than this Mac's own, as a proxy a person runs has, is said by its name
  const whose = ca.startsWith('appdyno ')
    ? `The CA of appdyno's proxy on ${mac}. Once it has full trust in Certificate Trust Settings, that proxy reads`
    : `The CA ${ca}, put here by appdyno on ${mac}. Once it has full trust in Certificate Trust Settings, whoever holds its key reads`;
  const about = `${whose} the HTTPS of the apps whose requests go through it. Remove this profile to take it back.`;
  const key = (k: string, v: string) => `<key>${k}</key><string>${xmlText(v)}</string>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
<key>PayloadContent</key>
<array>
<dict>
${key('PayloadCertificateFileName', 'appdyno-ca.cer')}
<key>PayloadContent</key><data>${cert.raw.toString('base64')}</data>
${key('PayloadDisplayName', ca)}
${key('PayloadIdentifier', `${id}.root`)}
${key('PayloadType', 'com.apple.security.root')}
${key('PayloadUUID', uuidOf(sha, 'root'))}
<key>PayloadVersion</key><integer>1</integer>
</dict>
</array>
${key('PayloadDescription', about)}
${key('PayloadDisplayName', named)}
${key('PayloadIdentifier', id)}
${key('PayloadType', 'Configuration')}
${key('PayloadUUID', uuidOf(sha, 'profile'))}
<key>PayloadVersion</key><integer>1</integer>
<key>TargetDeviceType</key><integer>1</integer>
</dict>
</plist>
`;
}

let named: Promise<string> | undefined;

/** This Mac's name, as Sharing in System Settings gives it; its host's name where that cannot be read. */
export const macName = () =>
  (named ??= run('scutil', ['--get', 'ComputerName'], { timeout: 5_000 }).then(
    ({ stdout }) => stdout.trim() || hostname().replace(/\.local$/, ''),
    () => hostname().replace(/\.local$/, ''),
  ));
