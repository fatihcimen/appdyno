import { readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { deviceState, isAlive, Owner, run, thisOwner } from '@appdyno/core';
import { z } from 'zod';
import { WINDOW } from './context-options.js';
import { byOwnProxy, captures } from './network-capture.js';
import { hostPort, keptCaHome } from './network-own.js';
import { openGate, type Gate } from './proxy/gate.js';
import { Pairing } from './proxy/pairing.js';
import { caProfile, macName, profileName } from './proxy/profile.js';
import { CA_PATH } from './proxy/server.js';
import { keptCa } from './proxy/tls.js';

/**
 * An iPhone's pairing with appdyno's proxy over Wi-Fi in the Mac app, by its id: the port kept for it across sessions,
 * as its Wi-Fi setting names it; while the card is on, this Mac's address it listens on, the process it listens in,
 * and the address it paired. What an agent reads to know a capture reaches the phone; never what lets anything listen,
 * nor whom the card takes, which it holds in memory alone.
 */
const Pair = z.object({
  port: z.number().int(),
  client: z.string().optional(),
  address: z.string().optional(),
  owner: Owner.optional(),
});
export const pairs = deviceState('network-pair', Pair);

/** Where a paired iPhone reaches appdyno's proxy now: only while the card that paired it is on, in a process that runs. */
export function pairedNow(serial: string) {
  const p = pairs.read(serial);
  return p?.client && p.address && p.owner && isAlive(p.owner)
    ? { client: p.client, address: p.address, port: p.port }
    : undefined;
}

export type Paired = NonNullable<ReturnType<typeof pairedNow>>;

/**
 * The loopback port of the capture appdyno's proxy runs for the phone, where the server that runs it still does: the
 * record of one whose server died names a port that something else may hold now.
 */
export function captureFor(serial: string) {
  const c = captures.read(serial);
  return byOwnProxy(c) && c?.owner && isAlive(c.owner) ? Number(c.handle?.port) : undefined;
}

/** What a refusal for an iPhone no card has paired says a person does. */
export const PAIR_HINT =
  "a person opens the Mac app's Network pane for this iPhone, turns on iPhone over Wi-Fi, and scans its QR with the iPhone's camera";

/**
 * This Mac's IPv4 addresses a phone on its network can reach, the one of the interface the default route goes by
 * first: no loopback, no link-local address, and no point-to-point one, as a VPN's.
 */
export async function lanAddresses() {
  const route = await run('route', ['-n', 'get', 'default'], { timeout: 5_000 }).catch(() => ({
    stdout: '',
  }));
  const by = /interface: (\S+)/.exec(route.stdout)?.[1];
  return Object.entries(networkInterfaces())
    .flatMap(([name, list]) =>
      (list ?? [])
        .filter(
          (a) =>
            a.family === 'IPv4' &&
            !a.internal &&
            !a.address.startsWith('169.254.') &&
            a.netmask !== '255.255.255.255',
        )
        .map((a) => ({ name, address: a.address })),
    )
    .sort((a, b) => Number(b.name === by) - Number(a.name === by))
    .map((a) => a.address);
}

/** What the Network pane's card shows: whether it listens, where, the QR's address while its code is good, and whom. */
export type PhoneCard = {
  on: boolean;
  addresses: string[];
  address?: string;
  port?: number;
  /** The port kept for the phone was taken: the one shown is new, and the phone's setting needs it. */
  moved?: boolean;
  url?: string;
  until?: number;
  paired?: string;
  /** The profile's name on the phone, and the CA's in Certificate Trust Settings. */
  profile?: string;
  ca?: string;
  fault?: string;
};

/**
 * The card for one iPhone: off until a person turns it on, then appdyno's gate on this Mac's address for it, which
 * pairs the phone by the QR's one-time code and passes it on to the capture appdyno's proxy runs for it. It listens in
 * this process alone, and stops when it is turned off, or as the process ends. `tell` hears each change.
 */
export function phonePairing(serial: string, tell: (card: PhoneCard) => void) {
  let gate: Gate | undefined;
  let pairing: Pairing | undefined;
  let address: string | undefined;
  let url: string | undefined;
  let named: Pick<PhoneCard, 'profile' | 'ca'> = {};
  let expiry: NodeJS.Timeout | undefined;
  let turn = Promise.resolve();

  const save = () =>
    pairs.update(serial, (now) => ({
      port: gate?.port ?? now?.port ?? 0,
      ...(pairing?.client && { client: pairing.client }),
      ...(gate && address && { address, owner: thisOwner(WINDOW) }),
    }));

  const card = async (fault?: string): Promise<PhoneCard> => {
    const addresses = await lanAddresses();
    const kept = pairs.read(serial)?.port;
    if (!gate || !pairing || !address)
      return { on: false, addresses, ...(kept && { port: kept }), ...(fault && { fault }) };
    const live = (pairing.until ?? 0) > Date.now();
    return {
      on: true,
      addresses,
      address,
      port: gate.port,
      ...(gate.moved && { moved: true }),
      ...(live && url && { url, until: pairing.until }),
      ...(pairing.client && { paired: pairing.client }),
      ...named,
    };
  };
  const told = (fault?: string) => card(fault).then(tell);

  /** A new QR, the last one good no more; the card is told again as it stops being good. */
  const fresh = () => {
    if (!gate || !pairing || !address) return;
    const code = pairing.fresh();
    url = `http://${hostPort(address, gate.port)}${CA_PATH}?k=${code.value}`;
    clearTimeout(expiry);
    expiry = setTimeout(() => void told(), code.until - Date.now() + 100).unref();
  };

  const close = () => {
    clearTimeout(expiry);
    gate?.close();
    gate = undefined;
    url = undefined;
    // what the next session keeps: the port alone, as the phone's setting names it; it pairs by a new scan
    pairs.update(serial, (now) => now && { port: now.port });
  };

  const on = async (asked?: string) => {
    const addresses = await lanAddresses();
    const at = asked && addresses.includes(asked) ? asked : addresses[0];
    if (!at) return told('This Mac has no address on a network that a phone can reach');
    if (gate && at === address) return told();
    close();
    const kept = pairs.read(serial);
    const ca = await keptCa(keptCaHome(serial));
    const mac = await macName();
    named = { profile: profileName(mac), ca: ca.name };
    pairing = new Pairing();
    const held = pairing;
    gate = await openGate({
      address: at,
      port: kept?.port,
      pairing: held,
      capture: () => captureFor(serial),
      profile: caProfile(readFileSync(ca.certFile, 'utf8'), mac),
      paired: () => {
        if (held !== pairing) return;
        save();
        void told();
      },
    });
    address = at;
    save();
    fresh();
    return told();
  };

  /** Each change in turn, as a person's clicks come: one that fails says why on the card, and leaves it off. */
  const inTurn = (change: () => Promise<void> | void) =>
    (turn = turn.then(change).catch((e: unknown) => {
      close();
      return told(e instanceof Error ? e.message : String(e));
    }));

  return {
    on: (asked?: string) => inTurn(() => on(asked)),
    off: () =>
      inTurn(() => {
        close();
        return told();
      }),
    fresh: () =>
      inTurn(() => {
        fresh();
        return told();
      }),
    unpair: () =>
      inTurn(() => {
        if (!gate) return told();
        pairing?.unpair();
        gate.drop();
        save();
        fresh();
        return told();
      }),
    show: () => inTurn(() => told()),
    /** The window closes: it listens no more. */
    end: () => inTurn(close),
  };
}
