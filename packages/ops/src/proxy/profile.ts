import { createHash, X509Certificate } from 'node:crypto';
import { hostname } from 'node:os';
import { run, xmlText } from '@appdyno/core';

/** What a configuration profile is served as, for Safari on an iPhone to offer to install it. */
export const PROFILE_TYPE = 'application/x-apple-aspen-config';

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
  const id = `dev.appdyno.ca.${sha.replaceAll(':', '').slice(0, 16).toLowerCase()}`;
  const ca = /CN=(.+)/.exec(cert.subject)?.[1] ?? 'appdyno';
  const named = profileName(mac);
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
${key('PayloadDescription', `The CA of appdyno's proxy on ${mac}, ${ca}. Once it has full trust in Certificate Trust Settings, that proxy reads the HTTPS of the apps whose requests go through it. Remove this profile to take it back.`)}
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
