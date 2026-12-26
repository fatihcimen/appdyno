import { once } from 'node:events';
import { createServer, request, type Server } from 'node:http';
import { connect, createServer as createSocketServer, Socket, type AddressInfo } from 'node:net';
import { sleep } from '@appdyno/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_CAPTURE, openGate, SPENT, type Gate } from '../../src/proxy/gate.js';
import { Pairing } from '../../src/proxy/pairing.js';
import { PROFILE_TYPE } from '../../src/proxy/profile.js';
import { CA_PATH } from '../../src/proxy/server.js';

const PROFILE = '<plist>the profile</plist>';
/** The loopback stands for the phone's network: every connection here comes from 127.0.0.1. */
const HERE = '127.0.0.1';

type Said = { status?: number; type?: string; body: string };

/** A request to the gate, by its path or as a browser sends it through a proxy; an end with no answer has no status. */
const ask = (port: number, path: string, method = 'GET') =>
  new Promise<Said>((resolve) => {
    const r = request({ host: HERE, port, path, method, agent: false });
    r.on('response', (res) => {
      let body = '';
      res.on('data', (b: Buffer) => (body += String(b)));
      res.on('end', () =>
        resolve({ status: res.statusCode, type: res.headers['content-type'], body }),
      );
    });
    r.on('error', () => resolve({ body: '' }));
    r.end();
  });

/** A tunnel asked of the gate: its first line back, or none where it was ended unanswered. */
const tunnel = (port: number) =>
  new Promise<string>((resolve) => {
    const s = connect({ host: HERE, port });
    let said = '';
    s.on('data', (b: Buffer) => (said += String(b)));
    s.on('close', () => resolve(said.split('\r\n')[0] ?? ''));
    s.on('error', () => undefined);
    s.write('CONNECT bank.test:443 HTTP/1.1\r\nHost: bank.test:443\r\n\r\n');
  });

let gates: Gate[] = [];
let servers: Server[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const g of gates) g.close();
  for (const s of servers) s.close();
  gates = [];
  servers = [];
});

async function gateFor(pairing: Pairing, capture: () => number | undefined = () => undefined) {
  const paired: string[] = [];
  const gate = await openGate({
    address: HERE,
    pairing,
    capture,
    profile: PROFILE,
    paired: (c) => paired.push(c),
  });
  gates.push(gate);
  return { gate, paired };
}

describe("the gate a paired iPhone reaches appdyno's proxy by", () => {
  it('gives the CA only with a good code, then to the paired address alone, and ends all else unanswered', async () => {
    const pairing = new Pairing();
    const { gate, paired } = await gateFor(pairing);
    const { value } = pairing.fresh();
    // with no code, or a wrong one: said why, for the person who opened it, and nothing given
    for (const path of [CA_PATH, `${CA_PATH}?k=nope`, `${CA_PATH}?k=${value.slice(1)}`])
      expect(await ask(gate.port, path), path).toEqual({
        status: 403,
        type: 'text/plain; charset=utf-8',
        body: SPENT,
      });
    // anything else from an address not paired: no answer at all
    expect((await ask(gate.port, '/')).status).toBeUndefined();
    expect((await ask(gate.port, 'http://shop.test/')).status).toBeUndefined();
    expect((await ask(gate.port, `${CA_PATH}?k=${value}`, 'POST')).status).toBeUndefined();
    expect(await tunnel(gate.port)).toBe('');
    expect(paired).toEqual([]);
    // the code's first request: the profile, and its address is the one taken
    expect(await ask(gate.port, `${CA_PATH}?k=${value}`)).toEqual({
      status: 200,
      type: PROFILE_TYPE,
      body: PROFILE,
    });
    expect(paired).toEqual([HERE]);
    expect(pairing.client).toBe(HERE);
    // Safari asking again with the used code, or with none, from the paired phone: the profile still, no new pairing
    for (const path of [`${CA_PATH}?k=${value}`, CA_PATH])
      expect((await ask(gate.port, path)).status, path).toBe(200);
    // as Safari asks through the proxy once the phone's Wi-Fi goes there
    expect((await ask(gate.port, `http://${HERE}:${String(gate.port)}${CA_PATH}`)).body).toBe(
      PROFILE,
    );
    expect(paired).toEqual([HERE]);
    // the paired phone while no capture runs: told so, a tunnel too
    expect(await ask(gate.port, 'http://shop.test/')).toMatchObject({
      status: 503,
      body: NO_CAPTURE,
    });
    expect(await tunnel(gate.port)).toBe('HTTP/1.1 503 Service Unavailable');
  });

  it('refuses an address that is not the paired one, until a new scan pairs it', async () => {
    const pairing = new Pairing('192.0.2.30');
    const { gate, paired } = await gateFor(pairing, () => 1);
    expect((await ask(gate.port, CA_PATH)).status).toBe(403);
    expect((await ask(gate.port, 'http://shop.test/')).status).toBeUndefined();
    expect(await tunnel(gate.port)).toBe('');
    // a new scan from another address pairs that one, and only that one
    const { value } = pairing.fresh();
    expect((await ask(gate.port, `${CA_PATH}?k=${value}`)).status).toBe(200);
    expect(paired).toEqual([HERE]);
    expect(pairing.allows('192.0.2.30')).toBe(false);
  });

  it('passes the paired phone on to the capture that runs, and ends its connections as it is unpaired', async () => {
    const capture = createServer((req, res) =>
      res.writeHead(200, { 'content-type': 'text/plain' }).end(`capture saw ${String(req.url)}`),
    );
    servers.push(capture);
    await new Promise<void>((r) => capture.listen(0, HERE, r));
    const inside = (capture.address() as AddressInfo).port;
    const pairing = new Pairing(HERE);
    let runs = true;
    const { gate } = await gateFor(pairing, () => (runs ? inside : undefined));
    expect((await ask(gate.port, 'http://shop.test/a')).body).toBe(
      'capture saw http://shop.test/a',
    );
    // a connection the gate passed on stays the capture's until the phone is unpaired
    const open = connect({ host: HERE, port: gate.port });
    const ended = new Promise<void>((r) => open.once('close', () => r()));
    open.on('error', () => undefined);
    await new Promise<void>((r) => open.once('connect', () => r()));
    await new Promise((r) => setTimeout(r, 50));
    pairing.unpair();
    gate.drop();
    await ended;
    expect((await ask(gate.port, 'http://shop.test/a')).status).toBeUndefined();
    // once the capture stops, the gate says so to the paired phone
    pairing.client = HERE;
    runs = false;
    expect((await ask(gate.port, 'http://shop.test/a')).status).toBe(503);
  });

  it('keeps the port asked for, and takes another where it is held, saying so', async () => {
    const first = await gateFor(new Pairing());
    const port = first.gate.port;
    first.gate.close();
    await new Promise((r) => setTimeout(r, 50));
    const again = await openGate({
      address: HERE,
      port,
      pairing: new Pairing(),
      capture: () => undefined,
      profile: PROFILE,
      paired: () => undefined,
    });
    gates.push(again);
    expect({ port: again.port, moved: again.moved }).toEqual({ port, moved: false });
    const moved = await openGate({
      address: HERE,
      port,
      pairing: new Pairing(),
      capture: () => undefined,
      profile: PROFILE,
      paired: () => undefined,
    });
    gates.push(moved);
    expect(moved.port).not.toBe(port);
    expect(moved.moved).toBe(true);
    // an address this Mac does not have is no port to move from
    await expect(
      openGate({
        address: '192.0.2.1',
        pairing: new Pairing(),
        capture: () => undefined,
        profile: PROFILE,
        paired: () => undefined,
      }),
    ).rejects.toThrow(/EADDRNOTAVAIL/);
  });

  it('passes on all a capture said before it ended the connection, though the phone reads it later', async () => {
    const piped = vi.spyOn(Socket.prototype, 'pipe');
    const capture = createSocketServer();
    capture.listen(0, HERE);
    const { gate } = await gateFor(
      new Pairing(HERE),
      () => (capture.address() as AddressInfo).port,
    );
    const phone = connect({ host: HERE, port: gate.port });
    let got = 0;
    phone.on('data', (b: Buffer) => (got += b.length)).pause();
    const [from] = (await once(capture, 'connection')) as [Socket];
    // said until the system holds no more for the phone, and the gate has some of it left as it ends
    const part = Buffer.alloc(8 * 1024);
    let said = 0;
    const left = () =>
      piped.mock.calls.some(
        ([to]) => to instanceof Socket && to.localPort === gate.port && to.writableLength > 0,
      );
    while (!left()) {
      from.write(part);
      said += part.length;
      await sleep(1);
    }
    from.end();
    await sleep(100);
    phone.resume();
    await once(phone, 'close');
    capture.close();
    expect(got).toBe(said);
  });
});
