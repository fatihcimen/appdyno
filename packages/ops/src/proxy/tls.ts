import { execFile } from 'node:child_process';
import { createHash, randomBytes, X509Certificate } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { createSecureContext, type SecureContext } from 'node:tls';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** On every Mac, and on a Linux host: Node issues no certificate of its own. */
const OPENSSL = '/usr/bin/openssl';
const DAYS = '7';
/** RSA: LibreSSL writes an EC key's curve out whole, which clients refuse, and every client takes RSA. */
const KEY = ['-newkey', 'rsa:2048', '-nodes'];
/** LibreSSL signs with SHA-1 unless told, which no current client takes. */
const SHA = '-sha256';
/** A name no host has: its certificate is one no client takes for the host it asked for. */
export const WRONG_HOST = 'wrong-host.invalid';

const CA_CONFIG = (name: string) => `[req]
distinguished_name = dn
x509_extensions = ca
prompt = no
[dn]
CN = ${name}
[ca]
basicConstraints = critical, CA:TRUE, pathlen:0
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
`;

const LEAF_CONFIG = (host: string) => `[leaf]
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature
extendedKeyUsage = serverAuth
subjectAltName = ${isIP(host) ? 'IP' : 'DNS'}:${host}
authorityKeyIdentifier = keyid
`;

/** The capture's own CA: its name, its certificate's file and its SHA-256, and a certificate it signs for a host. */
export type SessionCa = {
  name: string;
  certFile: string;
  sha256: string;
  leaf(host: string): Promise<SecureContext>;
};

/**
 * A CA made for one capture in its folder, by `openssl`: valid 7 days, named `appdyno session <8 hex>`, its key and
 * every file beside it readable by this user alone, and gone with the folder. A client that trusts it lets the proxy
 * read its HTTPS; one certificate is signed for each host the capture meets, on one key.
 */
export async function sessionCa(dir: string): Promise<SessionCa> {
  const home = join(dir, 'ca');
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const at = (f: string) => join(home, f);
  const name = `appdyno session ${randomBytes(4).toString('hex')}`;
  writeFileSync(at('ca.cnf'), CA_CONFIG(name), { mode: 0o600 });
  const ssl = (...args: string[]) => run(OPENSSL, args, { timeout: 30_000 });
  await ssl(
    'req',
    '-x509',
    '-new',
    SHA,
    ...KEY,
    '-keyout',
    at('ca.key'),
    '-out',
    at('ca.pem'),
    '-days',
    DAYS,
    '-config',
    at('ca.cnf'),
  );
  // one key and one request for every host: a host's certificate is then one signature
  await ssl(
    'req',
    '-new',
    ...KEY,
    '-keyout',
    at('leaf.key'),
    '-subj',
    `/CN=${name} host`,
    '-out',
    at('leaf.csr'),
  );
  for (const f of ['ca.key', 'ca.pem', 'leaf.key', 'leaf.csr']) chmodSync(at(f), 0o600);
  const key = readFileSync(at('leaf.key'));
  const pem = readFileSync(at('ca.pem'), 'utf8');
  const leaves = new Map<string, Promise<SecureContext>>();
  const sign = async (host: string) => {
    // it goes into openssl's configuration: a name or an address, and nothing that could be more
    if (!isIP(host) && !/^[a-z0-9_-]+(\.[a-z0-9_-]+)*$/.test(host))
      throw new Error(`not a host: ${host}`);
    const file = createHash('sha1').update(host).digest('hex').slice(0, 16);
    writeFileSync(at(`${file}.cnf`), LEAF_CONFIG(host), { mode: 0o600 });
    // prettier-ignore
    await ssl('x509', '-req', SHA, '-in', at('leaf.csr'), '-CA', at('ca.pem'), '-CAkey', at('ca.key'), '-set_serial', `0x${randomBytes(8).toString('hex')}`, '-days', DAYS, '-extfile', at(`${file}.cnf`), '-extensions', 'leaf', '-out', at(`${file}.pem`));
    chmodSync(at(`${file}.pem`), 0o600);
    return createSecureContext({ key, cert: `${readFileSync(at(`${file}.pem`), 'utf8')}${pem}` });
  };
  return {
    name,
    certFile: at('ca.pem'),
    sha256: new X509Certificate(pem).fingerprint256,
    // each host's once, however many connections ask for it at the same moment
    leaf: (host) => {
      const h = host.toLowerCase();
      let made = leaves.get(h);
      if (!made) {
        made = sign(h);
        leaves.set(h, made);
        made.catch(() => leaves.delete(h));
      }
      return made;
    },
  };
}
