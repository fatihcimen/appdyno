import { createHash, randomBytes, X509Certificate } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { createSecureContext, type SecureContext } from 'node:tls';
import { caName, commonName, openssl } from '@appdyno/core';

/**
 * A capture's own CA lasts its week. One kept for a device lasts 90 days: its key is a file on this Mac, and a phone a
 * person forgot it on trusts whoever holds that key until it ends, while a person who installs it by hand does so again
 * four times a year at most.
 */
const SESSION_DAYS = '7';
const KEPT_DAYS = '90';
/** A CA's files in its folder, all of them there for a kept one to be read again. */
const FILES = ['ca.key', 'ca.pem', 'leaf.key', 'leaf.csr'];
const WEEK_MS = 7 * 86_400_000;
/** A host's certificate starts this long before it is made: a phone whose clock trails this Mac's refuses one that starts after its now (a REDMI's trailed by 100-200 ms). */
export const EARLIER_MS = 3_600_000;
/** RSA: LibreSSL writes an EC key's curve out whole, which clients refuse, and every client takes RSA. */
const KEY = ['-newkey', 'rsa:2048', '-nodes'];
/** LibreSSL signs with SHA-1 unless told, which no current client takes. */
const SHA = '-sha256';
/** A name no host has: its certificate is one no client takes for the host it asked for. */
export const WRONG_HOST = 'wrong-host.invalid';

/** What openssl's configuration would read as its own, in a value: a variable, a comment, a quote. */
const literal = (value: string) => value.replace(/[\\$#"'`]/g, '\\$&');

const CA_CONFIG = (name: string) => `[req]
distinguished_name = dn
x509_extensions = ca
prompt = no
utf8 = yes
string_mask = utf8only
[dn]
CN = ${literal(name)}
[ca]
basicConstraints = critical, CA:TRUE, pathlen:0
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
`;

/**
 * `openssl ca`, the one command of LibreSSL's that sets when a certificate starts, with a database of its own in `db`
 * for each host, so that two hosts are signed at once.
 */
const LEAF_CONFIG = (host: string, db: string) => `[ca]
default_ca = leaves
[leaves]
database = ${db}/index
serial = ${db}/serial
new_certs_dir = ${db}
default_md = sha256
policy = any
unique_subject = no
[any]
commonName = supplied
[leaf]
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature
extendedKeyUsage = serverAuth
subjectAltName = ${isIP(host) ? 'IP' : 'DNS'}:${host}
authorityKeyIdentifier = keyid
`;

/** A time as `openssl ca` takes it: 20261118163435Z. */
const stamp = (ms: number) => `${new Date(ms).toISOString().replace(/[-:T]|\.\d+Z$/g, '')}Z`;

/** A host's certificate with its CA's after it, and its key, as a TLS server takes them. */
export type Leaf = { key: Buffer; cert: string };

/**
 * The capture's own CA: its name, its certificate's file and its SHA-256, and a certificate it signs for a host, as a
 * context for one connection's TLS or, by `pem`, as a TLS server of Node's takes it.
 */
export type SessionCa = {
  name: string;
  certFile: string;
  sha256: string;
  leaf(host: string): Promise<SecureContext>;
  pem(host: string): Promise<Leaf>;
};

/**
 * A CA made for one capture in its folder, by `openssl`: valid 7 days, named `appdyno session <8 hex>` unless `name` says
 * how a person reads it on a phone, its key and every file beside it readable by this user alone, and gone with the
 * folder. A client that trusts it lets the proxy read its HTTPS; one certificate is signed for each host the capture
 * meets, on one key.
 */
export const sessionCa = (
  dir: string,
  name = `appdyno session ${randomBytes(4).toString('hex')}`,
) => caIn(join(dir, 'ca'), name, SESSION_DAYS);

/**
 * The CA kept in `home` for one device a person points at the proxy, made there once and valid 90 days, named for this
 * Mac as its profile is: the person trusts it once, and every capture after reads with it. One that ends within a week
 * is made again, and the person trusts the new one: named by its number where the one before had the same name, as the
 * phone may still hold that. One an earlier appdyno made keeps its name and its days.
 */
export function keptCa(home: string, mac: string) {
  const held = FILES.every((f) => existsSync(join(home, f)))
    ? new X509Certificate(readFileSync(join(home, 'ca.pem')))
    : undefined;
  const name = held && commonName(held);
  if (held && name && Date.parse(held.validTo) - Date.now() > WEEK_MS)
    return caIn(home, name, KEPT_DAYS, true);
  const nth = Number(/ \((\d+)\)$/.exec(name ?? '')?.[1] ?? 1);
  const next = name === caName(mac) ? 2 : name === caName(mac, nth) ? nth + 1 : 1;
  return caIn(home, caName(mac, next), KEPT_DAYS);
}

/** A CA, by its files in a folder, `at` naming each: its key and certificate, and the one key and request of its hosts'. */
async function makeCa(at: (f: string) => string, name: string, days: string) {
  const ssl = (...args: string[]) => openssl(args);
  writeFileSync(at('ca.cnf'), CA_CONFIG(name), { mode: 0o600 });
  // prettier-ignore
  await ssl('req', '-x509', '-new', SHA, ...KEY, '-keyout', at('ca.key'), '-out', at('ca.pem'), '-days', days, '-config', at('ca.cnf'));
  // one key and one request for every host: a host's certificate is then one signature
  // prettier-ignore
  await ssl('req', '-new', ...KEY, '-keyout', at('leaf.key'), '-subj', '/CN=appdyno host', '-out', at('leaf.csr'));
  for (const f of FILES) chmodSync(at(f), 0o600);
}

/** A CA in `home`, made there unless `made` says it is there already, and the certificate it signs for each host. */
export async function caIn(
  home: string,
  name: string,
  days: string,
  made = false,
): Promise<SessionCa> {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const at = (f: string) => join(home, f);
  // Node issues no certificate of its own
  const ssl = (...args: string[]) => openssl(args);
  if (!made) await makeCa(at, name, days);
  const key = readFileSync(at('leaf.key'));
  const pem = readFileSync(at('ca.pem'), 'utf8');
  const leaves = new Map<string, { pem: Promise<Leaf>; context: Promise<SecureContext> }>();
  const sign = async (host: string) => {
    // it goes into openssl's configuration: a name or an address, and nothing that could be more
    if (!isIP(host) && !/^[a-z0-9_-]+(\.[a-z0-9_-]+)*$/.test(host))
      throw new Error(`not a host: ${host}`);
    const file = createHash('sha1').update(host).digest('hex').slice(0, 16);
    // its database, and the copy openssl keeps of what it signs, go once the certificate is out
    const db = mkdtempSync(join(home, 'sign-'));
    try {
      writeFileSync(join(db, 'leaf.cnf'), LEAF_CONFIG(host, db));
      writeFileSync(join(db, 'index'), '');
      writeFileSync(join(db, 'serial'), `${randomBytes(8).toString('hex')}\n`);
      const now = Date.now();
      // prettier-ignore
      await ssl('ca', '-batch', '-notext', '-config', join(db, 'leaf.cnf'), '-in', at('leaf.csr'), '-cert', at('ca.pem'), '-keyfile', at('ca.key'), '-startdate', stamp(now - EARLIER_MS), '-enddate', stamp(now + WEEK_MS), '-extensions', 'leaf', '-out', at(`${file}.pem`));
    } finally {
      rmSync(db, { recursive: true, force: true });
    }
    chmodSync(at(`${file}.pem`), 0o600);
    return { key, cert: `${readFileSync(at(`${file}.pem`), 'utf8')}${pem}` };
  };
  // each host's once, however many connections ask for it at the same moment
  const signed = (host: string) => {
    const h = host.toLowerCase();
    let made = leaves.get(h);
    if (!made) {
      const pem = sign(h);
      made = { pem, context: pem.then(createSecureContext) };
      leaves.set(h, made);
      made.context.catch(() => leaves.delete(h));
    }
    return made;
  };
  return {
    name,
    certFile: at('ca.pem'),
    sha256: new X509Certificate(pem).fingerprint256,
    leaf: (host) => signed(host).context,
    pem: (host) => signed(host).pem,
  };
}
