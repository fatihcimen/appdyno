import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { createServer as tlsServer } from 'node:tls';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { openssl } from '@appdyno/core';
import {
  closingOnFailure,
  Lockdown,
  tunnelAnswer,
  tunnelOver,
  withTls,
  type PairRecord,
} from '../tunnel.js';

const answer = (more = '') => {
  const body = Buffer.from(
    JSON.stringify({
      clientParameters: { address: 'fd00::2', mtu: 16_000 },
      serverAddress: 'fd00::1',
      serverRSDPort: 49_571,
    }),
  );
  const h = Buffer.alloc(10);
  h.write('CDTunnel', 'latin1');
  h.writeUInt16BE(body.length, 8);
  return Buffer.concat([h, body, Buffer.from(more)]);
};

const listeners = (s: PassThrough) =>
  s.listenerCount('data') + s.listenerCount('close') + s.listenerCount('error');

describe('lockdown', () => {
  it('fails the question on an answer it cannot read, and does not throw on the socket', async () => {
    const socket = Object.assign(new EventEmitter(), { write: vi.fn(), resume: vi.fn() });
    const lockdown = new Lockdown(socket as unknown as Socket);
    const asked = lockdown.ask({ Request: 'QueryType' });
    const body = Buffer.from('bplist00 and then nothing that is one');
    const head = Buffer.alloc(4);
    head.writeUInt32BE(body.length);
    expect(() => socket.emit('data', Buffer.concat([head, body]))).not.toThrow();
    await expect(asked).rejects.toThrow();
  });
});

describe('a handshake on a tunnel', () => {
  it('gives up on a phone that never answers, and leaves nothing on the stream', async () => {
    const stream = new PassThrough();
    const before = listeners(stream);
    await expect(tunnelAnswer(stream, 5)).rejects.toThrow('the tunnel did not answer');
    expect(listeners(stream)).toBe(before);
  });

  it('says a stream that closed at its start, and leaves nothing on it', async () => {
    const stream = new PassThrough();
    const before = listeners(stream);
    const asked = tunnelAnswer(stream, 60_000);
    stream.destroy();
    await expect(asked).rejects.toThrow('the tunnel closed at its start');
    expect(listeners(stream)).toBe(before);
  });

  it('refuses what is no tunnel, and leaves nothing on the stream', async () => {
    const stream = new PassThrough();
    const before = listeners(stream);
    const asked = tunnelAnswer(stream, 60_000);
    stream.write(Buffer.alloc(20));
    await expect(asked).rejects.toThrow('no tunnel');
    expect(listeners(stream)).toBe(before);
  });

  it('says a connection reset before its answer, takes the socket down, and does not throw', async () => {
    const server = createServer((s) => s.once('data', () => s.resetAndDestroy()));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const socket = new Socket();
    await new Promise<void>((r) =>
      socket.connect((server.address() as { port: number }).port, '127.0.0.1', r),
    );
    await expect(tunnelOver(socket)).rejects.toThrow('ECONNRESET');
    expect(socket.destroyed).toBe(true);
    server.close();
  });

  it('hands on what came after its answer, and the stream to what reads it next', async () => {
    const stream = new PassThrough();
    const before = listeners(stream);
    const asked = tunnelAnswer(stream, 60_000);
    stream.write(answer('packets'));
    const { info, rest } = await asked;
    expect(info.rsdPort).toBe(49_571);
    expect(rest.toString()).toBe('packets');
    expect(listeners(stream)).toBe(before);
  });
});

describe('what is done on a new connection', () => {
  it('takes the connection with it when it fails, as an open socket holds a process', async () => {
    const socket = { destroy: vi.fn() };
    await expect(
      closingOnFailure(socket, () => {
        return Promise.reject(new Error('no answer'));
      }),
    ).rejects.toThrow('no answer');
    expect(socket.destroy).toHaveBeenCalledTimes(1);
  });

  it('leaves it open when it goes well', async () => {
    const socket = { destroy: vi.fn() };
    await expect(closingOnFailure(socket, () => Promise.resolve(7))).resolves.toBe(7);
    expect(socket.destroy).not.toHaveBeenCalled();
  });
});

const EXTENSIONS = `[root]
basicConstraints=critical,CA:TRUE
subjectKeyIdentifier=hash
[leaf]
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
subjectKeyIdentifier=hash
`;

/**
 * A pairing's certificates as a Mac makes them, its own root signing the phone's and its own, with no names, or with
 * names; and another's, made by that root or by itself, with the phone's name.
 */
async function pairing(named: boolean) {
  const dir = mkdtempSync(join(tmpdir(), 'pair-'));
  const at = (f: string) => join(dir, f);
  const subject = (n: string) => (named ? `/CN=${n}` : '/');
  writeFileSync(at('ext'), EXTENSIONS);
  const make = async (n: string, by: string, as = n) => {
    await openssl(['genrsa', '-out', at(`${n}.key`), '2048']);
    await openssl([
      'req',
      '-new',
      '-key',
      at(`${n}.key`),
      '-subj',
      subject(as),
      '-out',
      at(`${n}.csr`),
    ]);
    const signer =
      by === n
        ? ['-signkey', at(`${n}.key`)]
        : ['-CA', at(`${by}.pem`), '-CAkey', at(`${by}.key`), '-set_serial', '2'];
    const kind = by === n && n === 'root' ? 'root' : 'leaf';
    await openssl([
      'x509',
      '-req',
      '-in',
      at(`${n}.csr`),
      ...signer,
      '-days',
      '3650',
      '-extfile',
      at('ext'),
      '-extensions',
      kind,
      '-out',
      at(`${n}.pem`),
    ]);
    return { key: readFileSync(at(`${n}.key`)), cert: readFileSync(at(`${n}.pem`)) };
  };
  await make('root', 'root');
  const [phone, mac, signed, own] = [
    await make('phone', 'root'),
    await make('mac', 'root'),
    await make('signed', 'root', 'phone'),
    await make('own', 'own', 'phone'),
  ];
  const record: PairRecord = {
    hostId: 'H',
    buid: 'B',
    cert: mac.cert,
    key: mac.key,
    device: phone.cert,
  };
  return { record, phone, signed, own };
}

/** A TLS connection to a phone that answers with this key and certificate. */
async function to(answering: { key: Buffer; cert: Buffer }, record: PairRecord) {
  const server = tlsServer({ ...answering, ciphers: 'DEFAULT:@SECLEVEL=0' }, (s) =>
    s.on('error', () => undefined),
  );
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const socket = new Socket();
  await new Promise<void>((r) =>
    socket.connect((server.address() as { port: number }).port, '127.0.0.1', r),
  );
  try {
    const secure = await withTls(socket, record);
    secure.destroy();
    return secure.authorized;
  } finally {
    socket.destroy();
    server.close();
  }
}

describe("the phone's TLS", () => {
  let pairings: Awaited<ReturnType<typeof pairing>>[] = [];
  beforeAll(async () => {
    pairings = [await pairing(false), await pairing(true)];
  }, 60_000);

  it('takes the phone that answers with the certificate of its pair record, with names or none', async () => {
    for (const { record, phone } of pairings) await expect(to(phone, record)).resolves.toBe(true);
  });

  it('refuses one that answers with another, made by the same root or by itself', async () => {
    for (const { record, phone, signed, own } of pairings) {
      await expect(to(signed, record)).rejects.toThrow();
      await expect(to(own, record)).rejects.toThrow();
      // and a record that holds no certificate of the phone's takes no one
      await expect(to(phone, { ...record, device: Buffer.alloc(0) })).rejects.toThrow();
    }
  });
});
